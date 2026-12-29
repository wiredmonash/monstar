import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, from, of, startWith, switchMap } from 'rxjs';
import { requestWrittenRules } from '../catalogue-request.helper';
import { Unit } from '../engine/catalogue.types';
import { countsTowards, ELECTIVE } from '../engine/catalogue';
import { Item, Place } from '../engine/edit.types';
import { periodById } from '../engine/periods';
import { relationOf } from '../engine/rules';
import { reasonFor, swapsFor } from '../engine/suggest';
import { unlocks } from '../engine/unlocks';
import {
  issueText,
  nameOf,
  oldOptionsOf,
  optionsOf,
  plural,
} from '../planner-text.helper';
import { PlannerService } from '../planner.service';
import { UnitRowComponent } from '../unit-row/unit-row.component';

const SHOWN = 12;
const SWAPS = 5;

@Component({
  selector: 'app-unit-panel',
  standalone: true,
  imports: [RouterLink, UnitRowComponent],
  templateUrl: './unit-panel.component.html',
  styleUrl: './unit-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitPanelComponent {
  store = inject(PlannerService);

  code = input.required<string>();
  item = input<Item>();
  close = output<void>();
  show = output<string>();
  moved = output<Place>();
  swap = output<string>();
  choose = output<void>();

  nameOf = nameOf;
  plural = plural;
  isElective = computed(() => this.code() === ELECTIVE);
  unit = computed<Unit | undefined>(() =>
    this.store.catalogue()?.units.get(this.code())
  );
  placed = computed(() => {
    const item = this.item();
    return item?.place === 'done' || item?.place === 'waiting'
      ? undefined
      : item;
  });
  locked = computed(() => {
    const item = this.placed();
    return !!item && !!this.store.plan().placements[item.index]?.locked;
  });

  issues = computed(() => {
    const catalogue = this.store.catalogue();
    const item = this.placed();
    if (!catalogue || !item) return [];
    return (this.store.report()?.issues[item.index] ?? []).map((issue) => ({
      level: issue.level,
      text: issueText(issue, catalogue, this.store.plan().campuses),
    }));
  });

  groups = computed(() => {
    const catalogue = this.store.catalogue();
    const unit = this.unit();
    if (!catalogue || !unit) return [];
    const { campuses, done, placements } = this.store.plan();
    const item = this.placed();
    const slot = item && placements[item.index]?.slot;

    return [
      ...unit.prerequisites.map((group) => ({ group, before: true })),
      ...unit.corequisites.map((group) => ({ group, before: false })),
    ].map(({ group, before }) => {
      const have = new Set(done.filter((code) => countsTowards(code, group)));
      const late = new Set<string>();
      for (const { code, slot: other } of placements) {
        if (!countsTowards(code, group)) continue;
        const relation = slot ? relationOf(other, slot) : 'before';
        const inTime =
          relation === 'before' ||
          (!before && (relation === 'with' || relation === 'nearly'));
        (inTime ? have : late).add(code);
      }
      const isOpen = (code: string) => !have.has(code) && !late.has(code);
      const options = optionsOf(group, catalogue, campuses).filter(isOpen);
      const old = oldOptionsOf(group, catalogue).filter(isOpen);
      return {
        before,
        need: group.need,
        loosened: group.loosened,
        met: have.size >= group.need,
        have: [...have],
        late: [...late],
        options: options.slice(0, SHOWN),
        more: Math.max(0, options.length - SHOWN),
        old: have.size >= group.need ? [] : old.slice(0, SHOWN),
      };
    });
  });

  private none: string[] = [];
  written = toSignal(
    toObservable(this.unit).pipe(
      switchMap((unit) =>
        unit?.written
          ? from(requestWrittenRules(unit.code)).pipe(
              catchError(() => of(this.none)),
              startWith(this.none)
            )
          : of(this.none)
      )
    ),
    { initialValue: this.none }
  );

  choice = computed(() => {
    const catalogue = this.store.catalogue();
    const item = this.placed();
    const plan = this.store.plan();
    const placement = item && plan.placements[item.index];
    if (!catalogue || !placement) return undefined;
    const reason = reasonFor(plan, item.index, catalogue);
    const found = swapsFor(plan, item.index, catalogue);
    return {
      why:
        placement.added &&
        (reason
          ? `Added because ${reason.code} needs ${'credit' in reason ? `${reason.credit} credit points first` : 'it'}`
          : 'Added for a unit that has left your plan'),
      for: reason?.code,
      swaps: (found?.swaps ?? []).map(({ unit, slot, issues }) => ({
        unit,
        fits: !!slot,
        note: slot
          ? issues.length
            ? issueText(issues[0], catalogue, plan.campuses)
            : undefined
          : 'Moves other units',
        warn: !!issues.length && !!slot,
      })),
    };
  });
  shownSwaps = signal(SWAPS);

  prohibitions = computed(() =>
    [...(this.unit()?.prohibitions ?? [])]
      .filter((code) => this.isUnit(code))
      .slice(0, SHOWN)
  );

  offerings = computed(() =>
    [...(this.unit()?.offerings ?? [])]
      .flatMap(([id, campuses]) => {
        const period = periodById(id);
        return period ? [{ period, campuses }] : [];
      })
      .sort((a, b) => a.period.start - b.period.start)
      .map(({ period, campuses }) => ({
        label: period.label,
        campuses: campuses.join(', '),
      }))
  );

  places = computed(() => {
    const code = this.code();
    const item = this.item();
    if (!this.store.canTake(code)) return [];
    return this.store.slots().map((slot) => ({
      key: slot.key,
      label: slot.period.label,
      year: slot.year,
      here: item?.place === slot.key,
      fit: this.store.fit(code, item, slot.key),
    }));
  });

  unlocks = computed(() => {
    const catalogue = this.store.catalogue();
    if (!catalogue || this.isElective())
      return { ready: [], partly: [], more: 0 };
    const planned = new Set(
      this.store
        .items()
        .filter(({ place }) => place !== 'waiting')
        .map(({ code }) => code)
    );
    const { ready, partly } = unlocks(this.code(), planned, catalogue);
    const shownReady = ready.slice(0, SHOWN);
    const shownPartly = partly.slice(0, SHOWN - shownReady.length);
    return {
      ready: shownReady,
      partly: shownPartly,
      more:
        ready.length + partly.length - shownReady.length - shownPartly.length,
    };
  });

  handbookUrl = computed(
    () =>
      `https://handbook.monash.edu/${this.store.catalogue()?.year}/units/${this.code()}`
  );

  passed(code: string) {
    this.store.add(code, 'done');
  }

  isUnit(code: string) {
    return !!this.store.catalogue()?.units.has(code);
  }

  put(place: Place) {
    const item = this.item();
    if (item) this.store.move(item, place);
    else this.store.add(this.code(), place);
    this.moved.emit(place);
  }

  remove() {
    const item = this.item();
    if (item) this.store.remove(item);
    this.close.emit();
  }
}
