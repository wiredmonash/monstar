import { computed, Injectable, OnDestroy, signal } from '@angular/core';
import { requestCatalogue } from './catalogue-request';
import { Fix } from './engine/auto-plan';
import { AutoPlanReply, AutoPlanRequest } from './engine/auto-plan.messages';
import { CatalogueResponse, readCatalogue } from './engine/catalogue';
import {
  addUnit,
  applyAutoPlan,
  dropUnit,
  emptyPlan,
  goalOf,
  Item,
  itemsOf,
  moveItem,
  Place,
  removeItem,
  setSpan,
  slotsOf,
  toggleLock,
} from './engine/edit';
import { slotByKey } from './engine/periods';
import { checkPlan, Level } from './engine/rules';
import { decodePlan, encodePlan, SavedPlan } from './engine/share';

export interface NamedPlan {
  id: number;
  name: string;
  plan: SavedPlan;
}

export type AutoState =
  | { status: 'idle' | 'working' | 'timeout' }
  | { status: 'found'; prerequisites: number; electives: number }
  | {
      status: 'impossible';
      conflict: string[];
      /** Undefined while they are still being tried */
      fixes?: Fix[];
    };

const STORAGE_KEY = 'monstar.planner';
const UNDO_STEPS = 50;

/**
 * The plans on this device, the unit catalogue they are checked against and the
 * auto-planner. Nothing about a plan is sent to the server.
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
  readonly plans = signal<NamedPlan[]>([]);
  private activeId = signal(0);
  readonly auto = signal<AutoState>({ status: 'idle' });

  readonly active = computed(
    () =>
      this.plans().find(({ id }) => id === this.activeId()) ?? this.plans()[0]
  );
  readonly plan = computed(() => this.active().plan);
  readonly items = computed(() => itemsOf(this.plan()));
  readonly slots = computed(() => slotsOf(this.plan()));
  readonly canUndo = computed(() => this.undoable() > 0);
  readonly report = computed(() => {
    const catalogue = this.catalogue();
    return catalogue && checkPlan(this.plan(), catalogue);
  });
  readonly credits = computed(() => {
    const units = this.catalogue()?.units;
    return this.items()
      .filter(({ place }) => place !== 'waiting')
      .reduce(
        (sum, { code }) => sum + (units?.get(code)?.creditPoints ?? 0),
        0
      );
  });

  /** Another tab changed the plans. This one goes on with them, not over them. */
  private onStorage = ({ key }: StorageEvent) => {
    if (key !== STORAGE_KEY) return;
    const { plans } = this.read();
    if (!plans.length) return;
    this.stopAuto();
    this.plans.set(plans);
    this.activeId.set(this.active().id);
  };

  constructor() {
    this.restore();
    addEventListener('storage', this.onStorage);
    this.load();
  }

  ngOnDestroy() {
    removeEventListener('storage', this.onStorage);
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

  private read() {
    let saved: {
      active?: number;
      plans?: { id: number; name: string; text: string }[];
    } = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    } catch {
      // Storage is blocked or damaged, so start fresh
    }
    const plans = (saved.plans ?? []).flatMap(({ id, name, text }) => {
      const plan = decodePlan(text);
      return plan ? [{ id, name, plan }] : [];
    });
    return { active: saved.active, plans };
  }

  private restore() {
    const { active, plans } = this.read();
    if (!plans.length)
      plans.push({ id: 0, name: 'My plan', plan: emptyPlan(this.nextYear()) });
    this.plans.set(plans);
    this.activeId.set(active ?? plans[0].id);
  }

  private save() {
    const plans = this.plans();
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          active: this.active().id,
          plans: plans.map(({ id, name, plan }) => ({
            id,
            name,
            text: encodePlan(plan),
          })),
        })
      );
    } catch {
      // The plan still works, it just will not be here next time
    }
  }

  open(id: number) {
    this.activeId.set(id);
    this.stopAuto();
    this.save();
  }

  addPlan(name: string, plan: SavedPlan = emptyPlan(this.nextYear())) {
    const taken = new Set(this.plans().map((other) => other.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
    const id = 1 + Math.max(...this.plans().map((other) => other.id));
    this.plans.update((plans) => [...plans, { id, name: unique, plan }]);
    this.open(id);
  }

  rename(name: string) {
    const { id } = this.active();
    this.plans.update((plans) =>
      plans.map((plan) => (plan.id === id ? { ...plan, name } : plan))
    );
    this.save();
  }

  deletePlan() {
    const { id } = this.active();
    const rest = this.plans().filter((plan) => plan.id !== id);
    // A later plan may get the same id
    this.past = this.past.filter((step) => step.id !== id);
    this.undoable.set(this.past.length);
    this.plans.set(
      rest.length
        ? rest
        : [{ id: id + 1, name: 'My plan', plan: emptyPlan(this.nextYear()) }]
    );
    this.open(this.plans()[0].id);
  }

  /** Open a shared plan next to the student's own. False if it is not one. */
  openShared(text: string): boolean {
    const plan = decodePlan(text);
    if (!plan) return false;
    const same = this.plans().find(
      (other) => encodePlan(other.plan) === encodePlan(plan)
    );
    if (same) this.open(same.id);
    else this.addPlan('Shared plan', plan);
    return true;
  }

  /* --------------------------------- Edits --------------------------------- */

  update(change: (plan: SavedPlan) => SavedPlan) {
    const { id, plan } = this.active();
    const next = change(plan);
    if (next === plan) return;
    this.past = [...this.past.slice(1 - UNDO_STEPS), { id, plan }];
    this.undoable.set(this.past.length);
    this.replace(id, next);
  }

  undo() {
    const last = this.past.pop();
    this.undoable.set(this.past.length);
    if (!last || !this.plans().some(({ id }) => id === last.id)) return;
    this.activeId.set(last.id);
    this.replace(last.id, last.plan);
  }

  private replace(id: number, plan: SavedPlan) {
    this.plans.update((plans) =>
      plans.map((other) => (other.id === id ? { ...other, plan } : other))
    );
    this.stopAuto();
    this.save();
  }

  add(code: string, place?: Place) {
    this.update((plan) => addUnit(plan, code, place));
  }

  remove(item: Item) {
    this.update((plan) => removeItem(plan, item));
  }

  move(item: Item, place: Place) {
    this.update((plan) => moveItem(plan, item, place));
  }

  toggleLock(item: Item) {
    this.update((plan) => toggleLock(plan, item));
  }

  setSpan(change: Parameters<typeof setSpan>[1]) {
    this.update((plan) => setSpan(plan, change));
  }

  /** How a slot would suit a unit: `undefined` when it breaks nothing */
  fit(code: string, item: Item | undefined, place: Place): Level | undefined {
    const catalogue = this.catalogue();
    if (!catalogue) return undefined;
    const plan = item ? removeItem(this.plan(), item) : this.plan();
    const after = checkPlan(addUnit(plan, code, place), catalogue);
    const own = after.issues[after.issues.length - 1] ?? [];
    const before = checkPlan(plan, catalogue);
    if (own.some(({ level }) => level === 'error')) return 'error';
    if (
      after.loads.filter(({ level }) => level === 'error').length >
      before.loads.filter(({ level }) => level === 'error').length
    )
      return 'error';
    return own.length ? 'check' : undefined;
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
    if (!this.response) return;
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

    const count = (codes: string[]) => ({
      units: codes.filter((code) => code !== 'ELECTIVE').length,
      electives: codes.filter((code) => code === 'ELECTIVE').length,
    });
    const before = count(this.items().map(({ code }) => code));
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
    const after = count(this.items().map(({ code }) => code));
    this.auto.set({
      status: 'found',
      prerequisites: after.units - before.units,
      electives: after.electives - before.electives,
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
            placements: plan.placements.map(({ code, slot }) => ({
              code,
              slot,
            })),
          };
        case 'drop':
          return dropUnit(plan, fix.code);
      }
    });
    this.autoPlan();
  }
}
