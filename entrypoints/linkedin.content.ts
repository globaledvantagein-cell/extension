import { startLinkedInPage } from '../src/content/linkedin/pageMessageHandler';

export default defineContentScript({
  matches: ['https://www.linkedin.com/*'],
  main(context) {
    startLinkedInPage(context);
  },
});
