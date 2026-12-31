const UNIT_CODE_REGEX = /\b[a-zA-Z]{3}\d{4}\b/gi;

export function highlightUnitCodes(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return escaped.replace(UNIT_CODE_REGEX, (match) => {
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
