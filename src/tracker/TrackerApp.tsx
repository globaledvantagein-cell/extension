import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DAILY_SAFE_LIMIT, WEEKLY_SAFE_LIMIT } from '../background/outreach/contactChecks';
import { sendRuntimeMessage } from '../messaging/messages';
import { deriveLastActivityAt, deriveNextStep, formatWhen, isToDoToday, type NextAction } from '../shared/contactProgress';
import { calendarDaysFrom, daysSince, isFollowUpDue } from '../shared/contactTiming';
import type { Contact, ContactChanges } from '../shared/outreach.types';
import { STATUS_CHOICES, STATUS_CHOICE_LABELS, STATUS_CHOICE_TONES, deriveStatusChoice, toContactChanges, type StatusChoice } from '../shared/statusChoices';
import { buildBackupFile, restoreBackupFile } from '../storage/backup.repository';
import { deleteContacts, updateContacts } from '../storage/contacts.repository';
import { downloadContactsCsv } from '../sidepanel/contactsCsv';
import { useContacts } from '../sidepanel/hooks/useContacts';
import { PillMenu, type PillMenuItem } from './PillMenu';

const DAY_MS = 86_400_000;
const PAGE_SIZE = 50;

/** Where people are, as tabs. "To do" is everyone who needs you today. */
const VIEWS = ['todo', 'followUp', 'invited', 'waiting', 'replied', 'meeting', 'onboarded', 'drafted', 'closed', 'all'] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABELS: Record<View, string> = {
  todo: 'To do',
  followUp: 'Follow-up due',
  invited: 'Invites',
  waiting: 'Waiting',
  replied: 'Replied',
  meeting: 'Meetings',
  onboarded: 'Onboarded',
  drafted: 'Not sent',
  closed: 'Closed',
  all: 'All',
};

const FOLLOW_UP_FILTERS = ['any', 'none', 'one', 'two'] as const;
type FollowUpFilter = (typeof FOLLOW_UP_FILTERS)[number];
const FOLLOW_UP_LABELS: Record<FollowUpFilter, string> = { any: 'Any', none: 'None yet', one: '1 sent', two: '2 sent' };

const AGE_FILTERS = ['any', 'week', 'older', 'stale'] as const;
type AgeFilter = (typeof AGE_FILTERS)[number];
const AGE_LABELS: Record<AgeFilter, string> = { any: 'Any time', week: 'This week', older: '1 to 2 weeks', stale: 'Over 2 weeks' };

type SortKey = 'next' | 'name' | 'last';
const STATUS_ITEMS: PillMenuItem<StatusChoice>[] = STATUS_CHOICES.map((choice) => ({ value: choice, label: STATUS_CHOICE_LABELS[choice], tone: STATUS_CHOICE_TONES[choice] }));

function matchesView(contact: Contact, view: View): boolean {
  const nextStep = deriveNextStep(contact);
  switch (view) {
    case 'all':
      return true;
    case 'todo':
      return isToDoToday(contact);
    case 'followUp':
      return isFollowUpDue(contact);
    case 'waiting':
      return contact.status === 'sent' && !isFollowUpDue(contact) && nextStep.tone !== 'off';
    case 'closed':
      return contact.status === 'notInterested' || ((contact.status === 'sent' || contact.status === 'invited') && nextStep.tone === 'off');
    default:
      return contact.status === view;
  }
}

const matchesFollowUps = (contact: Contact, filter: FollowUpFilter) =>
  filter === 'any' || (filter === 'none' ? contact.followUpCount === 0 : filter === 'one' ? contact.followUpCount === 1 : contact.followUpCount >= 2);

function matchesAge(contact: Contact, filter: AgeFilter): boolean {
  if (filter === 'any') return true;
  if (!contact.sentAt) return false;
  const days = daysSince(contact.sentAt);
  return filter === 'week' ? days < 7 : filter === 'older' ? days >= 7 && days < 14 : days >= 14;
}

function compareContacts(sortKey: SortKey) {
  return (first: Contact, second: Contact) => {
    if (sortKey === 'name') return (first.personName || first.id).localeCompare(second.personName || second.id);
    if (sortKey === 'last') return deriveLastActivityAt(second) - deriveLastActivityAt(first);
    // What to do next; among equals, whoever has waited longest first.
    return deriveNextStep(first).rank - deriveNextStep(second).rank || (first.sentAt ?? Infinity) - (second.sentAt ?? Infinity);
  };
}

/** chrome.storage timestamps to and from the browser's date inputs (local time). */
const pad = (value: number) => String(value).padStart(2, '0');
function toInputValue(timestamp: number | undefined, withTime: boolean): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}` : day;
}
const fromInputValue = (value: string) => (value ? new Date(value.length === 10 ? `${value}T09:00` : value).getTime() : 0);

const openProfile = (url: string) => void chrome.tabs.create({ url });
const updatePerson = (contactId: string, changes: ContactChanges) => void sendRuntimeMessage('UPDATE_CONTACT', { contactId, ...changes });

function runAction(contact: Contact, action: NextAction) {
  if (action.kind === 'open') openProfile(contact.profileUrl);
  else if (action.kind === 'clearReminder') updatePerson(contact.id, { remindAt: 0 });
  else updatePerson(contact.id, { status: action.status });
}

function Chips<TValue extends string>({ label, options, labels, value, onChange }: { label: string; options: readonly TValue[]; labels: Record<TValue, string>; value: TValue; onChange: (value: TValue) => void }) {
  return (
    <div className="chip-group" role="group" aria-label={label}>
      <span className="chip-group-label">{label}</span>
      {options.map((option) => (
        <button key={option} type="button" className="filter-chip" aria-pressed={value === option} onClick={() => onChange(option)}>
          {labels[option]}
        </button>
      ))}
    </div>
  );
}

/** Meeting date, reminder and the first message: the details you open with ▸. */
function PersonDetail({ contact }: { contact: Contact }) {
  return (
    <div className="detail">
      <div className="detail-fields">
        <label className="date-field">
          <span>Meeting</span>
          <input type="datetime-local" defaultValue={toInputValue(contact.meetingAt, true)} key={`m${contact.meetingAt ?? 0}`} onChange={(event) => updatePerson(contact.id, { meetingAt: fromInputValue(event.target.value), ...(event.target.value && contact.status !== 'onboarded' ? { status: 'meeting' } : {}) })} />
        </label>
        <label className="date-field">
          <span>Remind me on</span>
          <input type="date" defaultValue={toInputValue(contact.remindAt, false)} key={`r${contact.remindAt ?? 0}`} onChange={(event) => updatePerson(contact.id, { remindAt: fromInputValue(event.target.value) })} />
        </label>
        {(contact.meetingAt || contact.remindAt) ? (
          <button type="button" className="link-btn" onClick={() => updatePerson(contact.id, { meetingAt: 0, remindAt: 0 })}>Clear dates</button>
        ) : null}
      </div>
      <div className="detail-label">{contact.category ? `${contact.category} · ` : ''}First message you sent</div>
      <p className="detail-text">{contact.firstMessage || 'Not sent yet, or sent before the extension kept messages.'}</p>
      <div className="sub">Written {formatWhen(contact.draftedAt)}{contact.sentAt ? ` · last message ${formatWhen(contact.sentAt)}` : ''}</div>
    </div>
  );
}

function PersonRow({ contact, isSelected, onSelect }: { contact: Contact; isSelected: boolean; onSelect: (isOn: boolean) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const nextStep = deriveNextStep(contact);
  const needsMeetingDate = contact.status === 'meeting' && !contact.meetingAt;
  return (
    <>
      <tr className={isSelected ? 'selected' : undefined}>
        <td className="cell-check">
          <input type="checkbox" checked={isSelected} onChange={(event) => onSelect(event.target.checked)} aria-label={`Select ${contact.personName}`} />
        </td>
        <td className="cell-person">
          <button type="button" className="person-link" onClick={() => openProfile(contact.profileUrl)} title="Open their LinkedIn profile">
            {contact.personName || contact.id}
          </button>
          <div className="sub">{[contact.role, contact.company].filter(Boolean).join(' · ') || contact.category || ''}</div>
        </td>
        <td>
          <PillMenu
            ariaLabel={`Status of ${contact.personName}`}
            items={STATUS_ITEMS}
            value={deriveStatusChoice(contact)}
            onChange={(choice) => {
              updatePerson(contact.id, toContactChanges(choice, contact));
              if (choice === 'meeting') setIsOpen(true);
            }}
          />
        </td>
        <td className="cell-when">
          {contact.sentAt ? formatWhen(contact.sentAt) : <span className="sub">not sent</span>}
        </td>
        <td className="cell-next">
          <span className={`next next-${nextStep.tone}`}>{nextStep.label}</span>
          {needsMeetingDate ? (
            <button type="button" className="action-btn" onClick={() => setIsOpen(true)}>Add date</button>
          ) : (
            nextStep.action && (
              <button
                type="button"
                className={`action-btn ${nextStep.tone === 'due' ? 'primary' : ''}`}
                onClick={() => {
                  runAction(contact, nextStep.action!);
                  if (nextStep.action!.kind === 'status' && nextStep.action!.status === 'meeting') setIsOpen(true);
                }}
              >
                {nextStep.action.label}
                {nextStep.action.kind === 'open' ? ' ↗' : ' ✓'}
              </button>
            )
          )}
        </td>
        <td className="cell-note">
          <input
            key={contact.note ?? ''}
            defaultValue={contact.note ?? ''}
            placeholder="Add a note"
            onBlur={(event) => {
              const note = event.target.value.trim();
              if (note !== (contact.note ?? '')) updatePerson(contact.id, { note });
            }}
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          />
        </td>
        <td className="cell-more">
          <button type="button" className="icon-btn" aria-expanded={isOpen} title={isOpen ? 'Hide details' : 'Meeting date, reminder, first message'} onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? '▾' : '▸'}
          </button>
        </td>
      </tr>
      {isOpen && (
        <tr className="detail-row">
          <td />
          <td colSpan={6}>
            <PersonDetail contact={contact} />
          </td>
        </tr>
      )}
    </>
  );
}

function SortHeader({ label, sortKey, current, onSort }: { label: string; sortKey: SortKey; current: SortKey; onSort: (key: SortKey) => void }) {
  return (
    <th aria-sort={current === sortKey ? 'ascending' : 'none'}>
      <button type="button" className="sort-head" onClick={() => onSort(sortKey)}>
        {label}
        <span aria-hidden="true">{current === sortKey ? ' ↓' : ''}</span>
      </button>
    </th>
  );
}

function downloadBackupFile(text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = `ejg-outreach-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
}

/** Everyone you wrote to, in a table that still works with hundreds of people. */
export default function TrackerApp() {
  const contacts = useContacts();
  const [view, setView] = useState<View>('todo');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [followUps, setFollowUps] = useState<FollowUpFilter>('any');
  const [age, setAge] = useState<AgeFilter>('any');
  const [sortKey, setSortKey] = useState<SortKey>('next');
  const [page, setPage] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [backupNote, setBackupNote] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // "/" jumps to search, as on most web apps.
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, []);

  const now = Date.now();
  const sentToday = contacts.filter((contact) => contact.sentAt && now - contact.sentAt < DAY_MS).length;
  const sentThisWeek = contacts.filter((contact) => contact.sentAt && now - contact.sentAt < 7 * DAY_MS).length;
  const everSent = contacts.filter((contact) => contact.sentAt).length;
  const answered = contacts.filter((contact) => ['replied', 'meeting', 'onboarded', 'notInterested'].includes(contact.status)).length;
  const countView = (option: View) => contacts.filter((contact) => matchesView(contact, option)).length;
  const categoryItems = useMemo<PillMenuItem<string>[]>(() => {
    const counts = new Map<string, number>();
    for (const contact of contacts) if (contact.category) counts.set(contact.category, (counts.get(contact.category) ?? 0) + 1);
    return [{ value: '', label: 'All categories', count: contacts.length }, ...[...counts].sort().map(([name, count]) => ({ value: name, label: name, count }))];
  }, [contacts]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return contacts
      .filter((contact) => matchesView(contact, view))
      .filter((contact) => !category || contact.category === category)
      .filter((contact) => matchesFollowUps(contact, followUps) && matchesAge(contact, age))
      .filter((contact) => !needle || [contact.personName, contact.company, contact.role, contact.category, contact.note].join(' ').toLowerCase().includes(needle))
      .sort(compareContacts(sortKey));
  }, [contacts, view, category, followUps, age, query, sortKey]);

  useEffect(() => setPage(0), [view, category, followUps, age, query, sortKey]);
  // Forget selections of people who were removed.
  useEffect(() => setSelectedIds((previous) => new Set([...previous].filter((id) => contacts.some((contact) => contact.id === id)))), [contacts]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = shown.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const isPageSelected = pageRows.length > 0 && pageRows.every((contact) => selectedIds.has(contact.id));
  const hasFilters = Boolean(category || query || followUps !== 'any' || age !== 'any');
  const clearFilters = () => {
    setCategory('');
    setQuery('');
    setFollowUps('any');
    setAge('any');
  };

  const select = (ids: string[], isOn: boolean) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const id of ids) if (isOn) next.add(id); else next.delete(id);
      return next;
    });
  const setChoiceForSelected = async (choice: StatusChoice) => {
    await updateContacts([...selectedIds], (contact) => toContactChanges(choice, contact));
    setSelectedIds(new Set());
  };
  const removeSelected = async () => {
    if (!confirm(`Remove ${selectedIds.size} people from the tracker? Their saved messages go too.`)) return;
    await deleteContacts([...selectedIds]);
    setSelectedIds(new Set());
  };
  const unsentIds = contacts.filter((contact) => contact.status === 'drafted').map((contact) => contact.id);
  const removeUnsent = async () => {
    if (!confirm(`Remove all ${unsentIds.length} people you only wrote a draft for and never sent to?`)) return;
    await deleteContacts(unsentIds);
  };
  const saveBackup = async () => {
    const backup = await buildBackupFile();
    downloadBackupFile(JSON.stringify(backup, null, 1));
    setBackupNote(`Backup of ${backup.contacts.length} people saved to your Downloads folder.`);
  };
  const restoreBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const addedCount = await restoreBackupFile(await file.text());
      setBackupNote(`Restored: ${addedCount} people added, the others updated. Nothing was deleted.`);
    } catch (error) {
      setBackupNote(error instanceof Error ? error.message : 'Could not read that file.');
    }
  };

  const meetingsToday = contacts.filter((contact) => contact.status === 'meeting' && contact.meetingAt && calendarDaysFrom(contact.meetingAt, now) === 0).length;
  const todayCards: { view: View; label: string; help: string; count: number; tone: string }[] = [
    { view: 'replied', label: 'Replies to answer', help: 'Agree a time with them', count: countView('replied'), tone: 'accent' },
    { view: 'followUp', label: 'Follow-ups due', help: '5 days without an answer', count: countView('followUp'), tone: 'warn' },
    { view: 'invited', label: 'Accepted invites', help: 'Send them the first message', count: contacts.filter((contact) => contact.status === 'invited' && contact.acceptedAt).length, tone: 'warn' },
    { view: 'meeting', label: 'Meetings', help: meetingsToday ? `${meetingsToday} today` : 'Booked, then onboard', count: countView('meeting'), tone: 'accent' },
    { view: 'drafted', label: 'Written, not sent', help: 'Open and send, or remove', count: countView('drafted'), tone: '' },
  ];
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
          <div className="pace">
            <span><b>{sentToday}</b> / {DAILY_SAFE_LIMIT} sent today</span>
            <span><b>{sentThisWeek}</b> / {WEEKLY_SAFE_LIMIT} this week</span>
            <span><b>{everSent ? Math.round((answered / everSent) * 100) : 0}%</b> answered</span>
            <span><b>{contacts.filter((contact) => contact.status === 'onboarded').length}</b> onboarded</span>
          </div>
        </div>
        <div className="head-actions">
          <button type="button" className="btn small" onClick={() => void saveBackup()} title="Download all your people and settings (not your keys) as a file">Back up</button>
          <button type="button" className="btn small" onClick={() => restoreInputRef.current?.click()} title="Bring people back from a backup file">Restore</button>
          <input ref={restoreInputRef} type="file" accept="application/json,.json" hidden onChange={(event) => { void restoreBackup(event.target.files?.[0]); event.target.value = ''; }} />
          <button type="button" className="btn small" onClick={() => downloadContactsCsv(shown)} disabled={!shown.length}>
            Export {shown.length === contacts.length ? 'all' : shown.length} as CSV
          </button>
        </div>
      </header>
      {paceNote && <p className="notice">{paceNote}</p>}
      {backupNote && <p className="notice ok">{backupNote}</p>}

      <section className="today" aria-label="Today">
        {todayCards.map((card) => (
          <button key={card.view} type="button" className="today-card" data-tone={card.tone} aria-pressed={view === card.view} onClick={() => setView(card.view)} disabled={!card.count}>
            <b>{card.count}</b>
            <span className="today-label">{card.label}</span>
            <span className="sub">{card.help}</span>
          </button>
        ))}
      </section>

      <nav className="views" role="tablist">
        {VIEWS.map((option) => (
          <button key={option} type="button" role="tab" aria-selected={view === option} onClick={() => setView(option)}>
            {VIEW_LABELS[option]} <span className="count">{countView(option)}</span>
          </button>
        ))}
      </nav>

      <div className="filters">
        <input ref={searchRef} className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, business, note  ( / )" />
        <Chips label="Follow-ups" options={FOLLOW_UP_FILTERS} labels={FOLLOW_UP_LABELS} value={followUps} onChange={setFollowUps} />
        <Chips label="Last message" options={AGE_FILTERS} labels={AGE_LABELS} value={age} onChange={setAge} />
        <PillMenu ariaLabel="Category" className="category-menu" items={categoryItems} value={category} onChange={setCategory} />
        {hasFilters && <button type="button" className="link-btn" onClick={clearFilters}>Clear filters</button>}
        {view === 'drafted' && unsentIds.length > 0 && (
          <button type="button" className="btn small danger push-right" onClick={() => void removeUnsent()}>Remove all {unsentIds.length} unsent</button>
        )}
      </div>

      {selectedIds.size > 0 && (
        <div className="bulk-bar">
          <b>{selectedIds.size} selected</b>
          <PillMenu ariaLabel="Set status for the selected people" placeholder="Set status" items={STATUS_ITEMS} value="" onChange={(choice) => void setChoiceForSelected(choice)} />
          <button type="button" className="btn small" onClick={() => downloadContactsCsv(contacts.filter((contact) => selectedIds.has(contact.id)))}>Export</button>
          <button type="button" className="btn small danger" onClick={() => void removeSelected()}>Remove</button>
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
              <SortHeader label="Person" sortKey="name" current={sortKey} onSort={setSortKey} />
              <th>Status</th>
              <SortHeader label="Last message" sortKey="last" current={sortKey} onSort={setSortKey} />
              <SortHeader label="Next step" sortKey="next" current={sortKey} onSort={setSortKey} />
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
        {!contacts.length && <div className="empty">Nobody yet. Open a provider’s LinkedIn profile and press <b>Write invite</b>, or <b>Restore</b> a backup.</div>}
        {contacts.length > 0 && !shown.length && (
          <div className="empty">
            {view === 'todo' && !hasFilters ? 'Nothing to do right now. Everyone is waiting for an answer.' : 'Nobody matches.'}{' '}
            {hasFilters && <button type="button" className="link-btn" onClick={clearFilters}>Clear filters</button>}
          </div>
        )}
      </div>

      {shown.length > PAGE_SIZE && (
        <footer className="pager">
          <span className="sub">{currentPage * PAGE_SIZE + 1}–{Math.min(shown.length, (currentPage + 1) * PAGE_SIZE)} of {shown.length}</span>
          <button type="button" className="btn small" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <button type="button" className="btn small" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</button>
        </footer>
      )}
    </div>
  );
}
