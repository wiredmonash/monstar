import {
  computed,
  effect,
  inject,
  Injectable,
  OnDestroy,
  signal,
  untracked,
} from '@angular/core';
import { StudentSaves } from '@features/saves/student-saves.service';
import { requestCatalogue } from './catalogue-request';
import { Fix } from './engine/auto-plan';
import { AutoPlanReply, AutoPlanRequest } from './engine/auto-plan.messages';
import { CatalogueResponse, ELECTIVE, readCatalogue } from './engine/catalogue';
import {
  addUnit,
  applyAutoPlan,
  dropUnit,
  emptyPlan,
  findItem,
  goalOf,
  Item,
  itemsOf,
  moveItem,
  Place,
  removeItem,
  setSpan,
  slotsOf,
  swapUnit,
  toggleLock,
} from './engine/edit';
import { Slot, slotByKey } from './engine/periods';
import { checkPlan, Level } from './engine/rules';
import { decodePlan, encodePlan, SavedPlan } from './engine/share';
import { breaks, fitOf, progressOf, slotForSwap } from './engine/suggest';
import { freeName, MOST_PLANS, nextId, PLANS } from './planner.save';

export interface NamedPlan {
  id: number;
  name: string;
  plan: SavedPlan;
}

/** How a unit would do in a semester. Undefined while the rules are not here. */
export type Suits = 'ok' | Level | undefined;

export type AutoState =
  | { status: 'idle' | 'working' | 'timeout' }
  /** How many units and electives other units needed */
  | { status: 'found'; units: number; electives: number }
  | {
      status: 'impossible';
      conflict: string[];
      /** Undefined while they are still being tried */
      fixes?: Fix[];
    };

const UNDO_STEPS = 50;

/**
 * The student's plans, the unit catalogue they are checked against and the
 * auto-planner. Plans are saved to the account of a signed-in student and in
 * the browser of anyone else. Checking and planning happen in the browser.
 */
@Injectable()
export class PlannerStore implements OnDestroy {
  private response?: CatalogueResponse;
  private worker?: Worker;
  private past: { id: number; plan: SavedPlan }[] = [];
  private undoable = signal(0);

  readonly catalogue = signal<ReturnType<typeof readCatalogue> | undefined>(
    undefined
  );
  readonly failed = signal(false);

  readonly save = inject(StudentSaves).open(PLANS);
  /** Until there is something saved */
  private readonly blank = computed(
    (): NamedPlan => ({
      id: 0,
      name: 'My plan',
      plan: emptyPlan(this.nextYear()),
    })
  );
  /** By their text. Reading that again could change the order in a semester. */
  private written = new Map<string, SavedPlan>();
  readonly plans = computed(() => {
    const plans = (this.save.data()?.plans ?? []).flatMap(
      ({ id, name, text }): NamedPlan[] => {
        const plan = this.written.get(text) ?? decodePlan(text);
        return plan ? [{ id, name, plan }] : [];
      }
    );
    return plans.length ? plans : [this.blank()];
  });
  readonly full = computed(() => this.plans().length >= MOST_PLANS);
  readonly auto = signal<AutoState>({ status: 'idle' });

  readonly active = computed(
    () =>
      this.plans().find(({ id }) => id === this.save.data()?.active) ??
      this.plans()[0]
  );
  readonly plan = computed(() => this.active().plan);
  readonly items = computed(() => itemsOf(this.plan()));
  readonly slots = computed(() => slotsOf(this.plan()));
  readonly canUndo = computed(() => this.undoable() > 0);
  readonly report = computed(() => {
    const catalogue = this.catalogue();
    return catalogue && checkPlan(this.plan(), catalogue);
  });
  readonly progress = computed(() => {
    const catalogue = this.catalogue();
    return catalogue && progressOf(this.plan(), catalogue);
  });

  private lastSet: unknown = null;

  constructor() {
    // Another tab or device changed the plans, or the student signed in or out:
    // go on from there. Steps from before it cannot be undone.
    effect(
      () => {
        if (this.save.data() === this.lastSet) return;
        untracked(() => {
          this.lastSet = this.save.data();
          this.forgetSteps();
          this.stopAuto();
        });
      },
      { allowSignalWrites: true }
    );
    this.load();
  }

  ngOnDestroy() {
    this.worker?.terminate();
  }

  load() {
    this.failed.set(false);
    requestCatalogue().then(
      (response) => {
        this.response = response;
        this.catalogue.set(readCatalogue(response));
      },
      () => this.failed.set(true)
    );
  }

  /* --------------------------------- Plans --------------------------------- */

  private nextYear() {
    return this.catalogue()?.year ?? new Date().getFullYear() + 1;
  }

  private write(plans: NamedPlan[], active: number) {
    const texts = plans.map(({ plan }) => encodePlan(plan));
    this.written = new Map(plans.map(({ plan }, i) => [texts[i], plan]));
    const data = {
      active,
      plans: plans.map(({ id, name }, i) => ({ id, name, text: texts[i] })),
    };
    this.lastSet = data;
    this.save.set(data);
  }

  private forgetSteps(of?: number) {
    this.past =
      of === undefined ? [] : this.past.filter((step) => step.id !== of);
    this.undoable.set(this.past.length);
  }

  open(id: number) {
    this.stopAuto();
    this.write(this.plans(), id);
  }

  addPlan(name: string, plan: SavedPlan = emptyPlan(this.nextYear())) {
    if (this.full()) return;
    const plans = this.plans();
    const id = nextId(plans);
    this.stopAuto();
    this.write([...plans, { id, name: freeName(name, plans), plan }], id);
  }

  rename(name: string) {
    const { id } = this.active();
    this.write(
      this.plans().map((plan) => (plan.id === id ? { ...plan, name } : plan)),
      id
    );
  }

  deletePlan() {
    const { id } = this.active();
    const rest = this.plans().filter((plan) => plan.id !== id);
    // A later plan may get the same id
    this.forgetSteps(id);
    this.stopAuto();
    this.write(rest, rest[0]?.id ?? 0);
  }

  /**
   * Open a shared plan next to the student's own. False if it is not one, or if
   * there is no room for it.
   */
  openShared(text: string): boolean {
    const plan = decodePlan(text);
    if (!plan || !this.save.ready()) return false;
    const same = this.plans().find(
      (other) => encodePlan(other.plan) === encodePlan(plan)
    );
    if (same) this.open(same.id);
    else if (this.full()) return false;
    else this.addPlan('Shared plan', plan);
    return true;
  }

  /* --------------------------------- Edits --------------------------------- */

  update(change: (plan: SavedPlan) => SavedPlan) {
    const { id, plan } = this.active();
    const next = change(plan);
    if (next === plan || !this.save.ready()) return;
    this.past = [...this.past.slice(1 - UNDO_STEPS), { id, plan }];
    this.undoable.set(this.past.length);
    this.replace(id, next);
  }

  undo() {
    if (!this.save.ready()) return;
    const last = this.past.pop();
    this.undoable.set(this.past.length);
    if (!last || !this.plans().some(({ id }) => id === last.id)) return;
    this.replace(last.id, last.plan);
  }

  private replace(id: number, plan: SavedPlan) {
    this.stopAuto();
    this.write(
      this.plans().map((other) =>
        other.id === id ? { ...other, plan } : other
      ),
      id
    );
  }

  /** One that is no longer taught can only have been passed */
  canTake(code: string) {
    const catalogue = this.catalogue();
    const unit = catalogue?.units.get(code);
    return !catalogue || code === ELECTIVE || (!!unit && !unit.gone);
  }

  add(code: string, place: Place = 'waiting') {
    if (place === 'done' || this.canTake(code))
      this.update((plan) => addUnit(plan, code, place));
  }

  /** Put a unit in a slot, wherever it is now, in place of `instead` if given */
  put(code: string, slot: Slot, instead?: Item) {
    if (!this.canTake(code)) return;
    this.update((plan) => {
      const next = instead ? removeItem(plan, instead) : plan;
      const item = code === ELECTIVE ? undefined : findItem(next, code);
      return item
        ? moveItem(next, item, slot.key)
        : addUnit(next, code, slot.key);
    });
  }

  /**
   * Add units that the plan does not have yet, in one step. One that is said to
   * be passed moves there. Returns how many units changed.
   */
  addAll(units: { code: string; place: 'done' | 'waiting' }[]) {
    let changed = 0;
    this.update((plan) =>
      units.reduce((before, { code, place }) => {
        const known = findItem(before, code);
        const next =
          known && place === 'done'
            ? moveItem(before, known, place)
            : addUnit(before, code, place);
        if (next !== before) changed++;
        return next;
      }, plan)
    );
    return changed;
  }

  /**
   * Take another unit instead of this one. When it fits nowhere as things are,
   * the auto-planner looks for a new order with it.
   */
  swap(item: Item, code: string) {
    const catalogue = this.catalogue();
    if (!catalogue) return;
    const slot = slotForSwap(this.plan(), item.index, code, catalogue);
    this.update((plan) =>
      slot
        ? swapUnit(plan, item, code, slot)
        : addUnit(removeItem(plan, item), code)
    );
    if (!slot) this.autoPlan();
  }

  remove(item: Item) {
    this.update((plan) => removeItem(plan, item));
  }

  /** False if the unit cannot go there */
  move(item: Item, place: Place): boolean {
    if (place !== 'done' && !this.canTake(item.code)) return false;
    this.update((plan) => moveItem(plan, item, place));
    return true;
  }

  toggleLock(item: Item) {
    this.update((plan) => toggleLock(plan, item));
  }

  setSpan(change: Parameters<typeof setSpan>[1]) {
    this.update((plan) => setSpan(plan, change));
  }

  /** How a unit would do in a slot, with `item` out of the way */
  fit(code: string, item: Item | undefined, place: Place): Suits {
    const catalogue = this.catalogue();
    const slot = slotByKey(place);
    if (!catalogue || !slot) return undefined;
    if (!this.canTake(code)) return 'error';
    const plan = item ? removeItem(this.plan(), item) : this.plan();
    const fit = fitOf(plan, code, slot, catalogue);
    return breaks(fit) ? 'error' : fit.issues.length ? 'check' : 'ok';
  }

  /* ------------------------------ Auto-planner ----------------------------- */

  goal() {
    return goalOf(this.plan(), this.catalogue()!);
  }

  stopAuto() {
    if (this.auto().status === 'working') {
      // A search cannot be interrupted, only thrown away
      this.worker?.terminate();
      this.worker = undefined;
    }
    this.auto.set({ status: 'idle' });
  }

  autoPlan() {
    if (!this.response || !this.save.ready()) return;
    this.stopAuto();
    if (!this.worker) {
      this.worker = new Worker(
        new URL('./engine/auto-plan.worker', import.meta.url),
        { type: 'module' }
      );
      this.worker.postMessage(this.response);
    }
    this.auto.set({ status: 'working' });
    const { worker } = this;
    worker.onmessage = ({ data }: MessageEvent<AutoPlanReply>) =>
      this.receive(data);
    worker.onerror = () => {
      this.stopAuto();
      this.auto.set({ status: 'timeout' });
    };
    const goal = this.goal();
    const request: AutoPlanRequest = {
      goal: {
        ...goal,
        locked: goal.locked.map(({ code, slot }) => ({ code, slot: slot.key })),
      },
    };
    worker.postMessage(request);
  }

  private receive(reply: AutoPlanReply) {
    const state = this.auto();
    if (reply.status === 'fixes') {
      if (state.status === 'impossible')
        this.auto.set({ ...state, fixes: reply.fixes });
      return;
    }
    if (state.status !== 'working') return;
    if (reply.status !== 'found') {
      this.auto.set(reply);
      return;
    }

    this.auto.set({ status: 'idle' });
    this.update((plan) =>
      applyAutoPlan(
        plan,
        {
          ...reply,
          placements: reply.placements.map(({ code, slot }) => ({
            code,
            slot: slotByKey(slot)!,
          })),
        },
        this.catalogue()!
      )
    );
    const added = this.plan().placements.filter((item) => item.added);
    const electives = added.filter(({ code }) => code === ELECTIVE).length;
    this.auto.set({
      status: 'found',
      units: added.length - electives,
      electives,
    });
  }

  /** Loosen one thing about the plan, then try again */
  applyFix(fix: Fix) {
    this.update((plan) => {
      switch (fix.kind) {
        case 'limit':
          return { ...plan, limit: fix.limit };
        case 'years':
          return setSpan(plan, { years: fix.years });
        case 'open':
          return {
            ...plan,
            extraSlots: [
              ...new Set([
                ...plan.extraSlots,
                ...fix.open
                  .filter((id) => id !== 'S1' && id !== 'S2')
                  .map((id) => `${plan.startYear}${id}`),
              ]),
            ],
          };
        case 'campuses':
          return { ...plan, campuses: [] };
        case 'unlock':
          return {
            ...plan,
            placements: plan.placements.map((placement) => ({
              ...placement,
              locked: undefined,
            })),
          };
        case 'drop':
          return dropUnit(plan, fix.code);
      }
    });
    this.autoPlan();
  }
}
