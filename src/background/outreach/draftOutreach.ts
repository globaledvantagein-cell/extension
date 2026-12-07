import { extractProfileId, toProfileUrl } from '../../shared/linkedinProfileId';
import type { Contact, OutreachDrafts, OutreachGoal, ProfileDigest, ProfileSnapshot } from '../../shared/outreach.types';
import { findContact, loadContacts, saveDraftedContact } from '../../storage/contacts.repository';
import { saveSavedDraft } from '../../storage/savedDrafts.repository';
import { loadSettings } from '../../storage/settings.repository';
import { generateText } from '../ai/geminiClient';
import { loadSiteFacts } from '../site/siteFacts';
import { assertWritable, checkBeforeWriting, checkBusiness } from './contactChecks';
import { buildDraftPrompt, buildRepairPrompt, deriveConversationStage } from './draftPrompt';
import { parseDraftReply, removeChatSignOff } from './outreachText';
import { digestProfile } from './profileDigest';
import { findDraftProblems } from './qualityCheck';
import { researchBusiness, type ResearchResult } from './researchBusiness';

export interface DraftInput {
  snapshot: ProfileSnapshot;
  goal: OutreachGoal;
  instruction?: string;
  previousMessage?: string;
  /** The chat read from the page, or what you pasted: for follow-ups to people you wrote to earlier. */
  earlierConversation?: string;
  /** Web research the page already ran (step 3); undefined runs it here. */
  research?: { text?: string };
  /** The cleaned fact sheet the page already made (step 2); undefined cleans here. */
  digest?: ProfileDigest;
}

/** Call 1: the page text cleaned into a short fact sheet. Kept a week per person and page. */
export async function digestForProfile(snapshot: ProfileSnapshot): Promise<ProfileDigest> {
  const profileId = extractProfileId(snapshot.profileUrl);
  if (!profileId) throw new Error('Open someone’s LinkedIn profile first.');
  assertWritable(snapshot);
  return digestProfile(profileId, snapshot);
}

export async function researchForProfile(snapshot: ProfileSnapshot, digest?: ProfileDigest): Promise<ResearchResult> {
  const profileId = extractProfileId(snapshot.profileUrl);
  if (!profileId) throw new Error('Open someone’s LinkedIn profile first.');
  return researchBusiness(profileId, snapshot, digest);
}

/**
 * Writes the three versions, checks them in code and, if the check finds problems, has the model
 * fix exactly those once. Saves the person to your contacts. Never sends.
 */
export async function draftOutreach(input: DraftInput): Promise<{ drafts: OutreachDrafts; contact: Contact; notices: string[] }> {
  const profileId = extractProfileId(input.snapshot.profileUrl);
  if (!profileId) throw new Error('Open someone’s LinkedIn profile first.');
  const [settings, existing, facts, contacts] = await Promise.all([loadSettings(), findContact(profileId), loadSiteFacts(), loadContacts()]);
  const notices = checkBeforeWriting({
    snapshot: input.snapshot,
    goal: input.goal,
    contact: existing,
    contacts,
    earlierConversation: input.earlierConversation,
  });
  const digest = input.digest ?? (await digestProfile(profileId, input.snapshot).catch(() => undefined));
  const research = input.research ? input.research.text : (await researchBusiness(profileId, input.snapshot, digest)).research;
  const prompt = buildDraftPrompt({ ...input, settings, facts, research, contact: existing, digest });
  const categoryLabels = facts.categories.map((category) => category.label);

  // A reply that is not valid JSON (it happens) gets one more try before giving up.
  let firstReply = await generateText(prompt, { temperature: 0.8 });
  let parsed: ReturnType<typeof parseDraftReply>;
  try {
    parsed = parseDraftReply(firstReply, categoryLabels);
  } catch {
    firstReply = await generateText(`${prompt}
Your previous reply was not valid JSON. Reply with the JSON object only.`, { purpose: 'repair', temperature: 0.5 });
    parsed = parseDraftReply(firstReply, categoryLabels);
  }
  const stage = input.goal === 'followUp' ? deriveConversationStage(input.earlierConversation) : 'none';
  const qualityOptions = { isOngoing: stage !== 'none', isFormSent: stage === 'listingFormSent' };
  let problems = findDraftProblems(parsed, qualityOptions);
  if (problems.length) {
    try {
      const repaired = parseDraftReply(await generateText(buildRepairPrompt(prompt, firstReply, problems), { purpose: 'repair', temperature: 0.4 }), categoryLabels);
      const repairedProblems = findDraftProblems(repaired, qualityOptions);
      if (repairedProblems.length < problems.length) [parsed, problems] = [repaired, repairedProblems];
    } catch {
      /* Keep the first version and show what to check. */
    }
  }
  const drafts: OutreachDrafts = { ...parsed, research };
  // LinkedIn shows your name and photo next to chats and connection notes: no signed name under them.
  // Only the InMail, which reads like an email, keeps its sign-off.
  drafts.chatMessage = removeChatSignOff(drafts.chatMessage, settings.senderName);
  if (drafts.chatAlternative) drafts.chatAlternative = removeChatSignOff(drafts.chatAlternative, settings.senderName);
  drafts.invitationNote = removeChatSignOff(drafts.invitationNote, settings.senderName);
  if (!drafts.isGoodFit)
    notices.push(`Probably not a fit: ${drafts.fitReason || 'they do not seem to help people moving to Germany.'}`);
  if (!research) notices.push('Nothing was found about their business on the web, so the message uses their profile only.');
  if (problems.length) notices.push(`Check before sending:\n${problems.join('\n')}`);
  const contact = await saveDraftedContact({
    id: profileId,
    profileUrl: toProfileUrl(profileId),
    personName: drafts.personName || input.snapshot.personName,
    company: drafts.company || undefined,
    role: drafts.role || undefined,
    category: drafts.category,
    // Written to before the extension: keep that earlier chat, so this send counts as a follow-up.
    ...(input.goal === 'followUp' && !existing?.firstMessage && input.earlierConversation
      ? { firstMessage: input.earlierConversation.slice(-1500) }
      : {}),
  });
  await saveSavedDraft(profileId, { drafts, notices, goal: input.goal, savedAt: Date.now() });
  return { drafts, contact, notices };
}
