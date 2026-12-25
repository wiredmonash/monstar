// Matches any current Monash unit code, case‑insensitive
const UNIT_CODE_REGEX = /\b[a-zA-Z]{3}\d{4}\b/gi;

/**
 * Escapes review text and turns the unit codes in it into links to their unit
 * pages (open in new tab).
 */
export function highlightUnitCodes(value: string): string {
  // Review text is user input: escape it so the links below are the only HTML
  const text = value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Replace unit codes with links directed to their respective unit pages
  return text.replace(UNIT_CODE_REGEX, (match) => {
    const url = `/unit/${match.toLowerCase()}`;
    return `<a 
        href="${url}" 
        target="_blank"
        style="
          font-weight: 600 !important;
          color:rgb(147, 26, 147) !important; 
          text-decoration: none !important;
          cursor: pointer !important;
        "
      >${match.toUpperCase()}</a>`;
  });
}
