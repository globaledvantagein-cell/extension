import React, { useEffect, useState } from 'react';
import { sendRuntimeMessage, type MessageMap } from '../../../messaging/messages';

type AiStatus = MessageMap['GET_AI_STATUS']['response'];
const PURPOSE_LABELS: Record<string, string> = { clean: 'Cleaning', search: 'Web search', writing: 'Writing', repair: 'Fixing', test: 'Test' };
const REFRESH_MS = 15_000;

/**
 * Today's free requests per model (as a bar, against Google's free limit) and the last AI calls
 * with Google's exact answer, folded away. Evidence when something fails, never a guess.
 */
export default function UsageCard() {
  const [status, setStatus] = useState<AiStatus>();
  useEffect(() => {
    const load = () => void sendRuntimeMessage('GET_AI_STATUS', {}).then(setStatus).catch(() => undefined);
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);
  const usage = status?.usage ?? [];
  const attempts = status?.attempts ?? [];
  return (
    <section className="card">
      <div className="card-head">
        <span className="card-title">Free usage today</span>
        <span className="card-help">resets 9:00 in Germany</span>
      </div>
      {usage.length === 0 ? (
        <p className="card-help">Nothing used yet today.</p>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {usage.map((row) => {
            const share = Math.min(100, Math.round((row.used / Math.max(1, row.limit)) * 100));
            return (
              <div key={row.model} className="meter-row">
                <span className="mono">{row.model}</span>
                <span>{row.isExhausted ? 'used up' : `${row.used} / ${row.limit}`}</span>
                <div className={row.isExhausted || share >= 90 ? 'meter full' : 'meter'}>
                  <span style={{ width: `${row.isExhausted ? 100 : share}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="card-help">
        Writing uses the Flash models (about 20 a day each, rotated). Cleaning and fixes use Flash-Lite (500 a day). Web search is free only on Gemini 2.5.
      </p>
      <details className="fold">
        <summary>Recent AI calls ({attempts.length})</summary>
        <ul className="checks">
          {attempts.slice(0, 20).map((attempt, index) => (
            <li key={`${attempt.at}-${index}`}>
              <span className={`mark ${attempt.outcome === 'ok' ? 'ok' : attempt.outcome === 'failed' ? 'error' : 'info'}`}>
                {attempt.outcome === 'ok' ? '✓' : attempt.outcome === 'failed' ? '✕' : '–'}
              </span>
              <span>
                {new Date(attempt.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {PURPOSE_LABELS[attempt.purpose] ?? attempt.purpose}
                {attempt.model ? ` · ${attempt.model}` : ''}
                <span className="detail">{attempt.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
