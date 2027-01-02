const FONTS = [
  '1em Ryzes',
  '500 1em Poppins',
  '600 1em Poppins',
  '700 1em Poppins',
  '800 1em Poppins',
  '1em primeicons',
];

const LONGEST_WAIT_MS = 3000;

export const loadPageAssets = async (sources: string[]) => {
  const pictures = sources.map((src) => Object.assign(new Image(), { src }));
  await Promise.race([
    Promise.allSettled([
      ...pictures.map((picture) => picture.decode()),
      ...FONTS.map((font) => document.fonts.load(font)),
    ]),
    new Promise((done) => setTimeout(done, LONGEST_WAIT_MS)),
  ]);
  return pictures;
};
