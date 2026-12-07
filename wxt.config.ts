import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'EJG Outreach: personal LinkedIn invites',
    short_name: 'EJG Outreach',
    description:
      'Reads a LinkedIn profile, looks the business up on the web and writes a personal message asking for a short call. You press Send.',
    permissions: ['storage', 'sidePanel', 'scripting', 'alarms', 'notifications'],
    host_permissions: [
      'https://www.linkedin.com/*',
      'https://generativelanguage.googleapis.com/*',
      // Live facts about the site (description, job counts, Services categories) for the message.
      'https://englishjobsgermany.com/*',
    ],
    action: { default_title: 'Open EJG Outreach' },
    // The logo inside the Write invite widget on LinkedIn pages.
    web_accessible_resources: [{ resources: ['icon/48.png'], matches: ['https://www.linkedin.com/*'] }],
  },
});
