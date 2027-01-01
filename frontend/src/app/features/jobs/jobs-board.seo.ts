import { KindPage } from './jobs.types';

export const META_JOBS_TITLE =
  'Monash Student Jobs, Volunteering and Teams | MonSTAR';

export const META_JOBS_DESCRIPTION =
  'Paid jobs, volunteering and student teams at Monash University: what each one does, which roles it has and when it takes people.';

export const KIND_PAGES: KindPage[] = [
  {
    kind: 'paid',
    phrase: 'Get paid',
    title: 'Monash Student Jobs: Casual and Part-Time Work | MonSTAR',
    description:
      'Where Monash University students can find paid work: who hires, which casual and part-time roles they have and when to apply.',
  },
  {
    kind: 'volunteering',
    phrase: 'volunteer',
    title: 'Monash Volunteering Opportunities for Students | MonSTAR',
    description:
      'Where Monash University students can volunteer: what each group does, who can join and when it takes people.',
  },
  {
    kind: 'student-teams',
    phrase: 'join a team',
    title: 'Monash Student Teams and When They Recruit | MonSTAR',
    description:
      'Student teams at Monash University that build rockets, rovers, race cars and AI: which roles each one has and when it recruits.',
  },
];
