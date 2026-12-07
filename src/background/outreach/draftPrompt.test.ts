import { describe, expect, it } from 'vitest';
import { deriveConversationStage } from './draftPrompt';

describe('deriveConversationStage', () => {
  it('sees the listing form link in the chat', () => {
    expect(deriveConversationStage('You: Hi Hiromi, As promised ... https://englishjobsgermany.com/for-businesses/details#t=abc')).toBe('listingFormSent');
  });
  it('knows an ordinary chat', () => {
    expect(deriveConversationStage('You: Hi Jen, would you have time to meet?')).toBe('talking');
  });
  it('is none without a chat', () => {
    expect(deriveConversationStage(undefined)).toBe('none');
  });
});
