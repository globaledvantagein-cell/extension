import { sendRuntimeMessage, type MessageMap } from '../../../messaging/messages';
import type { OutreachGoal } from '../../../shared/outreach.types';
import { countUnloadedSections, readProfileSnapshot } from '../readProfile';

export type DraftReply = MessageMap['DRAFT_OUTREACH']['response'];
export type StepStatus = 'waiting' | 'running' | 'done' | 'skipped' | 'failed';
export interface Step {
  label: string;
  status: StepStatus;
  detail?: string;
}

export interface WriteRequest {
  goal: OutreachGoal;
  instruction?: string;
  previousMessage?: string;
  /** Follow-ups: the open chat read from the page, or what you pasted. */
  earlierConversation?: string;
}

/**
 * The whole write, one visible step at a time (the side panel runs the same steps):
 * 1. read the profile as you see it (read-only: no clicks, no scrolling),
 * 2. clean it into a short fact sheet (fast model, large quota; kept a week),
 * 3. search the web for them, from the fact sheet,
 * 4. write the three versions from the fact sheet and research (best model, small input),
 * 5. check them in code.
 */
export async function runWriteFlow(
  request: WriteRequest,
  onSteps: (steps: Step[]) => void,
): Promise<{ reply: DraftReply; connectionDegree?: '1st' | '2nd' | '3rd' }> {
  const steps: Step[] = [
    { label: 'Reading their profile (read-only)', status: 'running' },
    { label: 'Cleaning and understanding their profile', status: 'waiting' },
    { label: 'Searching the web for them and their business', status: 'waiting' },
    { label: request.previousMessage ? 'Rewriting' : 'Writing a message only they could get', status: 'waiting' },
    { label: 'Checking it reads like a person, not an ad', status: 'waiting' },
  ];
  const setStep = (index: number, status: StepStatus, detail?: string) => {
    steps[index] = { ...steps[index], status, detail };
    onSteps([...steps]);
  };
  onSteps([...steps]);
  let current = 0;
  try {
    const snapshot = readProfileSnapshot();
    if (!snapshot) throw new Error('Open someone’s LinkedIn profile first.');
    const extras = [snapshot.contactInfo ? 'contact info' : '', snapshot.postsText ? 'posts' : ''].filter(Boolean);
    const unloaded = countUnloadedSections();
    const unloadedNote = unloaded ? `. ${unloaded} section(s) not loaded yet: scroll to the bottom of the profile once for a better message` : '';
    setStep(0, 'done', `${snapshot.personName}: ${snapshot.profileText.length.toLocaleString()} characters${extras.length ? `, with ${extras.join(' and ')}` : ''}${unloadedNote}`);

    current = 1;
    setStep(1, 'running');
    const { digest } = await sendRuntimeMessage('DIGEST_PROFILE', { snapshot });
    setStep(1, 'done', [digest.currentRole || digest.headline, digest.business, digest.services.slice(0, 3).join(', ')].filter(Boolean).join(' · '));

    current = 2;
    setStep(2, 'running');
    const research = await sendRuntimeMessage('RESEARCH_BUSINESS', { snapshot, digest });
    setStep(2, research.research ? 'done' : 'skipped', research.research ? research.research.split('\n')[0] : `${research.failure} Writing from their profile only.`);

    current = 3;
    setStep(3, 'running');
    const reply = await sendRuntimeMessage('DRAFT_OUTREACH', {
      snapshot,
      goal: request.goal,
      instruction: request.instruction,
      previousMessage: request.previousMessage,
      earlierConversation: request.earlierConversation,
      research: { text: research.research },
      digest,
    });
    setStep(3, 'done');
    const hasProblems = reply.notices.some((notice) => notice.startsWith('Check before sending'));
    setStep(4, hasProblems ? 'skipped' : 'done', hasProblems ? 'See the notes below' : 'Passed');
    return { reply, connectionDegree: snapshot.connectionDegree };
  } catch (error) {
    setStep(current, 'failed');
    throw error;
  }
}
