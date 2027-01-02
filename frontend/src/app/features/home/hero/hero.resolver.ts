import { loadPageAssets } from '@shared/page-assets.helper';

const PICTURES = [
  'hero/campus.svg',
  'hero/trail.svg',
  'hero/star-trail.svg',
  'hero/star.svg',
  'emotes/emote-angry-256.webp',
  'emotes/emote-cool-448.webp',
  'emotes/emote-fine-448.webp',
  'emotes/emote-default-640.webp',
  'emotes/emote-nerd-256.webp',
];

export const heroResolver = () => loadPageAssets(PICTURES);
