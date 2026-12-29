import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Item, removeItem } from '../engine/edit';
import { Slot } from '../engine/periods.types';
import {
  Fit,
  fitOf,
  matcher,
  searchUnits,
  suggestionsIn,
  unitsFitting,
} from '../engine/suggest';
import { issueText, periodNames, slotName } from '../planner-text.helper';
import { PlannerService } from '../planner.service';
import { UnitRowComponent } from '../unit-row/unit-row.component';

const SHOWN = 4;
/** Units shown with the reason they do not fit */
const MISFITS = 3;

/** The units that fit a free place in a semester */
@Component({
  selector: 'app-slot-picker',
  standalone: true,
  imports: [UnitRowComponent],
  templateUrl: './slot-picker.component.html',
  styleUrl: './slot-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlotPickerComponent {
  store = inject(PlannerService);

  slot = input.required<Slot>();
  /** The elective whose place the unit takes */
  instead = input<Item>();
  pick = output<string>();
  show = output<string>();
  leave = output<void>();
  close = output<void>();

  slotName = slotName;
  text = signal('');
  shown = signal(SHOWN);

  private plan = computed(() => {
    const instead = this.instead();
    const plan = this.store.plan();
    return instead ? removeItem(plan, instead) : plan;
  });
  private fits = computed(() => {
    const catalogue = this.store.catalogue();
    return catalogue ? unitsFitting(this.plan(), this.slot(), catalogue) : [];
  });
  private matches = computed(() => {
    const text = this.text().trim();
    if (!text) return suggestionsIn(this.fits(), this.plan());
    const matches = matcher(text);
    return this.fits().filter(({ unit }) => matches(unit));
  });
  rows = computed(() =>
    this.matches()
      .slice(0, this.shown())
      .map((fit) => ({ unit: fit.unit, ...this.noteOf(fit) }))
  );
  more = computed(() => this.matches().length - this.rows().length);

  /** What the search finds that does not fit, and why */
  misfits = computed(() => {
    const catalogue = this.store.catalogue();
    const text = this.text().trim();
    if (!catalogue || text.length < 3) return [];
    const { done, placements, campuses } = this.plan();
    const taken = new Set([...done, ...placements.map(({ code }) => code)]);
    const fitting = new Set(this.fits().map(({ unit }) => unit));
    return searchUnits(text, catalogue, Infinity)
      .filter((unit) => !unit.gone && !fitting.has(unit))
      .slice(0, MISFITS)
      .map((unit) => {
        if (taken.has(unit.code))
          return { unit, note: 'Already in your plan', taken: true };
        const [issue] = fitOf(
          this.plan(),
          unit.code,
          this.slot(),
          catalogue
        ).issues;
        return {
          unit,
          note:
            issue?.level === 'error'
              ? issueText(issue, catalogue, campuses)
              : 'Too many credit points here',
          taken: false,
        };
      });
  });

  private noteOf({ unit, issues }: Fit) {
    const { campuses, waiting } = this.store.plan();
    if (issues.length)
      return {
        warn: true,
        note: issueText(issues[0], this.store.catalogue()!, campuses),
      };
    if (waiting.includes(unit.code))
      return { warn: false, note: 'Not planned yet' };
    const { period } = this.slot();
    const others = [...unit.offerings]
      .filter(
        ([id, places]) =>
          id !== period.id &&
          (!campuses.length || places.some((place) => campuses.includes(place)))
      )
      .map(([id]) => id);
    return {
      warn: false,
      note: others.length
        ? `Also runs in ${periodNames(others)}`
        : `Only runs in ${period.label}`,
    };
  }

  search(text: string) {
    this.text.set(text);
    this.shown.set(SHOWN);
  }
}
