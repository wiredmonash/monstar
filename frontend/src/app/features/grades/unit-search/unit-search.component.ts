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
import { catchError, map, of, startWith, switchMap, tap, timer } from 'rxjs';
import { knownNumber } from '../engine/grade-record';
import { FoundUnit, Search } from './unit-search.types';

const UNIT_CODE = /^[A-Z]{3}[0-9]{4}$/;
const asCode = (text: string) => {
  const code = text.replace(/[\s-]+/g, '').toUpperCase();
  return /^[A-Z]{3}[0-9]{1,4}$/.test(code) ? code : null;
};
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
  private enteredEarly = false;

  protected readonly search = toSignal(
    toObservable(this.query).pipe(
      switchMap((query) => (query.length < 2 ? of(IDLE) : this.find(query))),
      tap(({ units }) => {
        const typed = units.find(({ code }) => code === this.query());
        if (this.enteredEarly && typed) this.pick(typed);
      })
    ),
    { initialValue: IDLE }
  );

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

  focus() {
    const box = this.input().nativeElement;
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'center' });
  }

  protected type(value: string) {
    const text = value.trim();
    this.query.set(asCode(text) ?? text);
    this.active.set(0);
  }

  protected onKey(event: KeyboardEvent) {
    const count = this.options().length;
    if (event.key === 'Escape') this.reset();
    this.enteredEarly = event.key === 'Enter' && count === 0;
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
    this.enteredEarly = false;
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
      catchError((error: unknown) => {
        const noMatch =
          error instanceof HttpErrorResponse && error.status === 404;
        return of<Search>({ status: noMatch ? 'done' : 'failed', units: [] });
      }),
      startWith<Search>({ status: 'loading', units: [] })
    );
  }
}
