import { Pipe, PipeTransform } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { highlightUnitCodes } from './highlight-unit-codes.helper';

/**
 * * Highlight Unit Pipe
 *
 * A pipe that highlights unit codes in a string and converts them into links.
 * The links direct to the unit's page (open in new tab).
 *
 * @param value The string to be transformed.
 * @param truncateTo Optional parameter to truncate the string to a certain length.
 * @returns The transformed string with unit codes highlighted and converted to links.
 */
@Pipe({
  name: 'HighlightUnitPipe',
  standalone: true,
})
export class HighlightUnitPipe implements PipeTransform {
  constructor(private sanitizer: DomSanitizer) {}

  transform(value: string, truncateTo?: number): SafeHtml {
    let text = value;

    // Truncate the text
    if (truncateTo && value.length > truncateTo) {
      text = value.slice(0, truncateTo) + '...';
    }

    return this.sanitizer.bypassSecurityTrustHtml(highlightUnitCodes(text));
  }
}
