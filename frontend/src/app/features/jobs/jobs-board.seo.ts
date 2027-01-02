import { BASE_URL } from '@shared/constants';
import { KindPage } from './jobs.types';

const EVERY_KIND = {
  title: 'Monash Student Jobs, Volunteering and Teams',
  description:
    'Paid jobs, volunteering and student teams at Monash University: what each one does, which roles it has and when it takes people.',
};

export const KIND_PAGES: KindPage[] = [
  {
    kind: 'paid',
    phrase: 'Get paid',
    title: 'Monash Student Jobs: Casual and Part-Time Work',
    description:
      'Where Monash University students can find paid work: who hires, which casual and part-time roles they have and when to apply.',
  },
  {
    kind: 'volunteering',
    phrase: 'volunteer',
    title: 'Monash Volunteering Opportunities for Students',
    description:
      'Where Monash University students can volunteer: what each group does, who can join and when it takes people.',
  },
  {
    kind: 'student-teams',
    phrase: 'join a team',
    title: 'Monash Student Teams and When They Recruit',
    description:
      'Student teams at Monash University that build rockets, rovers, race cars and AI: which roles each one has and when it recruits.',
  },
];

export function getJobsPageMeta(page?: KindPage) {
  const { title: heading, description } = page ?? EVERY_KIND;
  const title = `${heading} | MonSTAR`;
  const path = page ? `/jobs/${page.kind}` : '/jobs';
  const url = BASE_URL + path;
  return {
    heading,
    title,
    tags: {
      description,
      'og:title': title,
      'og:description': description,
      'og:url': url,
      'twitter:title': title,
      'twitter:description': description,
    },
    path,
    url,
  };
}
