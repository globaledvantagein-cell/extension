# EJG Outreach

A Chrome extension for reaching service providers on LinkedIn (immigration lawyers, relocation agencies, tax advisers, coaches…) and getting a short call with them, so we can onboard them to [englishjobsgermany.com/services](https://englishjobsgermany.com/services) ourselves.

## Read-only on LinkedIn (no bot risk)

The extension **never clicks, scrolls, types or makes requests on LinkedIn**. It only reads the page as you see it. You copy the message, paste it and press Send yourself. Nothing it does looks like automation to LinkedIn.

- About, Experience and other sections load only when *you* scroll. If some have not loaded, the extension tells you to scroll down once.
- Text cut with "… more" is already complete in the page, so it is read without a click.
- Contact info and posts are used only if you opened them yourself (their activity page, the Contact info box).
- The "Explore Premium profiles" sidebar (other people), LinkedIn's footer and language list are left out of what is read.

## What it does

On a LinkedIn profile, press **Write invite** (bottom right, like Fillr's widget):

1. reads the profile (and posts / Contact info if you opened them),
2. searches the web for them and their business (Gemini with Google Search: website, reviews, directories, news),
3. works out what services they offer, who their clients are, what sets them apart, and which of our users need exactly them,
4. writes a message only they could get, asking for a short call. No sales pitch, no link, nothing about how working with us goes (that is for the call),
5. checks it in code (no generic opener, no ad words, names something real about them) and repairs it once if needed,
6. copies it. Three versions: **Chat** (connected), **Email-style** with a subject (InMail / Open Profile), **Connect note** (200 characters).

When you press Send yourself, it notices and saves the person as "Sent" (People tab), so you never write twice and see who is due a follow-up.

## Install (developer mode)

```
npm install
npm run build
```

`chrome://extensions` → Developer mode → Load unpacked → `.output/chrome-mv3`. Click the extension icon for the side panel → Settings → paste Gemini keys from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) → Test keys.

## Side panel

- **Write**: the same writing for the profile you have open, plus **Find providers**: one-click LinkedIn *Services* searches per category, limited to Germany, and a guide.
- **People**: everyone you wrote to, status, notes, follow-ups due, CSV.
- **Settings**: keys, your name, "About you" for real common ground, live facts about English Jobs Germany (read from the site daily).

## Finding providers (checked on LinkedIn)

Use LinkedIn's **Services** search (`/search/results/services/`), not people search: it lists people who offer a service and show "Request services", so they want clients. Limit to Germany (`geoUrn=["101282230"]`) and use the words providers use about themselves ("Fachanwalt Migrationsrecht", "Steuerberater Englisch", "relocation consultant", "sworn translator"). Example: "immigration lawyer" in Germany → 552 providers; people search for the same words → mostly recruiters.

## Code

```
entrypoints/                 background.ts, linkedin.content.ts, sidepanel/
src/content/linkedin/        read-only page reading, send detection, widget/ (Write invite card)
src/sidepanel/               React side panel: App, views/, hooks/, styles/
src/background/ai/           Gemini client (Fillr's way: Flash → Flash-Lite → Gemma, busy/limit handling)
src/background/outreach/     web research, writing rules, prompt, quality check (+ tests)
src/background/site/         live facts from englishjobsgermany.com
src/storage/, src/messaging/ settings, contacts, typed messages
```

`npm test` runs the unit tests, `npm run typecheck` checks types.
