import React from 'react';
import { DAILY_SAFE_LIMIT, WEEKLY_SAFE_LIMIT } from '../../background/outreach/contactChecks';
import type { Contact } from '../../shared/outreach.types';
import { deriveLastActivityAt, deriveNextStep, formatWhen } from '../../shared/contactProgress';
import { openInCurrentTab } from '../hooks/useActiveTab';
import { isFollowUpDue } from '../hooks/useContacts';

const DAY_MS = 86_400_000;
const LIST_LIMIT = 6;

const openTracker = () => void chrome.tabs.create({ url: chrome.runtime.getURL('/tracker.html') });

/** One short line per person: name, business, next step. Click opens their profile. */
function PersonLine({ contact }: { contact: Contact }) {
  const nextStep = deriveNextStep(contact);
  return (
    <li>
      <div className="grow">
        <button type="button" className="link-btn" onClick={() => void openInCurrentTab(contact.profileUrl)}>{contact.personName || contact.id}</button>
        <div className="sub">{[contact.company || contact.role, contact.sentAt ? `sent ${formatWhen(contact.sentAt)}` : ''].filter(Boolean).join(' · ')}</div>
      </div>
      <span className={`chip-status ${nextStep.tone === 'due' ? 'warn' : nextStep.tone === 'done' ? 'ok' : ''}`}>{nextStep.label}</span>
    </li>
  );
}

/** A glance at your outreach; the full list with filters lives in the tracker page. */
export default function PeopleView({ contacts }: { contacts: Contact[] }) {
  if (!contacts.length)
    return (
      <section className="card empty">
        Nobody yet.<br />Open a provider’s LinkedIn profile and press <b>Write invite</b>.
      </section>
    );
  const now = Date.now();
  const sentToday = contacts.filter((contact) => contact.sentAt && now - contact.sentAt < DAY_MS).length;
  const sentThisWeek = contacts.filter((contact) => contact.sentAt && now - contact.sentAt < 7 * DAY_MS).length;
  const due = contacts.filter(isFollowUpDue).sort((first, second) => (first.sentAt ?? 0) - (second.sentAt ?? 0));
  const needReply = contacts.filter((contact) => contact.status === 'replied');
  const toDoCount = due.length + needReply.length;
  const recent = [...contacts].sort((first, second) => deriveLastActivityAt(second) - deriveLastActivityAt(first)).slice(0, 5);
  const paceWarning =
    sentThisWeek >= WEEKLY_SAFE_LIMIT
      ? `${sentThisWeek} sent in 7 days: slow down to keep your account safe.`
      : sentToday >= DAILY_SAFE_LIMIT
        ? `${sentToday} sent today: continue tomorrow.`
        : '';
  return (
    <div className="stack">
      <section className="card">
        <div className="card-head">
          <span className="card-title">Your outreach</span>
          <span className="card-help">{contacts.length} people</span>
        </div>
        <div className="stats">
          <div className="stat"><b>{sentToday}</b><span>today / {DAILY_SAFE_LIMIT}</span></div>
          <div className="stat"><b>{sentThisWeek}</b><span>week / {WEEKLY_SAFE_LIMIT}</span></div>
          <div className="stat"><b>{due.length}</b><span>follow-ups due</span></div>
        </div>
        {paceWarning && <p className="notice">{paceWarning}</p>}
        <button type="button" className="btn primary wide" onClick={openTracker}>Open tracker (full page)</button>
      </section>

      {toDoCount > 0 && (
        <section className="card">
          <div className="card-head">
            <span className="card-title">To do now</span>
            <span className="card-help">{toDoCount}</span>
          </div>
          <ul className="list">
            {[...needReply, ...due].slice(0, LIST_LIMIT).map((contact) => <PersonLine key={contact.id} contact={contact} />)}
          </ul>
          {toDoCount > LIST_LIMIT && (
            <button type="button" className="link-btn" onClick={openTracker}>See all {toDoCount} in the tracker</button>
          )}
        </section>
      )}

      <section className="card">
        <div className="card-head"><span className="card-title">Latest</span></div>
        <ul className="list">
          {recent.map((contact) => <PersonLine key={contact.id} contact={contact} />)}
        </ul>
      </section>
    </div>
  );
}
