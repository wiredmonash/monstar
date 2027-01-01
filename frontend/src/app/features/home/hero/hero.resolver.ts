const PICTURES = [
  'hero/trail.svg',
  'hero/star-trail.svg',
  'hero/star.svg',
  'emotes/emote-angry-256.webp',
  'emotes/emote-cool-448.webp',
  'emotes/emote-fine-448.webp',
  'emotes/emote-default-640.webp',
  'emotes/emote-nerd-256.webp',
];

const FONTS = [
  '1em Ryzes',
  '500 1em Poppins',
  '600 1em Poppins',
  '700 1em Poppins',
  '800 1em Poppins',
  '1em primeicons',
];

const LONGEST_WAIT_MS = 3000;

export const heroResolver = async () => {
  const pictures = PICTURES.map((src) => Object.assign(new Image(), { src }));
  await Promise.race([
    Promise.allSettled([
      ...pictures.map((picture) => picture.decode()),
      ...FONTS.map((font) => document.fonts.load(font)),
    ]),
    new Promise((done) => setTimeout(done, LONGEST_WAIT_MS)),
  ]);
  return pictures;
};
