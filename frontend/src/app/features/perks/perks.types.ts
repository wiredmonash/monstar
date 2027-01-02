export type PerkKind = 'Free' | 'Cheaper' | 'Cash';

export interface Perk {
  id: string;
  name: string;
  label: string;
  kind: PerkKind;
  price?: '½ price';
  about: string;
  who?: string;
  where?: string;
  link: string;
}
