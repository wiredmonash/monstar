import { BASE_URL } from '@shared/constants';

const HEADING = 'Monash Student Discounts and Free Stuff';

const TITLE = `${HEADING} | MonSTAR`;

const DESCRIPTION =
  'What Monash University students get for free or for less: software, food, films, public transport and money back. See who gets it and where to sign up.';

const PAGE = `${BASE_URL}/perks`;

export const META_PERKS = {
  heading: HEADING,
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
