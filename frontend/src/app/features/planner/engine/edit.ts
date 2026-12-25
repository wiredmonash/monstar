import { AutoPlan, Goal } from './auto-plan';
import { Catalogue, ELECTIVE } from './catalogue';
import {
  byTime,
  isAfterMidYear,
  periodById,
  Slot,
  slotByKey,
  slotOf,
} from './periods';
import { Placement } from './rules';
import { SavedPlan } from './share';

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
): SavedPlan =>
  item.place === place || !isCurrent(plan, item)
    ? plan
    : addUnit(removeItem(plan, item), item.code, place);

/** Remove a unit, or every elective, except from what is passed */
export const dropUnit = (plan: SavedPlan, dropped: string): SavedPlan => ({
  ...plan,
  waiting: plan.waiting.filter((code) => code !== dropped),
  placements: plan.placements.filter(({ code }) => code !== dropped),
});

export const toggleLock = (plan: SavedPlan, item: Item): SavedPlan => ({
  ...plan,
  placements: plan.placements.map(({ code, slot, locked }, index) =>
    index === item.index && !locked
      ? { code, slot, locked: true }
      : index === item.index || !locked
        ? { code, slot }
        : { code, slot, locked }
  ),
});

type Span = Pick<SavedPlan, 'startYear' | 'years' | 'midYear'>;

const fitsSpan = (slot: Slot, { startYear, years, midYear }: Span) =>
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
  for (const key of plan.extraSlots) slots.add(slotByKey(key)!);
  for (const { slot } of plan.placements) slots.add(slot);
  return [...slots].sort(byTime);
};

/** What the auto-planner should do: place everything that is not locked */
export const goalOf = (plan: SavedPlan, catalogue: Catalogue): Goal => {
  const known = ({ code }: { code: string }) => catalogue.units.has(code);
  const placements = plan.placements.filter(known);
  return {
    wanted: [
      ...plan.waiting.filter((code) => catalogue.units.has(code)),
      ...placements.filter(({ locked }) => !locked).map(({ code }) => code),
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
        ...plan.extraSlots.map((key) => slotByKey(key)!.period.id),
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
  const isLocked = ({ code, slot }: Placement) => {
    const index = locked.findIndex(
      (item) => item.code === code && item.slot === slot
    );
    if (index >= 0) locked.splice(index, 1);
    return index >= 0;
  };
  return {
    ...plan,
    waiting: plan.waiting.filter((code) => unknown({ code })),
    placements: [
      ...plan.placements.filter(unknown),
      ...found.placements.map((placement) =>
        isLocked(placement) ? { ...placement, locked: true } : placement
      ),
    ],
  };
};
