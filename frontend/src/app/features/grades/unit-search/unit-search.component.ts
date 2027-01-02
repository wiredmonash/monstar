import {
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  takeUntilDestroyed,
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { GetUnitService } from '@features/units/get-unit.service';
import { catchError, map, of, startWith, switchMap, tap, timer } from 'rxjs';
import { foundUnit, levelOf } from '../found-unit.helper';
import { HandbookTasksService } from '../handbook-tasks.service';
import { FoundUnit, Search } from './unit-search.types';

const UNIT_CODE = /^[A-Z]{3}[0-9]{4}$/;
const asCode = (text: string) => {
  const code = text.replace(/[\s-]+/g, '').toUpperCase();
  return /^[A-Z]{3}[0-9]{1,4}$/.test(code) ? code : null;
};
const IDLE: Search = { status: 'idle', units: [] };

@Component({
  selector: 'app-unit-search',
  standalone: true,
  templateUrl: './unit-search.component.html',
  styleUrl: './unit-search.component.scss',
})
export class UnitSearchComponent {
  readonly forRating = input(false, { transform: booleanAttribute });
  readonly picked = output<FoundUnit>();

  private readonly unitService = inject(GetUnitService);
  private readonly handbook = inject(HandbookTasksService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly input =
    viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly focused = signal(false);
  protected readonly adding = signal<FoundUnit | null>(null);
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
    if (this.forRating()) return units;
    if (status === 'idle' || status === 'loading' || !UNIT_CODE.test(code)) {
      return units;
    }
    if (units.some((unit) => unit.code === code)) return units;
    return [
      { code, name: '', level: levelOf(code), creditPoints: null },
      ...units,
    ];
  });

  protected readonly hint = computed(() =>
    this.forRating() ? '' : 'Type a full code to add it.'
  );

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
    this.adding.set(null);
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
    if (this.adding()) return;
    this.adding.set(unit);
    (unit.name && !this.forRating() ? this.handbook.tasksOf(unit.code) : of({}))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((tasks) => {
        if (this.adding() !== unit) return;
        this.picked.emit({ ...unit, ...tasks });
        this.reset();
      });
  }

  private reset() {
    this.query.set('');
    this.adding.set(null);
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
          units: units.map(foundUnit),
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
