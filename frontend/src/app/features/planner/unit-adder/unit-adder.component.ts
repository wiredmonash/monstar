import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AutoComplete,
  AutoCompleteCompleteEvent,
  AutoCompleteModule,
  AutoCompleteSelectEvent,
} from 'primeng/autocomplete';
import { Catalogue, Unit } from '../engine/catalogue.types';
import { searchUnits, unitsIn } from '../engine/suggest';

const MAX_SUGGESTIONS = 30;

/** Finds units by code or name, or takes a pasted list. Stays open for more. */
@Component({
  selector: 'app-unit-adder',
  standalone: true,
  imports: [AutoCompleteModule, FormsModule],
  templateUrl: './unit-adder.component.html',
  styleUrl: './unit-adder.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitAdderComponent implements AfterViewInit {
  catalogue = input.required<Catalogue>();
  /** For screen readers, says where the units go */
  label = input.required<string>();
  pick = output<string[]>();
  close = output<void>();

  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private box = viewChild(AutoComplete);

  query = '';
  suggestions = signal<Unit[]>([]);

  ngAfterViewInit() {
    this.host.nativeElement.querySelector('input')?.focus();
  }

  suggest({ query }: AutoCompleteCompleteEvent) {
    this.suggestions.set(searchUnits(query, this.catalogue(), MAX_SUGGESTIONS));
  }

  choose({ value }: AutoCompleteSelectEvent) {
    this.pick.emit([value.code]);
    // The box shows the picked unit unless it is cleared after this event
    setTimeout(() => this.box()?.clear());
  }

  /** A list of units, as copied from a course map or an email */
  paste(event: ClipboardEvent) {
    const codes = unitsIn(
      event.clipboardData?.getData('text') ?? '',
      this.catalogue()
    );
    if (!codes.length) return;
    event.preventDefault();
    this.pick.emit(codes);
  }

  /** Escape closes the suggestions first, then the box */
  escape() {
    if (!this.box()?.overlayVisible) this.close.emit();
  }
}
