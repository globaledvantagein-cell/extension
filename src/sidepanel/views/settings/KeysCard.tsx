import React, { useState } from 'react';
import { sendRuntimeMessage, type MessageMap } from '../../../messaging/messages';

type TestResult = MessageMap['TEST_KEYS']['response']['results'][number];
const MARKS = { ok: '✓', error: '✕', info: '•' } as const;

interface KeysCardProps {
  keys: string[];
  onChange: (keys: string[]) => Promise<void>;
}

/** Your Gemini keys as a list (never shown in full), add one, remove one, test them all. */
export default function KeysCard({ keys, onChange }: KeysCardProps) {
  const [newKey, setNewKey] = useState('');
  const [results, setResults] = useState<TestResult[]>([]);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState('');

  const addKey = async () => {
    const key = newKey.trim();
    if (!key) return;
    if (!/^AIza[\w-]{20,}$/.test(key)) return setError('That does not look like a Gemini key (they start with "AIza").');
    setError('');
    setNewKey('');
    await onChange([...keys.filter((existing) => existing !== key), key]);
  };
  const testAll = async () => {
    setIsTesting(true);
    setError('');
    try {
      setResults((await sendRuntimeMessage('TEST_KEYS', {})).results);
    } catch (testError) {
      setError((testError as Error).message);
    } finally {
      setIsTesting(false);
    }
  };
  const resultFor = (key: string) => results.find((result) => result.keyEnding === key.slice(-6));
  const statusOf = (result?: TestResult) => {
    if (!result) return { className: '', label: 'Not tested' };
    const failed = result.checks.filter((check) => check.status === 'error').length;
    return failed === 0 ? { className: 'ok', label: 'Works' } : failed === result.checks.filter((check) => check.status !== 'info').length ? { className: 'error', label: 'Not working' } : { className: 'warn', label: 'Partly works' };
  };

  return (
    <section className="card">
      <div className="card-head">
        <span className="card-title">Gemini keys</span>
        <button type="button" className="btn small" disabled={isTesting || !keys.length} onClick={() => void testAll()}>
          {isTesting ? 'Testing…' : 'Test keys'}
        </button>
      </div>
      <p className="card-help">
        Free keys from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a>. A key from another Google account adds another full set of free requests. Kept on this computer only.
      </p>
      {keys.length > 0 && (
        <ul className="list">
          {keys.map((key) => {
            const result = resultFor(key);
            const status = statusOf(result);
            return (
              <li key={key} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div className="row">
                  <span className="mono grow">{`${key.slice(0, 4)}…${key.slice(-6)}`}</span>
                  <span className={`chip-status ${status.className}`}>{status.label}</span>
                  <button type="button" className="icon-btn" aria-label="Remove key" title="Remove key" onClick={() => void onChange(keys.filter((existing) => existing !== key))}>
                    ×
                  </button>
                </div>
                {result && (
                  <ul className="checks">
                    {result.checks.map((check) => (
                      <li key={check.label}>
                        <span className={`mark ${check.status}`}>{MARKS[check.status]}</span>
                        <span>
                          {check.label}
                          {check.detail && <span className="detail">{check.detail}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="row">
        <input value={newKey} onChange={(event) => setNewKey(event.target.value)} placeholder="Paste a key: AIza…" spellCheck={false} onKeyDown={(event) => event.key === 'Enter' && void addKey()} />
        <button type="button" className="btn primary" onClick={() => void addKey()}>Add</button>
      </div>
      {error && <p className="notice error">{error}</p>}
    </section>
  );
}
