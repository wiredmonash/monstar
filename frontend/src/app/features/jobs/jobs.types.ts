export type PlaceKind = 'paid' | 'volunteering' | 'student-teams';

export type Skill =
  | 'Coding'
  | 'Building'
  | 'Electronics'
  | 'Science'
  | 'Design'
  | 'Money'
  | 'People'
  | 'Teaching';

export interface Role {
  name: string;
  skill: Skill;
  closes?: string;
  seenOpen?: string;
}

export interface Place {
  name: string;
  kind: PlaceKind;
  about: string;
  link: string;
  logo?: string;
  initials?: string;
  campus: string;
  hours?: string;
  onlyFor?: string;
  opens: 'any time' | 'O-Week' | 'July' | 'no set time';
  roles: Role[];
}

export interface Flyer {
  place: Place;
  openRoles: Role[];
  taking: boolean;
  closes?: string;
}

export interface Section {
  title: string;
  note: string;
  flyers: Flyer[];
}

export interface KindPage {
  kind: PlaceKind;
  phrase: string;
  title: string;
  description: string;
}
