/**
 * The categories of the Services page on englishjobsgermany.com/services, copied from
 * EnglishJobsGermany/packages/backend/src/core/serviceCatalog.js (DEFAULT_SERVICE_CATEGORIES).
 * The AI places each business in one of them, or says it is not a fit.
 */
export const SERVICE_CATEGORIES = [
  { label: 'Immigration lawyers', help: 'visas, EU Blue Card, residence permits, family reunion' },
  { label: 'Relocation help', help: 'registering an address, appointments, bank account, the first weeks' },
  { label: 'Tax advisers', help: 'first German tax return, tax classes, freelancing, side income' },
  { label: 'Housing', help: 'furnished apartments and rooms, finding a long-term flat' },
  { label: 'Health insurance', help: 'public or private health insurance from day one of the job' },
  { label: 'German courses', help: 'German for daily life and work, online or in a city' },
  { label: 'Certified translation', help: 'certified translations of degrees and documents' },
  { label: 'English and language lessons', help: 'business English, IELTS, TOEFL, Cambridge prep' },
  { label: 'Banking and pensions', help: 'German bank account, sending money home, pensions' },
  { label: 'Phone, internet and utilities', help: 'SIM cards, home internet, electricity in English' },
  { label: 'Driving licence and cars', help: 'swapping a foreign licence, lessons in English, cars' },
  { label: 'Childcare and schools', help: 'Kita places, international and bilingual schools' },
  { label: 'Freelancing and business setup', help: 'registering as a freelancer or company, tax number' },
  { label: 'Therapy and wellbeing in English', help: 'English-speaking therapists and counsellors' },
  { label: 'Other insurance', help: 'liability (Haftpflicht), household, legal, car insurance' },
  { label: 'Moving with pets', help: 'pet transport, papers, English-speaking vets' },
  { label: 'CV and career coaching', help: 'German-style CV, interview practice, job-search coaching' },
] as const;

export const NOT_A_FIT = 'Not a fit';

export const CATEGORY_LABELS: string[] = [...SERVICE_CATEGORIES.map((category) => category.label), NOT_A_FIT];
