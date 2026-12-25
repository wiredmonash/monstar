import { A11yModule, LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { Location } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BASE_URL } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { ViewportService } from '@shared/viewport.service';
import {
  AutoComplete,
  AutoCompleteCompleteEvent,
  AutoCompleteModule,
  AutoCompleteSelectEvent,
} from 'primeng/autocomplete';
import { MultiSelectModule } from 'primeng/multiselect';
import { ELECTIVE, Unit } from './engine/catalogue';
import { Item, MAIN_PERIODS, Place } from './engine/edit';
import { MAX_YEARS, PERIODS, Slot, slotByKey } from './engine/periods';
import { Issue, Level } from './engine/rules';
import { encodePlan } from './engine/share';
import { fixText, issueText, nameOf, ruleText, slotName } from './planner-text';
import {
  META_PLANNER_DESCRIPTION,
  META_PLANNER_KEYWORDS,
  META_PLANNER_TITLE,
} from './planner.seo';
import { PlannerStore } from './planner.store';
import {
  Card,
  PlannedUnitComponent,
} from './planned-unit/planned-unit.component';
import { UnitPanelComponent } from './unit-panel/unit-panel.component';

interface Column {
  slot: Slot;
  cards: Card[];
  /** Credit points in the semester, for periods that count towards one */
  load?: { credits: number; level?: Level };
}

const MAX_SUGGESTIONS = 30;
const COMMON_PERIODS = ['SSB', 'WS', 'SSA', 'FY'];
/** Computer science units with much to do before them */
const EXAMPLE = ['FIT2014', 'FIT2109', 'FIT3077', 'FIT3203', 'FIT3231'];

@Component({
  selector: 'app-planner',
  standalone: true,
  imports: [
    A11yModule,
    AutoCompleteModule,
    DragDropModule,
    FormsModule,
    MultiSelectModule,
    PlannedUnitComponent,
    UnitPanelComponent,
  ],
  providers: [PlannerStore],
  templateUrl: './planner.component.html',
  styleUrl: './planner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlannerComponent implements OnInit, OnDestroy {
  store = inject(PlannerStore);
  private seo = inject(SeoService);
  private location = inject(Location);
  private announcer = inject(LiveAnnouncer);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private viewport = inject(ViewportService);
  private search = viewChild(AutoComplete);

  readonly ELECTIVE = ELECTIVE;
  readonly nameOf = nameOf;
  readonly fixText = fixText;
  readonly yearChoices = Array.from({ length: MAX_YEARS }, (_, i) => i + 1);
  readonly limitChoices = [6, 12, 18, 24, 30];

  /** A finger scrolls the page unless it rests on a card first */
  readonly dragDelay = { touch: 250, mouse: 0 };

  query = '';
  suggestions = signal<Unit[]>([]);
  renaming = signal(false);
  copied = signal(false);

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
  /** The panel covers the board on small screens */
  sheet = computed(() => this.viewport.type() !== 'desktop');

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
    const report = this.store.report();
    const { startYear, years, extraSlots } = this.store.plan();
    const items = this.store.items();
    return Array.from({ length: years }, (_, i) => {
      const year = startYear + i;
      const slots = this.store.slots().filter((slot) => slot.year === year);
      const columns = slots.map((slot): Column => {
        const [part, ...rest] = slot.period.load;
        const load = report?.loads.find(
          ({ year: loadYear, term }) =>
            loadYear === year + part.offset && term === part.term
        );
        return {
          slot,
          cards: items
            .filter(({ place }) => place === slot.key)
            .map((item) => this.cardOf(item)),
          load: rest.length ? undefined : (load ?? { credits: 0 }),
        };
      });
      const unused = PERIODS.filter(
        (period) => !slots.some((slot) => slot.period === period)
      );
      return {
        year,
        columns,
        closable: new Set(
          extraSlots.filter((key) => !items.some(({ place }) => place === key))
        ),
        common: unused.filter(({ id }) => COMMON_PERIODS.includes(id)),
        other: unused.filter(
          ({ id }) => !COMMON_PERIODS.includes(id) && !MAIN_PERIODS.includes(id)
        ),
      };
    });
  });

  trays = computed(() =>
    [
      { place: 'waiting', label: 'To place', icon: 'pi-inbox' },
      { place: 'done', label: 'Passed', icon: 'pi-check' },
    ].map((tray) => ({
      ...tray,
      cards: this.store
        .items()
        .filter(({ place }) => place === tray.place)
        .map((item) => this.cardOf(item)),
    }))
  );

  /** How each column suits the unit on the move */
  fits = computed(() => {
    const item = this.moving() ?? this.carrying()?.item;
    if (!item) return undefined;
    return new Map(
      this.store
        .slots()
        .map(({ key }) => [key, this.store.fit(item.code, item, key) ?? 'ok'])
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

  empty = computed(() => !this.store.items().length);
  canPlan = computed(
    () => !!this.store.catalogue() && this.store.goal().wanted.length > 0
  );

  private problem = 0;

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
    this.openLink();
  }

  ngOnDestroy() {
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
    const isSame = (other?: Item) =>
      other?.index === item.index && other.place === item.place;
    return {
      item,
      mark: isSame(selected) ? 'selected' : this.related().get(item.code),
      carried: isSame(carried),
      title:
        item.code === ELECTIVE
          ? ''
          : (catalogue?.units.get(item.code)?.name ?? ''),
      level: first?.level,
      text:
        first && catalogue
          ? issueText(first, catalogue, this.store.plan().campuses)
          : undefined,
      more: Math.max(0, issues.length - 1),
      locked: placed && !!this.store.plan().placements[item.index].locked,
    };
  }

  /* --------------------------------- Search -------------------------------- */

  suggest({ query }: AutoCompleteCompleteEvent) {
    const text = query.trim().toUpperCase();
    const words = text.split(/\s+/);
    const byCode: Unit[] = [];
    const byName: Unit[] = [];
    for (const unit of this.store.catalogue()?.units.values() ?? []) {
      if (unit.gone || unit.code === ELECTIVE) continue;
      if (unit.code.startsWith(text)) byCode.push(unit);
      else {
        const name = unit.name.toUpperCase();
        if (words.every((word) => name.includes(word))) byName.push(unit);
      }
    }
    this.suggestions.set([...byCode, ...byName].slice(0, MAX_SUGGESTIONS));
  }

  pick({ value }: AutoCompleteSelectEvent) {
    this.add(value.code);
    // The box shows the picked unit unless it is cleared after this event
    setTimeout(() => this.search()?.clear());
  }

  /** Paste a list of units, as copied from a course map or an email */
  paste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text').toUpperCase() ?? '';
    const codes = [...new Set(text.match(/\b[A-Z]{3}\d{4}\b/g) ?? [])];
    if (codes.length < 2) return;
    event.preventDefault();
    this.store.update((plan) => {
      const known = new Set(this.store.items().map(({ code }) => code));
      return {
        ...plan,
        waiting: [...plan.waiting, ...codes.filter((code) => !known.has(code))],
      };
    });
    this.announce(`${codes.length} units added`);
  }

  add(code: string) {
    this.store.add(code);
    this.selected.set({ code });
    this.announce(`${code} added`);
  }

  tryExample() {
    const { units } = this.store.catalogue()!;
    this.store.update((plan) => ({
      ...plan,
      campuses: ['Clayton'],
      waiting: EXAMPLE.filter((code) => units.has(code)),
    }));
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

  drop(event: CdkDragDrop<Place, Place, CdkDrag<Item>['data']>) {
    this.store.move(event.item.data, event.container.data);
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
        this.store.move(carrying.item, carrying.to);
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
      this.announce(`${nameOf(item.code)} removed`);
      return;
    }
    if (!carrying) return;
    if (event.key === 'Escape') {
      this.carrying.set(undefined);
      this.announce('Cancelled');
      return;
    }

    const places = [
      'waiting',
      'done',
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
    return place === 'done' ? 'Passed' : 'To place';
  }

  private focusCard(code: string, place: Place) {
    afterNextRender(
      () => {
        const cards = this.host.nativeElement.querySelectorAll<HTMLElement>(
          `[data-place="${place}"] [data-code="${code}"]`
        );
        cards[cards.length - 1]?.focus();
      },
      { injector: this.injector }
    );
  }

  private announce(text: string) {
    this.announcer.announce(text, 'assertive');
  }

  /* --------------------------------- Panel --------------------------------- */

  select(code: string, item?: Item) {
    this.selected.set({ code, item });
    if (this.sheet()) this.focusPanel();
  }

  closePanel() {
    const code = this.selectedCode();
    const place = this.selectedItem()?.place;
    this.selected.set(undefined);
    if (code && place) this.focusCard(code, place);
  }

  /** Units stay selected when they move, an elective cannot be followed */
  afterMove() {
    if (this.selectedCode() === ELECTIVE || this.sheet()) this.closePanel();
  }

  private focusPanel() {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>('app-unit-panel h2')
          ?.focus(),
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
    this.focusCard(code, slot.key);
  }

  @HostListener('document:keydown', ['$event'])
  shortcuts(event: KeyboardEvent) {
    const typing = (event.target as HTMLElement).closest?.('input, select');
    if (event.key === 'Escape' && this.selected() && !typing) this.closePanel();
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
  }

  /** An empty plan has nothing to lose, so it goes without asking */
  deletePlan() {
    const { name } = this.store.active();
    if (this.empty() || window.confirm(`Delete "${name}"?`))
      this.store.deletePlan();
  }

  rename(name: string) {
    if (name.trim()) this.store.rename(name.trim());
    this.renaming.set(false);
  }

  async share() {
    const url = `${window.location.origin}/planner#${encodePlan(this.store.plan())}`;
    try {
      if (this.sheet() && navigator.share) {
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
    if (hash.length > 1 && this.store.openShared(hash.slice(1)))
      this.location.replaceState('/planner');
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
