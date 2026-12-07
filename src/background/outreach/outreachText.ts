import { CATEGORY_LABELS, NOT_A_FIT } from '../../shared/serviceCategories';
import type { OutreachDrafts } from '../../shared/outreach.types';

export const INVITATION_NOTE_LIMIT = 200;

/** Post-edit so the text reads like a person typed it, whatever the model did. */
export function humanizeText(modelText: string): string {
  return modelText
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s*(?:—|–|―|--+)\s*/g, ', ')
    .replace(/(\w)\s+-\s+(\w)/g, '$1, $2')
    .replace(/!/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*([.?])/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * In a chat you already have, your name sits next to every message: a signed "Ashish" at the end
 * reads like an email pasted into a chat. Removes a closing sign-off (with or without "Best,"),
 * on its own line or after the last sentence; a name inside a sentence stays.
 */
export function removeChatSignOff(text: string, senderName: string): string {
  const firstName = senderName.trim().split(/\s+/)[0];
  if (!firstName) return text;
  const closing = String.raw`(?:(?:best|thanks|thank you|cheers|regards|kind regards|best regards)[,.]?\s*)?`;
  const signOff = new RegExp(String.raw`(^|\n|[.?])\s*${closing}${escapeRegExp(firstName)}\.?\s*$`, 'i');
  return text.replace(signOff, '$1').trim();
}

/**
 * A connection note must fit LinkedIn's 200 characters. The closing line is the last sentence and must
 * survive, so middle sentences go first; only then is the text cut at a sentence or word.
 */
export function fitInvitationNote(note: string): string {
  const singleLine = humanizeText(note).replace(/\s+/g, ' ').trim();
  if (singleLine.length <= INVITATION_NOTE_LIMIT) return singleLine;
  const sentences = singleLine.match(/[^.?]+[.?]+(\s|$)/g)?.map((sentence) => sentence.trim()) ?? [];
  while (sentences.length > 2 && sentences.join(' ').length > INVITATION_NOTE_LIMIT) sentences.splice(-2, 1);
  if (sentences.length && sentences.join(' ').length <= INVITATION_NOTE_LIMIT) return sentences.join(' ');
  const shortened = singleLine.slice(0, INVITATION_NOTE_LIMIT);
  const lastSentenceEnd = Math.max(shortened.lastIndexOf('. '), shortened.lastIndexOf('? '));
  if (lastSentenceEnd > INVITATION_NOTE_LIMIT / 2) return shortened.slice(0, lastSentenceEnd + 1);
  return `${shortened.slice(0, shortened.lastIndexOf(' ')).replace(/[,;:]$/, '')}.`;
}

/** The JSON inside a reply, even when the model wrapped it in a code fence or a sentence. */
export function extractJson(modelReply: string): unknown {
  const start = modelReply.indexOf('{');
  const end = modelReply.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The AI did not answer in the expected format. Try again.');
  return JSON.parse(modelReply.slice(start, end + 1));
}

const readText = (source: Record<string, unknown>, key: string) =>
  typeof source[key] === 'string' ? (source[key] as string).trim() : '';

/** The model's answer, checked and cleaned. Throws when the message itself is missing. */
export function parseDraftReply(
  modelReply: string,
  categoryLabels: string[] = CATEGORY_LABELS,
): Omit<OutreachDrafts, 'research'> {
  const answer = extractJson(modelReply) as Record<string, unknown>;
  const chatMessage = humanizeText(readText(answer, 'chatMessage'));
  const inmailBody = humanizeText(readText(answer, 'inmailBody'));
  const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
  if (wordCount(chatMessage) < 15 && wordCount(inmailBody) < 15)
    throw new Error('The AI wrote no usable message. Try again.');
  const category = [...categoryLabels, NOT_A_FIT].find(
    (label) => label.toLowerCase() === readText(answer, 'category').toLowerCase(),
  );
  return {
    // Each version falls back to the other, so every box always gets a real message.
    chatMessage: wordCount(chatMessage) >= 15 ? chatMessage : inmailBody,
    chatAlternative: humanizeText(readText(answer, 'chatAlternative')),
    inmailBody: wordCount(inmailBody) >= 15 ? inmailBody : chatMessage,
    subject: humanizeText(readText(answer, 'subject')).replace(/[.?]$/, '').slice(0, 80),
    invitationNote: fitInvitationNote(readText(answer, 'invitationNote')),
    hook: readText(answer, 'hook'),
    understanding: (() => {
      const understood = (typeof answer.understanding === 'object' && answer.understanding ? answer.understanding : {}) as Record<string, unknown>;
      return {
        services: readText(understood, 'services'),
        clients: readText(understood, 'clients'),
        distinct: readText(understood, 'distinct'),
        ourUsersWhoNeedThem: readText(understood, 'ourUsersWhoNeedThem'),
      };
    })(),
    angles: (Array.isArray(answer.angles) ? answer.angles : [])
      .filter((angle): angle is string => typeof angle === 'string' && angle.trim().length > 0)
      .map((angle) => angle.trim())
      .slice(0, 3),
    category: category ?? NOT_A_FIT,
    isGoodFit: answer.isGoodFit !== false && category !== NOT_A_FIT && Boolean(category),
    fitReason: readText(answer, 'fitReason'),
    personName: readText(answer, 'personName'),
    company: readText(answer, 'company'),
    role: readText(answer, 'role'),
  };
}
