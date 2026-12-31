import { Flyer, Place, Role, Section, Skill } from '../jobs.types';

const SEEN_OPEN_LASTS = 60 * 24 * 60 * 60 * 1000;
const NO_DATE = '9999';

const NOW = {
  when: 'now',
  title: 'Open now',
  note: "Faded tabs aren't taking people right now.",
};
const O_WEEK = {
  when: 'O-Week',
  title: 'Opens around O-Week',
  note: 'Late February, going by past years.',
};
const JULY = {
  when: 'July',
  title: 'Opens in July',
  note: 'Before Semester 2, going by past years.',
};
const NO_SET_TIME = {
  when: 'no set time',
  title: 'No set time',
  note: 'These take people now and then, so check their page.',
};

export function hasSkill(place: Place, skill: Skill | null): boolean {
  return !skill || place.roles.some((role) => role.skill === skill);
}

function isOpen(role: Role, place: Place, today: string): boolean {
  if (place.opens === 'any time') return true;
  if (role.closes) return role.closes >= today;
  if (!role.seenOpen) return false;
  return Date.parse(today) - Date.parse(role.seenOpen) <= SEEN_OPEN_LASTS;
}

function pin(place: Place, skill: Skill | null, today: string): Flyer {
  const openRoles = place.roles.filter((role) => isOpen(role, place, today));
  const wanted = openRoles.filter((role) => !skill || role.skill === skill);
  return {
    place,
    openRoles,
    taking: wanted.length > 0,
    closes: wanted.flatMap((role) => role.closes ?? []).sort()[0],
  };
}

export function noticeboard(
  places: Place[],
  skill: Skill | null,
  today: string
): Section[] {
  const flyers = places
    .filter((place) => hasSkill(place, skill))
    .map((place) => pin(place, skill, today))
    .sort((a, b) => (a.closes ?? NO_DATE).localeCompare(b.closes ?? NO_DATE));
  const someFaded = flyers.some(
    ({ taking, openRoles, place }) =>
      taking && openRoles.length < place.roles.length
  );
  const month = Number(today.slice(5, 7));
  const seasons = month > 3 && month < 9 ? [JULY, O_WEEK] : [O_WEEK, JULY];

  return [someFaded ? NOW : { ...NOW, note: '' }, ...seasons, NO_SET_TIME]
    .map(({ when, title, note }) => ({
      title,
      note,
      flyers: flyers.filter(
        ({ taking, place }) => (taking ? 'now' : place.opens) === when
      ),
    }))
    .filter(({ flyers }) => flyers.length);
}
