import { describe, expect, it } from 'vitest';
import { findDraftProblems } from './qualityCheck';

const GOOD_CHAT =
  'Hi Maria, your post about registering on Kitafinder+ the week of the Anmeldung was the clearest advice on Munich Kitas I have read.\n\nI run a job site for people moving here, many of them with kids.\n\nWould you be open to a short online meeting? I could do tomorrow or Wednesday.\n\nAshish';
const GOOD_INMAIL = `Hello Maria,\n\n${GOOD_CHAT.replace('Hi Maria, ', '')}`;
const good = { chatMessage: GOOD_CHAT, inmailBody: GOOD_INMAIL, invitationNote: 'Hi Maria, your Kitafinder+ tip for Munich families was spot on. I run a job site for people moving here, glad to connect.', subject: 'Your Kita advice for Munich families' };

describe('findDraftProblems', () => {
  it('passes a specific, plain message that ends with the ask', () => {
    expect(findDraftProblems(good)).toEqual([]);
  });
  it('flags generic openers, pitch words, offer details and links', () => {
    const problems = findDraftProblems({
      ...good,
      chatMessage: `I came across your profile. This is a great opportunity: we set everything up and there is no commission. See englishjobsgermany.com. ${GOOD_CHAT}`,
    });
    expect(problems.join('\n')).toMatch(/i came across/i);
    expect(problems.join('\n')).toMatch(/opportunity/);
    expect(problems.join('\n')).toMatch(/we set everything up/);
    expect(problems.join('\n')).toMatch(/link/);
  });
  it('does not flag normal words from their own work', () => {
    const chat = GOOD_CHAT.replace('was the clearest', 'helps families register their address, she leads a team featured in Handelsblatt, and it was the clearest');
    expect(findDraftProblems({ ...good, chatMessage: chat }).filter((problem) => !problem.includes('too long'))).toEqual([]);
  });
  it('asks for the call as a question at the end', () => {
    const problems = findDraftProblems({ ...good, chatMessage: GOOD_CHAT.replace('?', '.') });
    expect(problems.join('\n')).toMatch(/end with the ask/);
  });
  it('flags a message that names nothing from its own hook', () => {
    const generic = 'Hi Maria, I run a job site for internationals moving to Germany and many users need help.\n\nWould you have 15 minutes for a call next week?\n\nAshish';
    const problems = findDraftProblems({ ...good, chatMessage: generic, hook: 'Her Kitafinder+ post about Munich Kitas', company: 'Settle Smart Relocation' });
    expect(problems.join('\n')).toMatch(/names nothing specific/);
    expect(findDraftProblems({ ...good, hook: 'Her Kitafinder+ post about Munich Kitas', company: 'Settle Smart Relocation' })).toEqual([]);
  });
  it('flags the AI-sounding message the user sent back', () => {
    const aiSounding =
      'Hi Jen, I saw how you transitioned from web development to building Simple Germany to help people navigate life here.\n\nOur users at English Jobs Germany are international professionals who often need your guidance. Could we talk for 15 minutes one day next week?\n\nAshish';
    const problems = findDraftProblems({ ...good, chatMessage: aiSounding }).join('\n');
    expect(problems).toMatch(/sounds AI-written/);
  });
  it('flags claims about our users we have no data for (the Jen CV message)', () => {
    const claim = 'Hi Jen, your German style CV template is exactly what my users need.\n\nFree for a 15 minute call tomorrow?\n\nAshish';
    expect(findDraftProblems({ ...good, chatMessage: claim }).join('\n')).toMatch(/claims something about our users/);
    const stat = 'Hi Jen, half the people on our site ask about this.\n\nFree tomorrow?\n\nAshish';
    expect(findDraftProblems({ ...good, chatMessage: stat }).join('\n')).toMatch(/claims something about our users/);
  });
  it('catches a note over 200 characters', () => {
    expect(findDraftProblems({ ...good, invitationNote: 'x'.repeat(205) }).join('\n')).toMatch(/invitationNote/);
  });
});

describe('ongoing conversations', () => {
  it('still asks a follow-up to name something about them', () => {
    const text = 'Hi Hiromi, did you get a chance to fill in the listing form? Happy to do a quick meet if anything is unclear?\n\nAshish';
    const drafts = { chatMessage: text, inmailBody: text, invitationNote: '', subject: 'Your form', hook: 'Japan-Europe coaching', company: 'Zelkova Partners' };
    expect(findDraftProblems(drafts, { isOngoing: true }).some((problem) => problem.includes('nothing specific'))).toBe(true);
  });
  it('passes the personal listing-form nudge from the rules', () => {
    const text = 'Hi Hiromi, did you get a chance to fill in the listing form for Zelkova Partners? If anything in it is unclear, happy to do a quick meet and go through it together?\n\nAshish';
    const drafts = { chatMessage: text, inmailBody: text, invitationNote: '', subject: 'Your listing form', hook: 'Japan-Europe coaching', company: 'Zelkova Partners' };
    expect(findDraftProblems(drafts, { isOngoing: true })).toEqual([]);
  });
  it('rejects proposing days once the listing form was sent', () => {
    const text = 'Hi Hiromi, did you get a chance to fill in the listing form for Zelkova Partners? If anything in it is unclear, especially how to describe your cross-cultural coaching work, would you have time for a quick online meeting tomorrow or Wednesday?';
    const drafts = { chatMessage: text, inmailBody: text, invitationNote: '', subject: 'Your listing form', hook: 'cross-cultural coaching', company: 'Zelkova Partners' };
    expect(findDraftProblems(drafts, { isFormSent: true }).some((problem) => problem.includes('proposes a day'))).toBe(true);
  });
  it('passes the form nudge that offers a meet only for questions', () => {
    const text = 'Hi Hiromi, did you get a chance to fill in the listing form for Zelkova Partners? If you have any questions, especially on how to describe the Japan–Europe coaching, just tell me and we can set up a quick meet whenever it suits you.\n\nAshish';
    const drafts = { chatMessage: text, inmailBody: text, invitationNote: '', subject: 'Your listing form', hook: 'Japan-Europe coaching', company: 'Zelkova Partners' };
    expect(findDraftProblems(drafts, { isFormSent: true })).toEqual([]);
  });
  it('still flags "listing" as a pitch in a first message', () => {
    const text = 'Hi Hiromi, would a listing for Zelkova Partners interest you?\n\nAshish';
    expect(findDraftProblems({ chatMessage: text, inmailBody: text, invitationNote: '', subject: 'x', company: 'Zelkova Partners' }).some((problem) => problem.includes('listing'))).toBe(true);
  });
});

describe('connection note', () => {
  it('flags a meeting ask in the note', () => {
    const note = 'Hi Jen, your German style CV template is very practical. I run a job site for people moving to Germany. Open to a short online meet tomorrow or Wednesday?';
    expect(findDraftProblems({ ...good, invitationNote: note }).some((problem) => problem.startsWith('invitationNote: no meeting ask'))).toBe(true);
  });
  it('passes a note that only earns the accept', () => {
    const note = 'Hi Jen, your German style CV template is very practical, especially the part on what to leave out. I run a job site for people moving to Germany and would be glad to connect.';
    expect(findDraftProblems({ ...good, invitationNote: note }).filter((problem) => problem.startsWith('invitationNote'))).toEqual([]);
  });
});
