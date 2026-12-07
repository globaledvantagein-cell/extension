/**
 * LinkedIn names carry credentials, emojis and pronouns: "Jakub Lipinski, LL.M.",
 * "🚀 Jen Palacios (she/her)", "Dr. Anna Weber, MBA". These give the plain name parts.
 */
const CREDENTIAL_PATTERN = /,\s*.*$|\b(LL\.?M\.?|MBA|PhD|Ph\.D\.|M\.?Sc\.?|B\.?Sc\.?|M\.?A\.?|B\.?A\.?|CPA|ACCA|PMP|CFA|MD|Esq\.?)\b/g;
const PRONOUN_PATTERN = /\((she|he|they)\/[^)]*\)|\b(she|he|they)\/(her|him|them)\b/gi;
const TITLE_PATTERN = /^(dr\.?|prof\.?|mag\.?|dipl\.?-?\w*\.?)\s+/i;
const NON_NAME_PATTERN = /[^\p{L}\p{M}' .-]/gu;

export function cleanPersonName(rawName: string): string {
  return rawName
    .replace(PRONOUN_PATTERN, ' ')
    .replace(CREDENTIAL_PATTERN, ' ')
    .replace(NON_NAME_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Dr. Anna Weber, MBA" → "Anna"; "LinkedIn Member" → "". */
export function deriveFirstName(rawName: string): string {
  if (isHiddenMember(rawName)) return '';
  let name = cleanPersonName(rawName);
  while (TITLE_PATTERN.test(name)) name = name.replace(TITLE_PATTERN, '');
  return name.split(' ')[0] ?? '';
}

/** Out-of-network profiles show "LinkedIn Member" instead of a name. */
export const isHiddenMember = (rawName: string) => /^linkedin member$/i.test(rawName.trim());
