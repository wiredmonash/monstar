import { BASE_URL } from '@shared/constants';

const TITLE = 'Find Monash Electives Without Exams or Tests | MonSTAR';

const DESCRIPTION =
  'Looking for an easy elective or a WAM booster? Leave out exams, tests or hurdles at any Monash campus, see what each task counts for and read reviews.';

const PAGE = `${BASE_URL}/electives`;

export const META_ELECTIVES = {
  title: TITLE,
  tags: {
    description: DESCRIPTION,
    'og:title': TITLE,
    'og:description': DESCRIPTION,
    'og:url': PAGE,
    'twitter:title': TITLE,
    'twitter:description': DESCRIPTION,
  },
  url: PAGE,
};
