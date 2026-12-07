import React, { useState } from 'react';
import { SERVICE_CATEGORIES } from '../../shared/serviceCategories';
import { openInCurrentTab } from '../hooks/useActiveTab';

/**
 * Checked on LinkedIn (REA, 7 Dec 2026): the Services search (/search/results/services/) lists
 * people who offer a service and show "Request services", so they want clients. With the Germany
 * location filter (geoUrn 101282230) and a specific service word it returns the right people
 * (e.g. "immigration lawyer": 552); people search mostly returns recruiters for the same words.
 */
const GERMANY_GEO_URN = '101282230';

/** Words these providers use for their own service, per Services page category. */
const SEARCH_WORDS: Record<string, string> = {
  'Immigration lawyers': 'immigration lawyer',
  'Relocation help': 'relocation services',
  'Tax advisers': 'tax advisor',
  Housing: 'real estate expats',
  'Health insurance': 'health insurance',
  'German courses': 'German language teacher',
  'Certified translation': 'certified translator',
  'English and language lessons': 'business English',
  'Banking and pensions': 'financial advisor expats',
  'Phone, internet and utilities': 'expat services',
  'Driving licence and cars': 'driving instructor',
  'Childcare and schools': 'international school',
  'Freelancing and business setup': 'company formation Germany',
  'Therapy and wellbeing in English': 'English speaking therapist',
  'Other insurance': 'insurance broker',
  'Moving with pets': 'pet relocation',
  'CV and career coaching': 'career coach',
};
const CITIES = ['All of Germany', 'Berlin', 'Munich', 'Hamburg', 'Frankfurt', 'Cologne', 'Stuttgart', 'Düsseldorf', 'Leipzig'];
type SearchKind = 'services' | 'people';

function buildSearchUrl(kind: SearchKind, words: string, city: string): string {
  const keywords = city === 'All of Germany' ? words : `${words} ${city}`;
  return `https://www.linkedin.com/search/results/${kind}/?keywords=${encodeURIComponent(keywords)}&geoUrn=${encodeURIComponent(JSON.stringify([GERMANY_GEO_URN]))}`;
}

/** How to use it, then one-click LinkedIn searches for the providers we want to meet. */
export default function FindPeople() {
  const [city, setCity] = useState('All of Germany');
  const [kind, setKind] = useState<SearchKind>('services');
  const [ownWords, setOwnWords] = useState('');
  const search = (words: string) => void openInCurrentTab(buildSearchUrl(kind, words, city));
  return (
    <div className="stack">
      <section className="card">
        <span className="card-title">How it works</span>
        <ol className="steps-list">
          <li><span>Open a provider’s LinkedIn profile and scroll to the bottom once.</span></li>
          <li><span>Press <b>Write invite</b> at the bottom right of the profile. It reads the profile and the web by itself: nothing to pick.</span></li>
          <li><span>Press <b>Copy</b>, paste it on LinkedIn and press Send yourself.</span></li>
        </ol>
        <p className="card-help">Following up? Click <b>Message</b> on their profile first so your chat is open: it reads the chat and writes a follow-up, or a reply if they answered.</p>
      </section>

      <section className="card">
        <div className="card-head">
          <span className="card-title">Find providers</span>
          <select value={city} onChange={(event) => setCity(event.target.value)} style={{ width: 'auto' }}>
            {CITIES.map((cityName) => <option key={cityName}>{cityName}</option>)}
          </select>
        </div>
        <div className="segments">
          <button type="button" aria-pressed={kind === 'services'} onClick={() => setKind('services')}>Service providers</button>
          <button type="button" aria-pressed={kind === 'people'} onClick={() => setKind('people')}>All people</button>
        </div>
        <div className="chips">
          {SERVICE_CATEGORIES.map((category) => (
            <button key={category.label} type="button" className="chip" title={category.help} onClick={() => search(SEARCH_WORDS[category.label] ?? category.label)}>
              {category.label}
            </button>
          ))}
        </div>
        <div className="row">
          <input value={ownWords} onChange={(event) => setOwnWords(event.target.value)} placeholder="Your own words, e.g. Steuerberater Englisch" onKeyDown={(event) => event.key === 'Enter' && ownWords.trim() && search(ownWords.trim())} />
          <button type="button" className="btn" disabled={!ownWords.trim()} onClick={() => search(ownWords.trim())}>Search</button>
        </div>
        <details className="fold">
          <summary>Tips for good results</summary>
          <ul className="guide-list">
            <li><b>Service providers</b> are people who offer a service on LinkedIn (“Request services”): they want clients and reply most.</li>
            <li>Searches stay in Germany; a city narrows them further.</li>
            <li>Use their own words: “Fachanwalt Migrationsrecht”, “Steuerberater Englisch”, “relocation consultant”.</li>
            <li>Good signs: they mention expats, internationals, English or the Blue Card, post regularly, have reviews.</li>
            <li>Skip recruiters and HR people: they do not serve people moving here.</li>
          </ul>
        </details>
      </section>
    </div>
  );
}
