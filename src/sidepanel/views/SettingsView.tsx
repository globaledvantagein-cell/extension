import React, { useEffect, useRef, useState } from 'react';
import { sendRuntimeMessage, type MessageMap } from '../../messaging/messages';
import { loadSettings, saveSettings, type MessageLanguage, type OutreachSettings } from '../../storage/settings.repository';
import KeysCard from './settings/KeysCard';
import UsageCard from './settings/UsageCard';

const AUTOSAVE_DELAY_MS = 600;

/** One labelled field: label, the control, a short help line. */
function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {help && <span className="field-help">{help}</span>}
    </label>
  );
}

/** What the message may say about English Jobs Germany, read live from the site. */
function SiteFactsCard() {
  const [facts, setFacts] = useState<MessageMap['GET_SITE_FACTS']['response']>();
  const [isLoading, setIsLoading] = useState(false);
  const load = async (shouldRefresh: boolean) => {
    setIsLoading(true);
    await sendRuntimeMessage('GET_SITE_FACTS', { shouldRefresh }).then(setFacts).catch(() => undefined);
    setIsLoading(false);
  };
  useEffect(() => void load(false), []);
  return (
    <section className="card">
      <div className="card-head">
        <span className="card-title">About English Jobs Germany</span>
        <button type="button" className="btn small" disabled={isLoading} onClick={() => void load(true)}>{isLoading ? 'Reading…' : 'Refresh'}</button>
      </div>
      <p className="card-help">
        {facts?.isFromSite ? `Read from englishjobsgermany.com ${new Date(facts.fetchedAt).toLocaleDateString()}. The message uses one sentence of it at most.` : 'Could not reach the site: built-in facts are used.'}
      </p>
      <details className="fold">
        <summary>What it knows</summary>
        <p className="facts">{facts?.aboutUs ?? 'Loading…'}</p>
      </details>
    </section>
  );
}

/** Settings as cards; every change saves by itself. */
export default function SettingsView() {
  const [settings, setSettings] = useState<OutreachSettings>();
  const [savedAt, setSavedAt] = useState(0);
  const saveTimer = useRef<number>();
  useEffect(() => void loadSettings().then(setSettings), []);
  if (!settings) return null;

  const persist = async (next: OutreachSettings) => {
    await saveSettings(next);
    setSavedAt(Date.now());
  };
  const update = (changes: Partial<OutreachSettings>) => {
    const next = { ...settings, ...changes };
    setSettings(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void persist(next), AUTOSAVE_DELAY_MS);
  };
  const updateKeys = async (geminiKeys: string[]) => {
    const next = { ...settings, geminiKeys };
    setSettings(next);
    await persist(next);
  };

  return (
    <div className="stack">
      {savedAt > 0 && <p className="notice ok">Saved ✓</p>}
      <KeysCard keys={settings.geminiKeys} onChange={updateKeys} />
      <UsageCard />
      <section className="card">
        <span className="card-title">You</span>
        <div className="row">
          <Field label="First name"><input value={settings.senderName} onChange={(event) => update({ senderName: event.target.value })} /></Field>
          <Field label="Role"><input value={settings.senderRole} onChange={(event) => update({ senderRole: event.target.value })} /></Field>
        </div>
        <Field label="About you" help="Only for real common ground: your city, where you are from, languages, your own move.">
          <textarea rows={2} value={settings.senderBackground} onChange={(event) => update({ senderBackground: event.target.value })} placeholder="From India, moved to Berlin in 2019, speak Hindi and English" />
        </Field>
        <Field label="How you write" help="Paste 1 to 3 messages you wrote yourself. It copies your tone, never their content.">
          <textarea rows={3} value={settings.writingSamples} onChange={(event) => update({ writingSamples: event.target.value })} placeholder="Hey Sam, saw your post on the Anmeldung chaos in Berlin. Got 10 minutes tomorrow? Ashish" />
        </Field>
      </section>
      <section className="card">
        <span className="card-title">Message</span>
        <Field label="Ask them for" help="The day is worked out for you: today or tomorrow on a weekday morning, never a weekend or German holiday.">
          <select value={settings.meetingKind} onChange={(event) => update({ meetingKind: event.target.value as OutreachSettings['meetingKind'] })}>
            <option value="online">A short online meeting (Google Meet or Zoom)</option>
            <option value="call">A short phone call</option>
            <option value="inPerson">Coffee in person, or online</option>
          </select>
        </Field>
        <Field label="Language">
          <select value={settings.messageLanguage} onChange={(event) => update({ messageLanguage: event.target.value as MessageLanguage })}>
            <option value="english">Always English</option>
            <option value="theirs">The language of their profile (German uses "Sie")</option>
          </select>
        </Field>
        <Field label="Always consider (optional)">
          <input value={settings.extraNote} onChange={(event) => update({ extraNote: event.target.value })} placeholder="I am in Berlin and can meet in person" />
        </Field>
        <Field label="Extra facts about us (optional)">
          <textarea rows={2} value={settings.extraAboutUs} onChange={(event) => update({ extraAboutUs: event.target.value })} />
        </Field>
      </section>
      <SiteFactsCard />
    </div>
  );
}
