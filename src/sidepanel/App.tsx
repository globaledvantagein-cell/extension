import React, { useEffect, useState } from 'react';
import { loadSettings } from '../storage/settings.repository';
import { isFollowUpDue, useContacts } from './hooks/useContacts';
import FindPeople from './views/FindPeople';
import PeopleView from './views/PeopleView';
import SettingsView from './views/SettingsView';

type PanelTab = 'find' | 'people' | 'settings';

/**
 * The side panel: find providers, see everyone you wrote to, settings. Writing happens on the
 * profile itself (the Write invite button), so there is one place to write, not two.
 */
export default function App() {
  const contacts = useContacts();
  const [activeTab, setActiveTab] = useState<PanelTab>('find');
  const [hasKeys, setHasKeys] = useState(true);
  useEffect(() => {
    void loadSettings().then((settings) => {
      setHasKeys(settings.geminiKeys.length > 0);
      if (!settings.geminiKeys.length) setActiveTab('settings');
    });
  }, [activeTab]);
  const followUpCount = contacts.filter(isFollowUpDue).length;
  const tabs: [PanelTab, string, number?][] = [
    ['find', 'Find'],
    ['people', 'People', followUpCount || undefined],
    ['settings', 'Settings'],
  ];
  return (
    <div className="panel">
      <header className="brand">
        <img src="/logo.jpeg" alt="English Jobs Germany" className="brand-logo" />
        <div>
          <div className="brand-name">EJG Outreach</div>
          <div className="brand-sub">Personal LinkedIn invites to a short meeting</div>
        </div>
      </header>
      {!hasKeys && activeTab !== 'settings' && <div className="notice">Add a Gemini key in Settings first.</div>}
      <nav className="tabs" role="tablist">
        {tabs.map(([tab, label, count]) => (
          <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} onClick={() => setActiveTab(tab)}>
            {label}
            {count ? <span className="badge" title="Follow-ups due">{count}</span> : null}
          </button>
        ))}
      </nav>
      <main>
        {activeTab === 'find' && <FindPeople />}
        {activeTab === 'people' && <PeopleView contacts={contacts} />}
        {activeTab === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}
