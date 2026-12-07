import type { MeetingKind } from '../background/outreach/meetingTiming';
import { loadValue, saveValue, STORAGE_KEYS } from './storageKeys';

export type MessageLanguage = 'english' | 'theirs';

export interface OutreachSettings {
  /** Gemini API keys. Kept on this computer only. */
  geminiKeys: string[];
  /** Empty: the best free Flash model is picked by itself. */
  preferredModel: string;
  senderName: string;
  senderRole: string;
  /** About you, for real common ground only: where you live, where you are from, languages, your own move. */
  senderBackground: string;
  /** 1 to 3 messages you wrote yourself: the AI copies your tone, never their content. */
  writingSamples: string;
  /** What the message asks for: an online meeting (default), a phone call, or coffee in person. */
  meetingKind: MeetingKind;
  /**
   * Facts about English Jobs Germany come live from the site (src/background/site/siteFacts.ts).
   * This is only for anything extra you want the message to be able to use.
   */
  extraAboutUs: string;
  /** English, or the language their profile is written in (German, for example). */
  messageLanguage: MessageLanguage;
  /** Anything you always want considered, e.g. "I am in Berlin and can meet in person". */
  extraNote: string;
}

export const DEFAULT_SETTINGS: OutreachSettings = {
  geminiKeys: [],
  preferredModel: '',
  senderName: 'Ashish',
  senderRole: 'founder of English Jobs Germany',
  senderBackground: '',
  writingSamples: '',
  meetingKind: 'online',
  extraAboutUs: '',
  messageLanguage: 'english',
  extraNote: '',
};

type StoredSettings = Partial<OutreachSettings> & { aboutUs?: string; whatWeDo?: string };

export async function loadSettings(): Promise<OutreachSettings> {
  // aboutUs and whatWeDo were typed-in texts in the first version; the site is the source now.
  const { aboutUs: _typedAboutUs, whatWeDo: _typedWhatWeDo, ...stored } = await loadValue<StoredSettings>(STORAGE_KEYS.SETTINGS, {});
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(settings: OutreachSettings): Promise<void> {
  const geminiKeys = [...new Set(settings.geminiKeys.map((key) => key.trim()).filter(Boolean))];
  await saveValue(STORAGE_KEYS.SETTINGS, { ...settings, geminiKeys });
}
