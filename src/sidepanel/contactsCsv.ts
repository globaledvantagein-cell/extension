import { CONTACT_STATUS_LABELS, type Contact } from '../shared/outreach.types';

/** Formula characters at the start of a cell are neutralised so spreadsheets never run them. */
const toCell = (value: unknown) => `"${String(value ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;

export function deriveContactsCsv(contacts: Contact[]): string {
  const header = ['Name', 'Role', 'Business', 'Category', 'Status', 'Sent', 'Follow-ups', 'Note', 'Profile', 'First message'];
  const rows = contacts.map((contact) => [
    contact.personName,
    contact.role,
    contact.company,
    contact.category,
    CONTACT_STATUS_LABELS[contact.status],
    contact.sentAt ? new Date(contact.sentAt).toISOString().slice(0, 10) : '',
    contact.followUpCount,
    contact.note,
    contact.profileUrl,
    contact.firstMessage,
  ]);
  return [header, ...rows].map((values) => values.map(toCell).join(',')).join('\n');
}

export function downloadContactsCsv(contacts: Contact[]): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['﻿', deriveContactsCsv(contacts)], { type: 'text/csv' }));
  link.download = `ejg-outreach-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}
