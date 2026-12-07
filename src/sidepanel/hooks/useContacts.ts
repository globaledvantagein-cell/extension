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

export { daysSince, FOLLOW_UP_AFTER_DAYS, isFollowUpDue } from '../../shared/contactTiming';
