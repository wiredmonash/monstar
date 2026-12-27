import {
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { GetUnitService } from '@features/units/get-unit.service';
import { catchError, map, of, startWith, switchMap, timer } from 'rxjs';
import { knownNumber, RecordUnit } from '../engine/grade-record';

export type FoundUnit = Pick<
  RecordUnit,
  'code' | 'name' | 'level' | 'creditPoints'
>;

interface Search {
  status: 'idle' | 'loading' | 'done' | 'failed';
  units: FoundUnit[];
}

const UNIT_CODE = /^[A-Z]{3}[0-9]{4}$/;
/** "fit 2014" and "FIT-2014" as the code they mean, or null. */
const asCode = (text: string) => {
  const code = text.replace(/[\s-]+/g, '').toUpperCase();
  // From the first digit on: before it, a word can still become a name
  return /^[A-Z]{3}[0-9]{1,4}$/.test(code) ? code : null;
};
/** The first digit of a Monash unit code is its level. */
const levelOf = (code: string) => knownNumber(Number(code[3]), 0, 9);
const IDLE: Search = { status: 'idle', units: [] };

@Component({
  selector: 'app-unit-search',
  standalone: true,
  templateUrl: './unit-search.component.html',
  styleUrl: './unit-search.component.scss',
})
export class UnitSearchComponent {
  readonly picked = output<FoundUnit>();

  private readonly unitService = inject(GetUnitService);
  private readonly input =
    viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly focused = signal(false);

  protected readonly search = toSignal(
    toObservable(this.query).pipe(
      switchMap((query) => (query.length < 2 ? of(IDLE) : this.find(query)))
    ),
    { initialValue: IDLE }
  );

  /** What the list offers: units found, or the typed code when it is not one. */
  protected readonly options = computed<FoundUnit[]>(() => {
    const { status, units } = this.search();
    const code = this.query();
    if (status === 'idle' || status === 'loading' || !UNIT_CODE.test(code)) {
      return units;
    }
    if (units.some((unit) => unit.code === code)) return units;
    return [
      { code, name: '', level: levelOf(code), creditPoints: null },
      ...units,
    ];
  });

  protected readonly expanded = computed(
    () => this.focused() && this.query().length >= 2
  );

  protected type(event: Event) {
    const text = (event.target as HTMLInputElement).value.trim();
    this.query.set(asCode(text) ?? text);
    this.active.set(0);
  }

  protected onKey(event: KeyboardEvent) {
    const count = this.options().length;
    if (event.key === 'Escape') this.reset();
    if (count === 0) return;
    if (event.key === 'ArrowDown') this.active.update((i) => (i + 1) % count);
    else if (event.key === 'ArrowUp')
      this.active.update((i) => (i - 1 + count) % count);
    else if (event.key === 'Enter') this.pick(this.options()[this.active()]);
    else return;
    event.preventDefault();
  }

  protected pick(unit: FoundUnit) {
    this.picked.emit(unit);
    this.reset();
  }

  private reset() {
    this.query.set('');
    this.input().nativeElement.value = '';
  }

  private find(query: string) {
    return timer(200).pipe(
      switchMap(() =>
        this.unitService.getUnitsFiltered({
          offset: 0,
          limit: 8,
          search: query,
          sort: 'Alphabetic',
          showReviewed: false,
          showUnreviewed: false,
          hideNoOfferings: false,
          selectedFaculties: [],
          selectedSemesters: [],
          selectedCampuses: [],
        })
      ),
      map(
        ({ units }): Search => ({
          status: 'done',
          units: units.map(({ unitCode, name, creditPoints }) => ({
            code: unitCode.toUpperCase(),
            name: name ?? '',
            level: levelOf(unitCode),
            creditPoints: knownNumber(creditPoints, 0, 96),
          })),
        })
      ),
      // The API answers 404 when no unit matches
      catchError((error: HttpErrorResponse) =>
        of<Search>({
          status: error.status === 404 ? 'done' : 'failed',
          units: [],
        })
      ),
      startWith<Search>({ status: 'loading', units: [] })
    );
  }
}
