import { A11yModule, LiveAnnouncer } from '@angular/cdk/a11y';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { Location, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BASE_URL } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { MultiSelectModule } from 'primeng/multiselect';
import { Fix } from './engine/auto-plan.types';
import { countsTowards, ELECTIVE, unitsFor } from './engine/catalogue';
import { Unit } from './engine/catalogue.types';
import { findItem, fitsSpan, Item, MAIN_PERIODS, Place } from './engine/edit';
import { MAX_YEARS, PERIODS, slotByKey, slotOf } from './engine/periods';
import { Slot } from './engine/periods.types';
import { Issue, Level } from './engine/rules.types';
import { encodePlan } from './engine/share';
import { freePlaces, reasonFor, swapsFor, unknownIn } from './engine/suggest';
import {
  choiceText,
  countWord,
  fixText,
  issueText,
  nameOf,
  plural,
  reasonText,
  ruleText,
  slotName,
  swapText,
} from './planner-text.helper';
import {
  META_PLANNER_DESCRIPTION,
  META_PLANNER_KEYWORDS,
  META_PLANNER_TITLE,
} from './planner.seo';
import { MOST_PLANS } from './planner-save.helper';
import { PlannerService } from './planner.service';
import {
  Card,
  levelOf,
  PlannedUnitComponent,
} from './planned-unit/planned-unit.component';
import { SaveStatusComponent } from './save-status/save-status.component';
import { SlotPickerComponent } from './slot-picker/slot-picker.component';
import { UnitAdderComponent } from './unit-adder/unit-adder.component';
import { UnitPanelComponent } from './unit-panel/unit-panel.component';

interface Semester {
  slot: Slot;
  cards: Card[];
  /** Free places, by number */
  gaps: number[];
  /** Credit points, for periods that count towards one semester */
  load?: { credits: number; level?: Level };
  /** Opened by the student and still empty */
  closable: boolean;
}

/** Where a unit is being picked for */
interface Spot {
  slot: Slot;
  gap: number;
  /** The elective that makes way */
  instead?: Item;
}

type Shelf = 'done' | 'waiting';

const isSame = (a: Item, b?: Item) =>
  a.code === b?.code && a.place === b.place && a.index === b.index;

const COMMON_PERIODS = ['SSB', 'WS', 'SSA'];
/** Room for the details next to the board */
const WIDE = '(min-width: 1180px)';
/** Choices shown before "more choices" */
const CHOICES = 2;
/** Computer science units with much to do before them */
const EXAMPLE = ['FIT2014', 'FIT2109', 'FIT3077', 'FIT3203', 'FIT3231'];

@Component({
  selector: 'app-planner',
  standalone: true,
  imports: [
    A11yModule,
    DragDropModule,
    FormsModule,
    MultiSelectModule,
    NgTemplateOutlet,
    PlannedUnitComponent,
    SaveStatusComponent,
    SlotPickerComponent,
    UnitAdderComponent,
    UnitPanelComponent,
  ],
  providers: [PlannerService],
  templateUrl: './planner.component.html',
  styleUrl: './planner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlannerComponent implements OnInit, OnDestroy {
  store = inject(PlannerService);
  private seo = inject(SeoService);
  private location = inject(Location);
  private announcer = inject(LiveAnnouncer);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);

  readonly ELECTIVE = ELECTIVE;
  readonly MOST_PLANS = MOST_PLANS;
  readonly nameOf = nameOf;
  readonly fixText = fixText;
  readonly slotName = slotName;
  readonly plural = plural;
  readonly countWord = countWord;
  readonly Infinity = Infinity;
  readonly yearChoices = Array.from({ length: MAX_YEARS }, (_, i) => i + 1);
  readonly limitChoices = [6, 12, 18, 24, 30];

  /** A finger scrolls the page unless it rests on a card first */
  readonly dragDelay = { touch: 250, mouse: 0 };

  menu = signal<'plans' | 'settings' | undefined>(undefined);
  /** The row with an open search box */
  adding = signal<Shelf | undefined>(undefined);
  copied = signal(false);
  shownChoices = signal(CHOICES);

  /** The unit in the side panel. An elective needs its item to be told apart. */
  private selected = signal<{ code: string; item?: Item } | undefined>(
    undefined
  );
  selectedCode = computed(() => this.selected()?.code);
  selectedItem = computed(() => {
    const selected = this.selected();
    if (!selected) return undefined;
    const items = this.store
      .items()
      .filter(({ code }) => code === selected.code);
    if (selected.code !== ELECTIVE) return items[0];
    // Electives in one place are all alike, should this one have shifted
    const here = items.filter(({ place }) => place === selected.item?.place);
    return here.find(({ index }) => index === selected.item?.index) ?? here[0];
  });

  private wideQuery = window.matchMedia(WIDE);
  /** Details go beside the board, or below the row they are about */
  wide = signal(this.wideQuery.matches);
  private onWide = ({ matches }: MediaQueryListEvent) => this.wide.set(matches);

  /** The free place the student opened */
  private spot = signal<Spot | undefined>(undefined);
  private dismissed = signal(false);
  /** That one, or the first gap of a plan when there is room to show it */
  picking = computed((): Spot | undefined => {
    if (this.selected()) return undefined;
    const semesters = this.years().flatMap((row) => row.semesters);
    const spot = this.spot();
    const place = spot && semesters.find(({ slot }) => slot === spot.slot);
    // An undo or another plan can take the place away, or move the elective
    const open = spot?.instead
      ? place?.cards.some(({ item }) => isSame(item, spot.instead))
      : place?.gaps.length;
    if (spot && open) return spot;
    const progress = this.store.progress();
    if (!this.wide() || this.dismissed()) return undefined;
    if (!progress?.planned || !progress.gaps) return undefined;
    const slot = semesters.find(
      (semester) =>
        semester.gaps.length && MAIN_PERIODS.includes(semester.slot.period.id)
    )?.slot;
    return slot && { slot, gap: 0 };
  });
  panelOpen = computed(() => !!this.selected() || !!this.picking());
  /** Kept when the panel moves on to a unit that is not in the plan */
  private anchor = signal<Place | undefined>(undefined);
  /** The row the panel is about */
  panelPlace = computed(() =>
    this.selected()
      ? (this.selectedItem()?.place ?? this.anchor())
      : this.picking()?.slot.key
  );
  pointed = computed(() => !!slotByKey(this.panelPlace() ?? ''));
  panelTop = signal(0);

  /** The unit being dragged, or moved with the keyboard to `to` */
  private moving = signal<Item | undefined>(undefined);
  carrying = signal<{ item: Item; to: Place } | undefined>(undefined);

  startChoices = computed(() => {
    const year = this.store.catalogue()?.year ?? this.store.plan().startYear;
    const first = Math.min(year, this.store.plan().startYear);
    const last = Math.max(year + 2, this.store.plan().startYear);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });

  years = computed(() => {
    const loads = this.store.report()?.loads ?? [];
    const plan = this.store.plan();
    const items = this.store.items();
    const offered = this.offeredPeriods();
    const catalogue = this.store.catalogue();
    return Array.from({ length: plan.years }, (_, i) => {
      const year = plan.startYear + i;
      const slots = this.store.slots().filter((slot) => slot.year === year);
      const semesters = slots.map((slot): Semester => {
        const cards = items
          .filter(({ place }) => place === slot.key)
          .map((item) => this.cardOf(item));
        const [part, ...rest] = slot.period.load;
        const main = MAIN_PERIODS.includes(slot.period.id);
        const free = freePlaces(
          plan,
          loads,
          year + part.offset,
          part.term,
          plan.limit
        );
        const unknown = catalogue ? unknownIn(plan, slot, catalogue) : 0;
        // Other periods have room for one more, but do not ask to be filled
        const gaps = Math.max(
          0,
          main ? free - unknown : Math.min(1, rest.length || free)
        );
        return {
          slot,
          cards,
          gaps: Array.from({ length: gaps }, (_, gap) => gap),
          load: rest.length
            ? undefined
            : loads.find(
                (load) =>
                  load.year === year + part.offset && load.term === part.term
              ),
          closable: !cards.length && plan.extraSlots.includes(slot.key),
        };
      });
      const unused = PERIODS.filter(
        (period) =>
          !MAIN_PERIODS.includes(period.id) &&
          !slots.some((slot) => slot.period === period) &&
          fitsSpan(slotOf(year, period), plan)
      );
      return {
        year,
        semesters,
        common: unused.filter(({ id }) => COMMON_PERIODS.includes(id)),
        other: unused.filter(
          ({ id }) => !COMMON_PERIODS.includes(id) && offered.has(id)
        ),
      };
    });
  });

  /** The periods with units on the student's campuses */
  private offeredPeriods = computed(() => {
    const { campuses } = this.store.plan();
    const periods = new Set<string>();
    for (const { offerings } of this.store.catalogue()?.units.values() ?? [])
      for (const [id, places] of offerings)
        if (
          !campuses.length ||
          places.some((place) => campuses.includes(place))
        )
          periods.add(id);
    return periods;
  });

  shelves = computed(() =>
    (
      [
        {
          place: 'done',
          label: 'Passed',
          adderLabel: 'Add units you have passed',
        },
        {
          place: 'waiting',
          label: 'Not planned yet',
          adderLabel: 'Add units to plan',
        },
      ] as const
    ).map((shelf) => {
      const cards = this.store
        .items()
        .filter(({ place }) => place === shelf.place)
        .map((item) => this.cardOf(item));
      return {
        ...shelf,
        cards,
        /** Only the button to add to it, as there is nothing in it */
        slim:
          shelf.place === 'waiting' &&
          !cards.length &&
          this.adding() !== shelf.place,
      };
    })
  );

  /** The unit levels on the board, for the colour key */
  levels = computed(() =>
    [
      ...new Set(
        this.store
          .plan()
          .placements.filter(({ code }) => code !== ELECTIVE)
          .map(({ code }) => levelOf(code))
      ),
    ].sort()
  );

  /** Where the auto-planner picked one of several units that would do */
  choices = computed(() => {
    const catalogue = this.store.catalogue();
    const plan = this.store.plan();
    if (!catalogue) return [];
    const seen = new Set<unknown>();
    const choices = plan.placements.flatMap(({ code, slot, added }, index) => {
      if (!added || code === ELECTIVE) return [];
      const found = swapsFor(plan, index, catalogue);
      if (!found?.swaps.length || seen.has(found.reason.group)) return [];
      const { reason, swaps } = found;
      seen.add(reason.group);
      const members = [
        ...plan.done,
        ...plan.placements.map((placement) => placement.code),
      ].filter((other) => countsTowards(other, reason.group));
      const options = [...members, ...swaps.map(({ unit }) => unit.code)];
      const all = unitsFor(reason.group, catalogue).every(({ code: other }) =>
        options.includes(other)
      );
      return [
        {
          key: `${reason.code} ${code}`,
          for: reason.code,
          /** Nothing else needs this unit, so all the others would do */
          all,
          text: all
            ? choiceText(reason.code, reason.group.need, options)
            : swapText(code, swaps.length),
          count: options.length,
          picked: code,
          item: { code, place: slot.key, index },
        },
      ];
    });
    // Those with the most to choose from first
    return choices.sort((a, b) => b.count - a.count);
  });

  /** What there is, and what is left to do */
  status = computed(() => {
    const progress = this.store.progress();
    if (!progress || this.empty()) return undefined;
    const { passed, planned, waiting, gaps, missing, finish } = progress;
    const [first, ...rest] = [
      [passed, 'passed'],
      [planned, 'planned'],
      [waiting, 'not planned yet'],
    ].filter(([count]) => count) as [number, string][];
    const now =
      [
        `${plural(first[0], 'unit')} ${first[1]}`,
        ...rest.map(([count, word]) => `${count} ${word}`),
      ].join(', ') + '.';
    const { total } = this.store.plan();
    let next = '';
    if (waiting) next = 'Press “Plan it for me” to find an order.';
    else if (missing)
      next = `${plural(gaps + missing, 'more unit')} to reach ${total} credit points.`;
    else if (finish)
      next = `${
        gaps === 0
          ? 'You'
          : gaps === 1
            ? 'Fill the gap and you'
            : `Fill ${gaps} gaps and you`
      } finish in ${slotName(finish)}.`;
    return { now, next };
  });

  addedText = computed(() => {
    const auto = this.store.auto();
    if (auto.status !== 'found') return '';
    if (!auto.units && !auto.electives) return 'Every unit has a place.';
    const parts = [
      auto.units && plural(auto.units, 'unit'),
      auto.electives && plural(auto.electives, 'elective'),
    ].filter(Boolean);
    return `We added ${parts.join(' and ')} that others need first.`;
  });

  mayBeBetter = computed(() => {
    const auto = this.store.auto();
    return auto.status === 'found' && !auto.proven;
  });

  settingsText = computed(() => {
    const { startYear, midYear, years, campuses } = this.store.plan();
    const places =
      campuses.length > 1
        ? plural(campuses.length, 'campus').replace('campuss', 'campuses')
        : (campuses[0] ?? 'Any campus');
    return `Semester ${midYear ? 2 : 1}, ${startYear} · ${plural(years, 'year')} · ${places}`;
  });

  totalChoices = computed(() => {
    const steps = Array.from({ length: 14 }, (_, i) => 24 * (i + 1));
    return [...new Set([...steps, this.store.plan().total])].sort(
      (a, b) => a - b
    );
  });

  /** How each column suits the unit on the move */
  fits = computed(() => {
    const item = this.moving() ?? this.carrying()?.item;
    if (!item) return undefined;
    return new Map(
      this.store
        .slots()
        .map(({ key }) => [key, this.store.fit(item.code, item, key)])
    );
  });

  /** What the selected unit builds on, and what builds on it */
  related = computed(() => {
    const units = this.store.catalogue()?.units;
    const code = this.selectedCode();
    const unit = code && units?.get(code);
    const related = new Map<string, 'before' | 'after'>();
    if (!unit || code === ELECTIVE) return related;
    const uses = (from: Unit, other: string) =>
      from.prerequisites.some(
        ({ codes, prefixes }) =>
          codes.has(other) ||
          prefixes.some((prefix) => other.startsWith(prefix))
      );
    for (const { code: other } of this.store.items()) {
      if (other === code || other === ELECTIVE) continue;
      const otherUnit = units!.get(other);
      if (uses(unit, other)) related.set(other, 'before');
      else if (otherUnit && uses(otherUnit, code)) related.set(other, 'after');
    }
    return related;
  });

  conflict = computed(() => {
    const auto = this.store.auto();
    const catalogue = this.store.catalogue();
    if (auto.status !== 'impossible' || !catalogue) return undefined;
    const goal = this.store.goal();
    return {
      rules: auto.conflict.map((rule) => ruleText(rule, goal, catalogue)),
      fixes: auto.fixes,
    };
  });

  working = computed(() => this.store.auto().status === 'working');
  empty = computed(() => !this.store.items().length);
  canPlan = computed(
    () => !!this.store.catalogue() && this.store.goal().wanted.length > 0
  );

  private problem = 0;

  constructor() {
    this.wideQuery.addEventListener('change', this.onWide);
    // A link can only be opened once the student's own plans are here
    effect(
      () => {
        if (this.store.save.ready()) untracked(() => this.openLink());
      },
      { allowSignalWrites: true }
    );
    // The panel starts at the row it is about
    effect(() => {
      this.panelPlace();
      this.wide();
      this.years();
      afterNextRender(
        { read: () => this.alignPanel() },
        { injector: this.injector }
      );
    });
  }

  private alignPanel() {
    const host = this.host.nativeElement;
    const row = host.querySelector(`[data-row="${this.panelPlace()}"]`);
    const side = host.querySelector('aside');
    this.panelTop.set(
      row && side
        ? Math.max(
            0,
            row.getBoundingClientRect().top - side.getBoundingClientRect().top
          )
        : 0
    );
  }

  ngOnInit() {
    this.seo.set(
      META_PLANNER_TITLE,
      {
        description: META_PLANNER_DESCRIPTION,
        keywords: META_PLANNER_KEYWORDS,
        'og:title': META_PLANNER_TITLE,
        'og:description': META_PLANNER_DESCRIPTION,
        'og:url': `${BASE_URL}/planner`,
      },
      `${BASE_URL}/planner`
    );
  }

  ngOnDestroy() {
    this.wideQuery.removeEventListener('change', this.onWide);
    this.seo.clear();
  }

  private cardOf(item: Item): Card {
    const catalogue = this.store.catalogue();
    const placed = item.place !== 'done' && item.place !== 'waiting';
    const issues: Issue[] =
      (placed && this.store.report()?.issues[item.index]) || [];
    // Problems first, then things to check
    const first = issues.find(({ level }) => level === 'error') ?? issues[0];
    const selected = this.selectedItem();
    const carried = this.carrying()?.item;
    const placement = placed
      ? this.store.plan().placements[item.index]
      : undefined;
    const unit = catalogue?.units.get(item.code);
    return {
      item,
      width: Math.min(
        4,
        Math.max(
          1,
          Math.round(
            (unit?.creditPoints ?? 6) /
              6 /
              (placement?.slot.period.load.length ?? 1)
          )
        )
      ),
      reason:
        placement?.added && catalogue
          ? reasonText(reasonFor(this.store.plan(), item.index, catalogue))
          : undefined,
      mark: isSame(item, selected) ? 'selected' : this.related().get(item.code),
      carried: isSame(item, carried),
      title: item.code === ELECTIVE ? 'Any unit you like' : (unit?.name ?? ''),
      level: first?.level,
      text:
        first && catalogue
          ? issueText(first, catalogue, this.store.plan().campuses)
          : undefined,
      more: Math.max(0, issues.length - 1),
      locked: !!placement?.locked,
    };
  }

  /* --------------------------------- Adding -------------------------------- */

  /** Units for one of the rows. Those no longer taught can only be passed. */
  addUnits(codes: string[], place: Shelf) {
    const units = this.store.catalogue()!.units;
    const taught = (code: string) => units.get(code)?.gone === false;
    const added = this.store.addAll(
      codes.map((code) => ({ code, place: taught(code) ? place : 'done' }))
    );
    const old =
      place === 'waiting' ? codes.filter((code) => !taught(code)) : [];
    this.announce(
      (added ? `${plural(added, 'unit')} added` : 'Already in your plan') +
        (old.length
          ? `. No longer taught, so in Passed: ${old.join(', ')}`
          : '')
    );
  }

  closeAdder(place: Shelf) {
    this.adding.set(undefined);
    this.focus(`[data-place="${place}"] .add`);
  }

  tryExample() {
    const { units } = this.store.catalogue()!;
    this.store.update((plan) => ({
      ...plan,
      campuses: ['Clayton'],
      waiting: EXAMPLE.filter((code) => units.has(code)),
    }));
    this.autoPlan();
    this.focus('.plan');
  }

  /** The button goes away with the conflict */
  applyFix(fix: Fix) {
    this.store.applyFix(fix);
    this.focus('.plan');
  }

  /** The button is off after the last step */
  undo() {
    this.store.undo();
    if (!this.store.canUndo()) this.focus('.plan:enabled');
  }

  autoPlan() {
    this.adding.set(undefined);
    this.selected.set(undefined);
    this.spot.set(undefined);
    this.dismissed.set(false);
    this.shownChoices.set(CHOICES);
    this.store.autoPlan();
  }

  /* --------------------------------- Moving -------------------------------- */

  startDrag(item: Item) {
    this.carrying.set(undefined);
    this.moving.set(item);
  }

  endDrag() {
    this.moving.set(undefined);
  }

  drop(item: Item, to: Place) {
    if (!this.store.move(item, to)) this.announceOld(item);
  }

  private announceOld({ code }: Item) {
    this.announce(`${code} is no longer taught, so it can only be in Passed`);
  }

  /** Space picks a card up, arrows carry it, space puts it down */
  cardKey(event: KeyboardEvent, item: Item) {
    const carrying = this.carrying();
    if (event.key === ' ') {
      event.preventDefault();
      if (!carrying) {
        this.carrying.set({ item, to: item.place });
        this.announce(
          `${nameOf(item.code)} picked up. Arrow keys move it, space puts it down, escape cancels.`
        );
      } else {
        this.carrying.set(undefined);
        if (!this.store.move(carrying.item, carrying.to)) {
          this.announceOld(carrying.item);
          return;
        }
        this.focusCard(carrying.item.code, carrying.to);
        this.announce(
          `${nameOf(carrying.item.code)} in ${this.placeName(carrying.to)}`
        );
      }
      return;
    }
    if (event.key === 'Delete' && !carrying) {
      event.preventDefault();
      this.store.remove(item);
      this.focusGap(item.place);
      this.announce(`${nameOf(item.code)} removed`);
      return;
    }
    if (!carrying) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.carrying.set(undefined);
      this.announce('Cancelled');
      return;
    }

    const places = [
      'done',
      'waiting',
      ...this.store.slots().map(({ key }) => key),
    ];
    const at = places.indexOf(carrying.to);
    let to: Place | undefined;
    if (event.key === 'ArrowRight') to = places[at + 1];
    else if (event.key === 'ArrowLeft') to = places[at - 1];
    else if (event.key === 'ArrowDown') to = this.sameSlot(carrying.to, 1);
    else if (event.key === 'ArrowUp') to = this.sameSlot(carrying.to, -1);
    else return;
    event.preventDefault();
    if (!to) return;
    this.carrying.set({ item: carrying.item, to });
    this.host.nativeElement
      .querySelector(`[data-place="${to}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const fit = this.fits()?.get(to);
    this.announce(
      this.placeName(to) +
        (fit === 'error'
          ? ', breaks a rule'
          : fit === 'check'
            ? ', check the handbook'
            : fit
              ? ', fits'
              : '')
    );
  }

  /** The same period a year on or back, or the first or last column */
  private sameSlot(place: Place, years: 1 | -1): Place | undefined {
    const slots = this.store.slots();
    const slot = slotByKey(place);
    if (!slot) return years > 0 ? slots[0]?.key : undefined;
    const near = slots.filter(({ year }) => year === slot.year + years);
    if (!near.length) return years < 0 ? 'waiting' : undefined;
    return (near.find(({ period }) => period === slot.period) ?? near[0]).key;
  }

  private placeName(place: Place) {
    const slot = slotByKey(place);
    if (slot) return slotName(slot);
    return place === 'done' ? 'Passed' : 'Not planned yet';
  }

  private focusCard(code: string, place: Place) {
    this.focus(`[data-place="${place}"] [data-code="${code}"]`);
  }

  /** Focus the last match of the first selector that has any, or the title */
  focus(...selectors: string[]) {
    afterNextRender(
      () => {
        for (const selector of [...selectors, 'h1']) {
          const found =
            this.host.nativeElement.querySelectorAll<HTMLElement>(selector);
          if (!found.length) continue;
          found[found.length - 1].focus();
          return;
        }
      },
      { injector: this.injector }
    );
  }

  private announce(text: string) {
    this.announcer.announce(text, 'assertive');
  }

  /* --------------------------------- Panel --------------------------------- */

  select(code: string, item: Item) {
    this.anchor.set(item.place);
    this.spot.set(undefined);
    this.selected.set({ code, item });
    this.focusPanel();
  }

  /** Another unit in the same panel, which may not be in the plan */
  show(code: string) {
    const place = this.panelPlace();
    this.anchor.set(place);
    this.selected.set({ code, item: findItem(this.store.plan(), code) });
    this.focusPanel();
  }

  closePanel() {
    const item = this.selectedItem();
    const place = this.panelPlace();
    if (this.selected() && !item && this.spot()) {
      // Back to the list the unit was opened from
      this.selected.set(undefined);
      this.focusPanel();
      return;
    }
    this.selected.set(undefined);
    this.spot.set(undefined);
    this.dismissed.set(true);
    if (item) this.focusCard(item.code, item.place);
    else if (place) this.focusGap(place);
  }

  /** The first free place, as the others are skipped by the tab key */
  private focusGap(place: Place) {
    this.focus(
      `[data-place="${place}"] :is(.gap:not([tabindex="-1"]), .add, input)`,
      `[data-place="${place}"] .unit`
    );
  }

  /** Units stay selected when they move, an elective cannot be followed */
  afterMove() {
    if (this.selectedCode() === ELECTIVE || !this.wide()) this.closePanel();
    // The button of the new place is off now
    else this.focusPanel();
  }

  isPicking(slot: Slot, gap: number) {
    const picking = this.picking();
    return picking?.slot === slot && picking.gap === gap && !picking.instead;
  }

  openGap(slot: Slot, gap: number) {
    if (this.isPicking(slot, gap) && this.spot()) {
      this.closePanel();
      return;
    }
    this.selected.set(undefined);
    this.dismissed.set(false);
    this.spot.set({ slot, gap });
    this.focusPanel();
  }

  /** Choose a unit for the place of the selected elective */
  replaceElective() {
    const instead = this.selectedItem();
    const slot = instead && slotByKey(instead.place);
    if (!slot) return;
    this.selected.set(undefined);
    this.spot.set({ slot, gap: 0, instead });
    this.focusPanel();
  }

  /** Fill the open place, then go on to the next one in the semester */
  pick(code: string) {
    const picking = this.picking();
    if (!picking) return;
    const { slot, instead } = picking;
    this.store.put(code, slot, instead);
    this.announce(`${nameOf(code)} in ${slotName(slot)}`);
    const left = this.years()
      .flatMap(({ semesters }) => semesters)
      .find((semester) => semester.slot === slot)?.gaps.length;
    if (left && !instead) {
      this.spot.set({ slot, gap: 0 });
      this.focusPanel();
      return;
    }
    this.spot.set(undefined);
    this.focusCard(code, slot.key);
  }

  swap(code: string) {
    const item = this.selectedItem();
    if (!item) return;
    this.store.swap(item, code);
    const moved = findItem(this.store.plan(), code);
    this.selected.set(undefined);
    if (moved && slotByKey(moved.place)) {
      this.select(code, moved);
      this.announce(`${code} instead of ${item.code}`);
    } else {
      this.focus('.plan');
      this.announce(`Looking for an order with ${code}`);
    }
  }

  private focusPanel() {
    afterNextRender(
      () => {
        const heading =
          this.host.nativeElement.querySelector<HTMLElement>('.panel h2');
        heading?.focus({ preventScroll: true });
        heading
          ?.closest('.panel')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      },
      { injector: this.injector }
    );
  }

  /** Step through the cards that have a problem, or something to check */
  nextProblem(level: Level) {
    const { placements } = this.store.plan();
    const report = this.store.report();
    const heavy = (report?.loads ?? []).filter((load) => load.level === level);
    const found = (report?.issues ?? []).flatMap((issues, index) => {
      const { year, period } = placements[index].slot;
      return issues.some((issue) => issue.level === level) ||
        period.load.some(({ term, offset }) =>
          heavy.some(
            (load) => load.year === year + offset && load.term === term
          )
        )
        ? [index]
        : [];
    });
    if (!found.length) return;
    const index = found[this.problem++ % found.length];
    const { code, slot } = placements[index];
    this.selected.set({ code, item: { code, place: slot.key, index } });
    this.anchor.set(slot.key);
    this.focusCard(code, slot.key);
  }

  @HostListener('document:keydown', ['$event'])
  shortcuts(event: KeyboardEvent) {
    const typing = (event.target as HTMLElement).closest?.('input, select');
    if (
      event.key === 'Escape' &&
      !event.defaultPrevented &&
      !this.moving() &&
      !typing &&
      (this.selected() || this.spot())
    )
      this.closePanel();
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === 'z' &&
      !event.shiftKey &&
      !typing
    ) {
      event.preventDefault();
      this.store.undo();
    }
  }

  /* --------------------------------- Plans --------------------------------- */

  setStart(value: string) {
    const [year, half] = value.split('-');
    this.store.setSpan({ startYear: Number(year), midYear: half === '2' });
  }

  setYears(value: string) {
    this.store.setSpan({ years: Number(value) });
  }

  setLimit(value: string) {
    this.store.update((plan) => ({ ...plan, limit: Number(value) }));
  }

  setTotal(value: string) {
    this.store.update((plan) => ({ ...plan, total: Number(value) }));
  }

  toggleMenu(menu: 'plans' | 'settings') {
    this.menu.update((open) => (open === menu ? undefined : menu));
  }

  setCampuses(campuses: string[]) {
    this.store.update((plan) => ({ ...plan, campuses }));
  }

  openPeriod(year: number, select: HTMLSelectElement) {
    const key = `${year}${select.value}`;
    select.value = '';
    this.store.update((plan) => ({
      ...plan,
      extraSlots: [...plan.extraSlots, key],
    }));
  }

  closePeriod(key: string) {
    this.store.update((plan) => ({
      ...plan,
      extraSlots: plan.extraSlots.filter((other) => other !== key),
    }));
    this.focus(`[data-year="${key.slice(0, 4)}"]`);
  }

  /** An empty plan has nothing to lose, so it goes without asking */
  deletePlan() {
    const { name } = this.store.active();
    if (this.empty() || window.confirm(`Delete "${name}"?`))
      this.store.deletePlan();
  }

  rename(name: string) {
    if (name.trim()) this.store.rename(name.trim());
  }

  async share() {
    const url = `${window.location.origin}/planner#${encodePlan(this.store.plan())}`;
    try {
      if (!this.wide() && navigator.share) {
        await navigator.share({ title: this.store.active().name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
      this.announce('Link copied');
      setTimeout(() => this.copied.set(false), 2000);
    } catch (error) {
      // Closing the share menu is not a failure
      if ((error as DOMException).name !== 'AbortError')
        window.prompt('Copy this link', url);
    }
  }

  @HostListener('window:hashchange')
  openLink() {
    const { hash } = window.location;
    if (hash.length < 2) return;
    if (this.store.openShared(hash.slice(1)))
      this.location.replaceState('/planner');
    // Shows that there are too many plans
    else if (this.store.full()) this.menu.set('plans');
  }

  problemCount = computed(() => this.store.report()?.errors ?? 0);
  checkCount = computed(() => this.store.report()?.checks ?? 0);
  /**
   * Nothing is broken, left to check or still to place. Rules the data lacks,
   * such as a minimum WAM, can still apply, so the page never says "valid".
   */
  allGood = computed(
    () =>
      !this.empty() &&
      !!this.store.report() &&
      !this.problemCount() &&
      !this.checkCount() &&
      !this.store.plan().waiting.length
  );
}
