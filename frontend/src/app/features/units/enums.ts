export type Grade = 'HD' | 'D' | 'C' | 'P' | 'N';

// Every teaching period in the handbook data, each listed once. Periods that
// more than 100 units use come first, the rest follow the headings in
// unit-card/teaching-periods.ts. A backend test fails when the data has one
// that is not listed, because the filter would hide its units.
export const SEMESTER_GROUPS = [
  {
    label: 'Common',
    items: [
      'First semester',
      'Second semester',
      'Summer semester A',
      'Summer semester B',
      'Winter semester',
      'Full year',
      'First semester (Northern)',
    ],
  },
  {
    label: 'Research',
    items: [
      'Research quarter 1',
      'Research quarter 2',
      'Research quarter 3',
      'Research quarter 4',
    ],
  },
  {
    label: 'Regular semesters',
    items: [
      'First semester (extended)',
      'Second semester (extended)',
      'First semester - alternate',
      'Second semester - alternate',
      'Second semester (Northern)',
      'First semester (Northern) - alternate',
    ],
  },
  {
    label: 'Summer/Winter',
    items: [
      'Summer semester A - alternate',
      'Summer semester B - alternate',
      'Winter semester - alternate',
    ],
  },
  {
    label: 'Terms/Trimesters',
    items: [
      'Term 1',
      'Term 2',
      'Term 3',
      'Term 4',
      'Trimester 1',
      'Trimester 2',
      'Trimester 3',
    ],
  },
  {
    label: 'Teaching periods',
    items: [
      'Teaching period 1',
      'Teaching period 2',
      'Teaching period 3',
      'Teaching period 4',
      'Teaching period 5',
      'Teaching period 6',
    ],
  },
  {
    label: 'Monash Indonesia',
    items: [
      'Monash Indonesia term 1',
      'Monash Indonesia term 2',
      'Monash Indonesia term 3',
      'Monash Indonesia term 4',
      'Monash Indonesia semester 1',
      'Monash Indonesia semester 2',
    ],
  },
  { label: 'Full year', items: ['Full year extended'] },
  {
    label: 'Combined periods',
    items: [
      'Summer semester A to First semester',
      'Second semester to Summer semester A',
      'Second semester to First semester',
    ],
  },
  {
    label: 'Special cases',
    items: ['October intake teaching period, Malaysia campus'],
  },
] as const;
export type Semester = (typeof SEMESTER_GROUPS)[number]['items'][number];

// Every campus in the handbook data, under the handbook's own names. The ones
// after Moe were added later, in alphabetical order. The same test covers them.
export const CAMPUSES = [
  'Clayton',
  'Caulfield',
  'Malaysia',
  'Overseas',
  'Peninsula',
  'City (Melbourne)',
  'Alfred Hospital',
  'Monash Online',
  'Monash Medical Centre',
  'Monash Law Chambers',
  'Notting Hill',
  'Parkville',
  'Hudson Institute of Medical Research',
  'Gippsland',
  'Indonesia',
  'Box Hill',
  'Warragul',
  'Prato',
  'Suzhou (SEU)',
  'Southbank',
  'Moe',
  'Australia (Other)',
  'Bairnsdale',
  'Baker Institute',
  'Bendigo',
  'Burnet Institute',
  'Hong Kong',
  "King's College London",
  'Macau',
  'Malaysia (Off-shore)',
  'Malaysia (Other)',
  'Mildura',
  'Monash Medical School - Alfred Hospital',
  'Monash Suzhou Research Institute',
  "Murdoch Children's Research Institute",
  'Perth',
  'Peter MacCallum Cancer Centre',
  'Singapore',
  'Suzhou',
  'University of the Philippines',
  'Walter and Eliza Hall Institute',
  'Wonthaggi',
] as const;

export const FACULTIES = [
  {
    value: 'Art, Design and Architecture',
    label: 'Art, Design & Architecture',
    code: 'MADA',
    tone: '#ffd3c2',
    shade: '#ff9f7d',
  },
  {
    value: 'Arts',
    label: 'Arts',
    code: 'Arts',
    tone: '#ffd6e7',
    shade: '#ff9cc8',
  },
  {
    value: 'Business and Economics',
    label: 'Business & Economics',
    code: 'BusEco',
    tone: '#fff0a3',
    shade: '#f2c530',
  },
  {
    value: 'Education',
    label: 'Education',
    code: 'Edu',
    tone: '#c8eed9',
    shade: '#6fd09b',
  },
  {
    value: 'Engineering',
    label: 'Engineering',
    code: 'Eng',
    tone: '#ffc9a8',
    shade: '#ff9a5c',
  },
  {
    value: 'Information Technology',
    label: 'Information Technology',
    code: 'FIT',
    tone: '#dad4ff',
    shade: '#a894ff',
  },
  {
    value: 'Law',
    label: 'Law',
    code: 'Law',
    tone: '#f0dcc0',
    shade: '#d9b98a',
  },
  {
    value: 'Medicine, Nursing and Health Sciences',
    label: 'Medicine, Nursing & Health',
    code: 'MNHS',
    tone: '#ffc4cc',
    shade: '#ff8fa0',
  },
  {
    value: 'Pharmacy and Pharmaceutical Sciences',
    label: 'Pharmacy',
    code: 'Pharm',
    tone: '#dfe8b8',
    shade: '#b3c765',
  },
  {
    value: 'Science',
    label: 'Science',
    code: 'Sci',
    tone: '#c9e4ff',
    shade: '#7fbcff',
  },
];

export type IUnitCardEnum = 'most-reviews' | 'controversial' | 'wam-booster';
