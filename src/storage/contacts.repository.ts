import type { Contact, ContactChanges, OutreachChannel } from '../shared/outreach.types';
import { loadValue, saveValue, STORAGE_KEYS } from './storageKeys';

type ContactsById = Record<string, Contact>;

export async function loadContacts(): Promise<Contact[]> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  return Object.values(contactsById).sort((first, second) => second.draftedAt - first.draftedAt);
}

export async function findContact(contactId: string): Promise<Contact | undefined> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  return contactsById[contactId];
}

/** Creates the contact on the first draft; later drafts only refresh what the AI read. */
export async function saveDraftedContact(draft: Omit<Contact, 'status' | 'draftedAt' | 'followUpCount'>): Promise<Contact> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  const existing = contactsById[draft.id];
  const contact: Contact = existing
    ? { ...existing, ...pickDefined(draft) }
    : { ...draft, status: 'drafted', draftedAt: Date.now(), followUpCount: 0 };
  contactsById[draft.id] = contact;
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
  return contact;
}

/**
 * You pressed Send. A connection note makes them "Invite sent" (waiting to accept). A chat or
 * InMail is the first message (kept for later follow-ups), or a follow-up when one went before.
 */
export async function markContactSent(contactId: string, sentText: string, channel: OutreachChannel = 'chat', now = Date.now()): Promise<Contact | undefined> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  const contact = contactsById[contactId];
  if (!contact) return undefined;
  if (channel === 'invitation') {
    contactsById[contactId] = {
      ...contact,
      status: contact.status === 'drafted' ? 'invited' : contact.status,
      // Counts against the weekly pace, like any send.
      sentAt: now,
      invitedAt: now,
      inviteNote: sentText,
    };
  } else {
    // A follow-up when a chat went before, or when you wrote to them before the extension (earlier
    // chat kept). The first chat after an accepted invite is the first message, not a follow-up.
    const isFollowUp = contact.status !== 'invited' && Boolean(contact.sentAt || contact.firstMessage);
    contactsById[contactId] = {
      ...contact,
      status: contact.status === 'drafted' || contact.status === 'invited' ? 'sent' : contact.status,
      sentAt: now,
      firstMessage: contact.firstMessage ?? sentText,
      followUpCount: contact.followUpCount + (isFollowUp ? 1 : 0),
    };
  }
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
  return contactsById[contactId];
}

export async function updateContact(
  contactId: string,
  changes: ContactChanges,
): Promise<Contact | undefined> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  const contact = contactsById[contactId];
  if (!contact) return undefined;
  contactsById[contactId] = { ...contact, ...pickDefined(changes) };
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
  return contactsById[contactId];
}

export async function deleteContact(contactId: string): Promise<void> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  delete contactsById[contactId];
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
}

function pickDefined<TObject extends object>(source: TObject): Partial<TObject> {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value !== '')) as Partial<TObject>;
}

/** One write for many people, so a bulk change never loses an edit to a race. */
export async function updateContacts(contactIds: string[], changes: ContactChanges | ((contact: Contact) => ContactChanges)): Promise<void> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  for (const contactId of contactIds) {
    const contact = contactsById[contactId];
    if (contact) contactsById[contactId] = { ...contact, ...pickDefined(typeof changes === 'function' ? changes(contact) : changes) };
  }
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
}

export async function deleteContacts(contactIds: string[]): Promise<void> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  for (const contactId of contactIds) delete contactsById[contactId];
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
}
