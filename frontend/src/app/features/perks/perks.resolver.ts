import { loadPageAssets } from '@shared/page-assets.helper';
import { PERKS } from './perks';

const SCENE = [
  'art/campus-at-night.svg',
  'art/ibis.svg',
  'art/night-stars.svg',
  'art/student-card.svg',
  'art/wheelie-bin.svg',
];

export const perksResolver = () =>
  loadPageAssets([...SCENE, ...PERKS.map(({ id }) => `art/perks/${id}.svg`)]);
