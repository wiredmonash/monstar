import { AutoPlan, Goal } from './auto-plan.types';
import { ELECTIVE } from './catalogue';
import { Catalogue } from './catalogue.types';
import {
  byTime,
  isAfterMidYear,
  periodById,
  slotByKey,
  slotOf,
} from './periods';
import { Slot } from './periods.types';
import { Placement } from './rules.types';
import { DEFAULT_TOTAL } from './share';
import { PlanPlacement, SavedPlan } from './share.types';

/** Changes to a plan. Each returns a new one, so undo can keep the old. */

/** `done`, `waiting` or a slot key */
export type Place = string;

/** One entry of a plan. Electives share a code, so the index tells them apart. */
export interface Item {
  code: string;
  place: Place;
  /** Position in `done`, `waiting` or `placements` */
  index: number;
}

export const MAIN_PERIODS = ['S1', 'S2'];

export const emptyPlan = (startYear: number): SavedPlan => ({
  startYear,
  years: 3,
  midYear: false,
  campuses: [],
  limit: 24,
  total: DEFAULT_TOTAL,
  done: [],
  waiting: [],
  placements: [],
  extraSlots: [],
});

export const itemsOf = (plan: SavedPlan): Item[] => [
  ...plan.done.map((code, index) => ({ code, place: 'done', index })),
  ...plan.waiting.map((code, index) => ({ code, place: 'waiting', index })),
  ...plan.placements.map(({ code, slot }, index) => ({
    code,
    place: slot.key,
    index,
  })),
];

export const findItem = (plan: SavedPlan, code: string) =>
  itemsOf(plan).find((item) => item.code === code);

export const addUnit = (
  plan: SavedPlan,
  code: string,
  place: Place = 'waiting'
): SavedPlan => {
  if (code !== ELECTIVE && findItem(plan, code)) return plan;
  if (place === 'done' || place === 'waiting')
    return { ...plan, [place]: [...plan[place], code] };
  const slot = slotByKey(place);
  return slot
    ? { ...plan, placements: [...plan.placements, { code, slot }] }
    : plan;
};

/** Whether the plan still has the item where it was when it was picked */
const isCurrent = (plan: SavedPlan, item: Item) => {
  if (item.place === 'done' || item.place === 'waiting')
    return plan[item.place][item.index] === item.code;
  const placement = plan.placements[item.index];
  return placement?.code === item.code && placement.slot.key === item.place;
};

export const removeItem = (plan: SavedPlan, item: Item): SavedPlan => {
  if (!isCurrent(plan, item)) return plan;
  const without = <T>(list: T[]) => list.filter((_, i) => i !== item.index);
  return item.place === 'done' || item.place === 'waiting'
    ? { ...plan, [item.place]: without(plan[item.place]) }
    : { ...plan, placements: without(plan.placements) };
};

export const moveItem = (
  plan: SavedPlan,
  item: Item,
  place: Place
): SavedPlan => {
  if (item.place === place || !isCurrent(plan, item)) return plan;
  const moved = addUnit(removeItem(plan, item), item.code, place);
  const isPlaced = (where: Place) => where !== 'done' && where !== 'waiting';
  // Another semester for a unit that was added does not make it a wanted one
  return isPlaced(item.place) &&
    isPlaced(place) &&
    plan.placements[item.index].added
    ? {
        ...moved,
        placements: moved.placements.map((placement, index, all) =>
          index === all.length - 1 ? { ...placement, added: true } : placement
        ),
      }
    : moved;
};

/** Put another unit in the place of this one, or in another slot */
export const swapUnit = (
  plan: SavedPlan,
  item: Item,
  code: string,
  slot: Slot
): SavedPlan =>
  !isCurrent(plan, item) || (code !== ELECTIVE && findItem(plan, code))
    ? plan
    : {
        ...plan,
        placements: plan.placements.map((placement, index) =>
          index === item.index ? { code, slot } : placement
        ),
      };

/** Remove a unit, or every elective, except from what is passed */
export const dropUnit = (plan: SavedPlan, dropped: string): SavedPlan => ({
  ...plan,
  waiting: plan.waiting.filter((code) => code !== dropped),
  placements: plan.placements.filter(({ code }) => code !== dropped),
});

export const toggleLock = (plan: SavedPlan, item: Item): SavedPlan => ({
  ...plan,
  placements: plan.placements.map((placement, index) => {
    if (index !== item.index) return placement;
    const { locked, ...open } = placement;
    return locked ? open : { ...open, locked: true };
  }),
});

type Span = Pick<SavedPlan, 'startYear' | 'years' | 'midYear'>;

export const fitsSpan = (slot: Slot, { startYear, years, midYear }: Span) =>
  slot.year >= startYear &&
  slot.year < startYear + years &&
  (!midYear || isAfterMidYear(slot, startYear));

/** Change when the plan runs. Units that fall outside go back to waiting. */
export const setSpan = (plan: SavedPlan, change: Partial<Span>): SavedPlan => {
  const next = { ...plan, ...change };
  const shift = (slot: Slot) =>
    slotOf(slot.year + next.startYear - plan.startYear, slot.period);
  const moved = plan.placements.map((placement) => ({
    ...placement,
    slot: shift(placement.slot),
  }));
  return {
    ...next,
    placements: moved.filter(({ slot }) => fitsSpan(slot, next)),
    waiting: [
      ...plan.waiting,
      ...moved
        .filter(({ slot }) => !fitsSpan(slot, next))
        .map(({ code }) => code),
    ],
    extraSlots: plan.extraSlots
      .map((key) => shift(slotByKey(key)!))
      .filter((slot) => fitsSpan(slot, next))
      .map(({ key }) => key),
  };
};

/** The columns to show: both semesters, opened periods and used ones */
export const slotsOf = (plan: SavedPlan): Slot[] => {
  const slots = new Set<Slot>();
  for (let i = 0; i < plan.years; i++)
    for (const id of MAIN_PERIODS) {
      const slot = slotOf(plan.startYear + i, periodById(id)!);
      if (fitsSpan(slot, plan)) slots.add(slot);
    }
  for (const key of plan.extraSlots) {
    const slot = slotByKey(key)!;
    if (fitsSpan(slot, plan)) slots.add(slot);
  }
  for (const { slot } of plan.placements) slots.add(slot);
  return [...slots].sort(byTime);
};

/** Open periods, each in the first year of the plan that has it */
export const openPeriods = (plan: SavedPlan, ids: string[]): SavedPlan => {
  const opened = ids.flatMap((id) => {
    const period = periodById(id);
    if (!period || MAIN_PERIODS.includes(id)) return [];
    return [plan.startYear, plan.startYear + 1]
      .map((year) => slotOf(year, period))
      .filter((slot) => fitsSpan(slot, plan))
      .slice(0, 1)
      .map(({ key }) => key);
  });
  return {
    ...plan,
    extraSlots: [...new Set([...plan.extraSlots, ...opened])],
  };
};

/**
 * What the auto-planner should do: place everything that is not locked. Units
 * it added before are not wanted for themselves, so it is free to change them.
 */
export const goalOf = (plan: SavedPlan, catalogue: Catalogue): Goal => {
  const known = ({ code }: { code: string }) => catalogue.units.has(code);
  const placements = plan.placements.filter(known);
  return {
    wanted: [
      ...plan.waiting.filter((code) => catalogue.units.has(code)),
      ...placements
        .filter(({ locked, added }) => !locked && !added)
        .map(({ code }) => code),
    ],
    locked: placements.filter(({ locked }) => locked),
    done: plan.done,
    campuses: plan.campuses,
    limit: plan.limit,
    startYear: plan.startYear,
    years: plan.years,
    midYear: plan.midYear,
    open: [
      ...new Set([
        ...MAIN_PERIODS,
        ...plan.extraSlots
          .map((key) => slotByKey(key)!)
          .filter((slot) => fitsSpan(slot, plan))
          .map(({ period }) => period.id),
      ]),
    ],
  };
};

/** Put the auto-planner's answer on the board */
export const applyAutoPlan = (
  plan: SavedPlan,
  found: Extract<AutoPlan, { status: 'found' }>,
  catalogue: Catalogue
): SavedPlan => {
  const unknown = ({ code }: { code: string }) => !catalogue.units.has(code);
  const locked = plan.placements.filter((item) => item.locked);
  const wanted = [...goalOf(plan, catalogue).wanted];
  const mark = (placement: Placement): PlanPlacement => {
    const lock = locked.findIndex(
      ({ code, slot }) => code === placement.code && slot === placement.slot
    );
    if (lock >= 0) return locked.splice(lock, 1)[0];
    const own = wanted.indexOf(placement.code);
    if (own < 0) return { ...placement, added: true };
    wanted.splice(own, 1);
    return placement;
  };
  return {
    ...plan,
    waiting: plan.waiting.filter((code) => unknown({ code })),
    placements: [
      ...plan.placements.filter(unknown),
      ...found.placements.map(mark),
    ],
  };
};
