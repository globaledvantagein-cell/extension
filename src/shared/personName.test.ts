import { describe, expect, it } from 'vitest';
import { cleanPersonName, deriveFirstName, isHiddenMember } from './personName';

describe('person names', () => {
  it('drops credentials, pronouns, emojis and titles', () => {
    expect(deriveFirstName('Jakub Lipinski, LL.M.')).toBe('Jakub');
    expect(deriveFirstName('🚀 Jen Palacios (she/her)')).toBe('Jen');
    expect(deriveFirstName('Dr. Anna Weber, MBA')).toBe('Anna');
    expect(deriveFirstName('Prof. Dr. Jürgen Müller-Lüdenscheidt')).toBe('Jürgen');
    expect(cleanPersonName('Elvin Jabrayil, LL.M. Eur. / LL.M. / Mag. iur.')).toBe('Elvin Jabrayil');
  });
  it('knows a hidden out-of-network member', () => {
    expect(isHiddenMember('LinkedIn Member')).toBe(true);
    expect(deriveFirstName('LinkedIn Member')).toBe('');
  });
});
