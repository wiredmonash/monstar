import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, from, of, startWith, switchMap } from 'rxjs';
import { requestWrittenRules } from '../catalogue-request';
import { Unit } from '../engine/catalogue';
import { countsTowards, ELECTIVE } from '../engine/catalogue';
import { Item, Place } from '../engine/edit';
import { periodById } from '../engine/periods';
import { relationOf } from '../engine/rules';
import { unlocks } from '../engine/unlocks';
import { issueText, nameOf, optionsOf } from '../planner-text';
import { PlannerStore } from '../planner.store';

const SHOWN = 12;

/** Everything about one unit: its rules, where it fits and what it opens up */
@Component({
  selector: 'app-unit-panel',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './unit-panel.component.html',
  styleUrl: './unit-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitPanelComponent {
  store = inject(PlannerStore);

  code = input.required<string>();
  /** Where the unit is, if the plan has it */
  item = input<Item>();
  close = output<void>();
  /** Show another unit */
  show = output<string>();
  /** The unit changed place */
  moved = output<Place>();

  nameOf = nameOf;
  isElective = computed(() => this.code() === ELECTIVE);
  unit = computed<Unit | undefined>(() =>
    this.store.catalogue()?.units.get(this.code())
  );
  placed = computed(() => {
    const { place } = this.item() ?? {};
    return !!place && place !== 'done' && place !== 'waiting';
  });
  locked = computed(
    () =>
      this.placed() &&
      !!this.store.plan().placements[this.item()!.index]?.locked
  );

  issues = computed(() => {
    const catalogue = this.store.catalogue();
    if (!catalogue || !this.placed()) return [];
    return (this.store.report()?.issues[this.item()!.index] ?? []).map(
      (issue) => ({
        level: issue.level,
        text: issueText(issue, catalogue, this.store.plan().campuses),
      })
    );
  });

  /** Each group of units it needs, with the ones the plan has marked */
  groups = computed(() => {
    const catalogue = this.store.catalogue();
    const unit = this.unit();
    if (!catalogue || !unit) return [];
    const { campuses, done, placements } = this.store.plan();
    const slot = this.placed()
      ? placements[this.item()!.index]?.slot
      : undefined;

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
      const options = optionsOf(group, catalogue, campuses).filter(
        (code) => !have.has(code) && !late.has(code)
      );
      return {
        before,
        need: group.need,
        loosened: group.loosened,
        met: have.size >= group.need,
        have: [...have],
        late: [...late],
        options: options.slice(0, SHOWN),
        more: Math.max(0, options.length - SHOWN),
      };
    });
  });

  private none: string[] = [];
  /** Empty until they are here. If they fail to load, the link is still there. */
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

  prohibitions = computed(() =>
    [...(this.unit()?.prohibitions ?? [])]
      .filter((code) => this.store.catalogue()!.units.has(code))
      .slice(0, SHOWN)
  );

  offerings = computed(() =>
    [...(this.unit()?.offerings ?? [])]
      .map(([id, campuses]) => ({ period: periodById(id)!, campuses }))
      .sort((a, b) => a.period.start - b.period.start)
      .map(({ period, campuses }) => ({
        label: period.label,
        campuses: campuses.join(', '),
      }))
  );

  /** Every column with how well the unit would sit in it */
  places = computed(() => {
    const code = this.code();
    const item = this.item();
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

  /** "ATS1xxx" stands for many units, so there is nothing to show for it */
  isUnit(code: string) {
    return this.store.catalogue()!.units.has(code);
  }

  put(place: Place) {
    const item = this.item();
    if (item) this.store.move(item, place);
    else this.store.add(this.code(), place);
    this.moved.emit(place);
  }

  remove() {
    this.store.remove(this.item()!);
    this.close.emit();
  }
}
