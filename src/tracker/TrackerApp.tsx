import React, { useEffect, useMemo, useState } from 'react';
import { DAILY_SAFE_LIMIT, WEEKLY_SAFE_LIMIT } from '../background/outreach/contactChecks';
import { sendRuntimeMessage } from '../messaging/messages';
import { CONTACT_STATUSES, CONTACT_STATUS_LABELS, type Contact, type ContactStatus } from '../shared/outreach.types';
import { deleteContacts, updateContacts } from '../storage/contacts.repository';
import { deriveLastActivityAt, deriveNextStep, formatWhen } from '../sidepanel/contactProgress';
import { downloadContactsCsv } from '../sidepanel/contactsCsv';
import { isFollowUpDue, useContacts } from '../sidepanel/hooks/useContacts';

const DAY_MS = 86_400_000;
const PAGE_SIZE = 50;
type View = 'all' | 'followUp' | ContactStatus;
type SortKey = 'next' | 'recent' | 'sent' | 'name';

const VIEW_LABELS: Record<View, string> = {
  all: 'All',
  followUp: 'Follow-up due',
  drafted: 'Not sent',
  sent: 'Waiting',
  replied: 'Replied',
  meeting: 'Meeting',
  onboarded: 'Onboarded',
  notInterested: 'Not interested',
};
const VIEWS: View[] = ['all', 'followUp', 'drafted', 'sent', 'replied', 'meeting', 'onboarded', 'notInterested'];
const SORT_LABELS: Record<SortKey, string> = { next: 'What to do next', recent: 'Latest activity', sent: 'Sent date', name: 'Name' };

const matchesView = (contact: Contact, view: View) =>
  view === 'all' ? true : view === 'followUp' ? isFollowUpDue(contact) : contact.status === view;

function compareContacts(sortKey: SortKey) {
  return (first: Contact, second: Contact) => {
    if (sortKey === 'name') return (first.personName || first.id).localeCompare(second.personName || second.id);
    if (sortKey === 'sent') return (second.sentAt ?? 0) - (first.sentAt ?? 0);
    if (sortKey === 'recent') return deriveLastActivityAt(second) - deriveLastActivityAt(first);
    return deriveNextStep(first).rank - deriveNextStep(second).rank || (first.sentAt ?? Infinity) - (second.sentAt ?? Infinity);
  };
}

const openProfile = (url: string) => void chrome.tabs.create({ url });

function PersonRow({ contact, isSelected, onSelect }: { contact: Contact; isSelected: boolean; onSelect: (isOn: boolean) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const nextStep = deriveNextStep(contact);
  return (
    <>
      <tr className={isSelected ? 'selected' : undefined}>
        <td className="cell-check">
          <input type="checkbox" checked={isSelected} onChange={(event) => onSelect(event.target.checked)} aria-label={`Select ${contact.personName}`} />
        </td>
        <td className="cell-person">
          <button type="button" className="link-btn" onClick={() => openProfile(contact.profileUrl)} title="Open their LinkedIn profile">
            {contact.personName || contact.id}
          </button>
          <div className="sub">{[contact.role, contact.company].filter(Boolean).join(' · ') || '—'}</div>
        </td>
        <td className="cell-category">{contact.category || <span className="sub">—</span>}</td>
        <td>
          <select
            className={`status-select tone-${contact.status}`}
            value={contact.status}
            onChange={(event) => void sendRuntimeMessage('UPDATE_CONTACT', { contactId: contact.id, status: event.target.value as ContactStatus })}
          >
            {CONTACT_STATUSES.map((status) => <option key={status} value={status}>{CONTACT_STATUS_LABELS[status]}</option>)}
          </select>
        </td>
        <td className="cell-when">
          {contact.sentAt ? formatWhen(contact.sentAt) : <span className="sub">—</span>}
          {contact.followUpCount > 0 && <div className="sub">+{contact.followUpCount} follow-up{contact.followUpCount > 1 ? 's' : ''}</div>}
        </td>
        <td><span className={`next next-${nextStep.tone}`}>{nextStep.label}</span></td>
        <td className="cell-note">
          <input
            key={contact.note ?? ''}
            defaultValue={contact.note ?? ''}
            placeholder="Add a note"
            onBlur={(event) => {
              const note = event.target.value.trim();
              if (note !== (contact.note ?? '')) void sendRuntimeMessage('UPDATE_CONTACT', { contactId: contact.id, note });
            }}
          />
        </td>
        <td className="cell-more">
          <button type="button" className="icon-btn" aria-expanded={isOpen} title="Show the message you sent" onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? '▾' : '▸'}
          </button>
        </td>
      </tr>
      {isOpen && (
        <tr className="detail-row">
          <td />
          <td colSpan={7}>
            <div className="detail">
              <div className="detail-label">First message you sent</div>
              <p className="detail-text">{contact.firstMessage || 'Not sent yet, or sent before the extension kept messages.'}</p>
              <div className="sub">Drafted {formatWhen(contact.draftedAt)}{contact.sentAt ? ` · sent ${formatWhen(contact.sentAt)}` : ''}</div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Everyone you wrote to, in a table that still works with hundreds of people. */
export default function TrackerApp() {
  const contacts = useContacts();
  const [view, setView] = useState<View>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('next');
  const [page, setPage] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const now = Date.now();
  const sentToday = contacts.filter((contact) => contact.sentAt && now - contact.sentAt < DAY_MS).length;
  const sentThisWeek = contacts.filter((contact) => contact.sentAt && now - contact.sentAt < 7 * DAY_MS).length;
  const everSent = contacts.filter((contact) => contact.sentAt).length;
  const answered = contacts.filter((contact) => ['replied', 'meeting', 'onboarded', 'notInterested'].includes(contact.status)).length;
  const categories = useMemo(() => [...new Set(contacts.map((contact) => contact.category).filter(Boolean) as string[])].sort(), [contacts]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return contacts
      .filter((contact) => matchesView(contact, view))
      .filter((contact) => !category || contact.category === category)
      .filter((contact) => !needle || [contact.personName, contact.company, contact.role, contact.category, contact.note].join(' ').toLowerCase().includes(needle))
      .sort(compareContacts(sortKey));
  }, [contacts, view, category, query, sortKey]);

  useEffect(() => setPage(0), [view, category, query, sortKey]);
  // Forget selections of people who were removed.
  useEffect(() => setSelectedIds((previous) => new Set([...previous].filter((id) => contacts.some((contact) => contact.id === id)))), [contacts]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = shown.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const isPageSelected = pageRows.length > 0 && pageRows.every((contact) => selectedIds.has(contact.id));

  const select = (ids: string[], isOn: boolean) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const id of ids) if (isOn) next.add(id); else next.delete(id);
      return next;
    });
  const setStatusForSelected = async (status: ContactStatus) => {
    await updateContacts([...selectedIds], { status });
    setSelectedIds(new Set());
  };
  const removeSelected = async () => {
    if (!confirm(`Remove ${selectedIds.size} people from the tracker? Their saved messages go too.`)) return;
    await deleteContacts([...selectedIds]);
    setSelectedIds(new Set());
  };

  const paceNote =
    sentThisWeek >= WEEKLY_SAFE_LIMIT
      ? `${sentThisWeek} sent in 7 days: slow down, LinkedIn allows about 100 invitations a week.`
      : sentToday >= DAILY_SAFE_LIMIT
        ? `${sentToday} sent today: about ${DAILY_SAFE_LIMIT} a day is a safe pace, continue tomorrow.`
        : '';

  return (
    <div className="tracker">
      <header className="tracker-head">
        <img src="/logo.jpeg" alt="English Jobs Germany" className="brand-logo" />
        <div>
          <h1>Outreach tracker</h1>
          <div className="sub">Everyone you wrote to on LinkedIn, and what to do next with each.</div>
        </div>
        <button type="button" className="btn" onClick={() => downloadContactsCsv(shown)} disabled={!shown.length}>
          Export {shown.length === contacts.length ? 'all' : `${shown.length}`} as CSV
        </button>
      </header>

      <section className="kpis">
        <div className="kpi"><span>Sent today</span><b>{sentToday}<small> / {DAILY_SAFE_LIMIT}</small></b></div>
        <div className="kpi"><span>Sent this week</span><b>{sentThisWeek}<small> / {WEEKLY_SAFE_LIMIT}</small></b></div>
        <div className="kpi"><span>Follow-ups due</span><b className={contacts.some(isFollowUpDue) ? 'warn' : undefined}>{contacts.filter(isFollowUpDue).length}</b></div>
        <div className="kpi"><span>Answer rate</span><b>{everSent ? Math.round((answered / everSent) * 100) : 0}<small>%</small></b></div>
        <div className="kpi"><span>Meetings</span><b>{contacts.filter((contact) => contact.status === 'meeting').length}</b></div>
        <div className="kpi"><span>Onboarded</span><b className="ok">{contacts.filter((contact) => contact.status === 'onboarded').length}</b></div>
      </section>
      {paceNote && <p className="notice">{paceNote}</p>}

      <nav className="views" role="tablist">
        {VIEWS.map((option) => {
          const count = contacts.filter((contact) => matchesView(contact, option)).length;
          return (
            <button key={option} type="button" role="tab" aria-selected={view === option} onClick={() => setView(option)} data-tone={option === 'followUp' && count ? 'warn' : undefined}>
              {VIEW_LABELS[option]} <span className="count">{count}</span>
            </button>
          );
        })}
      </nav>

      <div className="toolbar">
        <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, business, note…" />
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {categories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <label className="sort">
          Sort
          <select value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => <option key={key} value={key}>{SORT_LABELS[key]}</option>)}
          </select>
        </label>
      </div>

      {selectedIds.size > 0 && (
        <div className="bulk-bar">
          <b>{selectedIds.size} selected</b>
          <select value="" onChange={(event) => event.target.value && void setStatusForSelected(event.target.value as ContactStatus)}>
            <option value="">Set status…</option>
            {CONTACT_STATUSES.map((status) => <option key={status} value={status}>{CONTACT_STATUS_LABELS[status]}</option>)}
          </select>
          <button type="button" className="btn" onClick={() => downloadContactsCsv(contacts.filter((contact) => selectedIds.has(contact.id)))}>Export</button>
          <button type="button" className="btn danger" onClick={() => void removeSelected()}>Remove</button>
          <button type="button" className="link-btn" onClick={() => setSelectedIds(new Set())}>Clear</button>
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="cell-check">
                <input type="checkbox" checked={isPageSelected} onChange={(event) => select(pageRows.map((contact) => contact.id), event.target.checked)} aria-label="Select this page" />
              </th>
              <th>Person</th>
              <th>Category</th>
              <th>Status</th>
              <th>Sent</th>
              <th>Next step</th>
              <th>Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pageRows.map((contact) => (
              <PersonRow key={contact.id} contact={contact} isSelected={selectedIds.has(contact.id)} onSelect={(isOn) => select([contact.id], isOn)} />
            ))}
          </tbody>
        </table>
        {!contacts.length && <div className="empty">Nobody yet. Open a provider’s LinkedIn profile and press <b>Write invite</b>.</div>}
        {contacts.length > 0 && !shown.length && <div className="empty">Nobody matches these filters.</div>}
      </div>

      {shown.length > PAGE_SIZE && (
        <footer className="pager">
          <span className="sub">{currentPage * PAGE_SIZE + 1}–{Math.min(shown.length, (currentPage + 1) * PAGE_SIZE)} of {shown.length}</span>
          <button type="button" className="btn" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <button type="button" className="btn" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</button>
        </footer>
      )}
    </div>
  );
}
