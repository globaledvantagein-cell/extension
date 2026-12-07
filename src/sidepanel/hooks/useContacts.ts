import { useEffect, useState } from 'react';
import type { Contact } from '../../shared/outreach.types';
import { loadContacts } from '../../storage/contacts.repository';
import { STORAGE_KEYS } from '../../storage/storageKeys';

/** Everyone you wrote to, newest first, updated live (a Send on LinkedIn shows up at once). */
export function useContacts(): Contact[] {
  const [contacts, setContacts] = useState<Contact[]>([]);
  useEffect(() => {
    const refresh = () => void loadContacts().then(setContacts);
    refresh();
    const handleChange = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName === 'local' && changes[STORAGE_KEYS.CONTACTS]) refresh();
    };
    chrome.storage.onChanged.addListener(handleChange);
    return () => chrome.storage.onChanged.removeListener(handleChange);
  }, []);
  return contacts;
}

const DAY_MS = 86_400_000;
export const FOLLOW_UP_AFTER_DAYS = 5;
const MAX_FOLLOW_UPS = 2;

export const daysSince = (timestamp: number) => Math.max(0, Math.floor((Date.now() - timestamp) / DAY_MS));

/** Sent, no answer for 5 days or more, and fewer than two follow-ups so far. */
export function isFollowUpDue(contact: Contact): boolean {
  return (
    contact.status === 'sent' &&
    Boolean(contact.sentAt) &&
    daysSince(contact.sentAt!) >= FOLLOW_UP_AFTER_DAYS &&
    contact.followUpCount < MAX_FOLLOW_UPS
  );
}
