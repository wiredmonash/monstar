import { mergeLists } from '@features/saves/merge';
import { SaveKind } from '@features/saves/save-kind';
import { decodePlan } from './engine/share';

/** One plan as it is saved: `text` is what `encodePlan` writes */
export interface SavedEntry {
  id: number;
  name: string;
  text: string;
}

/** The student's plans, and the id of the one they have open */
export interface SavedPlans {
  active: number;
  plans: SavedEntry[];
}

/** The most plans the server takes, and the longest name */
export const MOST_PLANS = 30;
const MOST_NAME = 100;
const MOST_ID = 1e9;

export const nextId = (plans: { id: number }[]) =>
  plans.reduce((most, { id }) => Math.max(most, id), -1) + 1;

/** "My plan" becomes "My plan 2" next to another "My plan" */
export const freeName = (name: string, plans: { name: string }[]) => {
  const taken = new Set(plans.map((plan) => plan.name));
  let free = name.slice(0, MOST_NAME);
  for (let i = 2; taken.has(free); i++)
    free = `${name.slice(0, MOST_NAME - 5)} ${i}`;
  return free;
};

const isEntry = (raw: unknown): raw is SavedEntry => {
  const { id, name, text } = (raw ?? {}) as Partial<SavedEntry>;
  return (
    Number.isInteger(id) &&
    id! >= 0 &&
    id! <= MOST_ID &&
    typeof name === 'string' &&
    name.length > 0 &&
    typeof text === 'string' &&
    !!decodePlan(text)
  );
};

const readPlans = (raw: unknown, repair: boolean): SavedPlans => {
  const { active, plans } = (raw ?? {}) as Partial<SavedPlans>;
  if (!Array.isArray(plans)) throw new Error('Not plans');
  const read: SavedEntry[] = [];
  for (const plan of plans) {
    const fine = isEntry(plan) && !read.some(({ id }) => id === plan.id);
    if (fine) read.push({ id: plan.id, name: plan.name, text: plan.text });
    else if (!repair) throw new Error('Not a plan');
  }
  return {
    active: read.some(({ id }) => id === active) ? active! : (read[0]?.id ?? 0),
    plans: read,
  };
};

/** Nothing in it that the student put there */
const isBlank = ({ text }: SavedEntry) => {
  const plan = decodePlan(text);
  return (
    !!plan &&
    !plan.done.length &&
    !plan.waiting.length &&
    !plan.placements.length
  );
};

/** What one side made of a value, or undefined if both changed it */
const changed = <T>(base: T | undefined, mine: T, theirs: T) =>
  mine === theirs || theirs === base
    ? mine
    : mine === base
      ? theirs
      : undefined;

/**
 * How plans are saved, and merged when two devices differ. A plan that both
 * changed is kept twice, so the student never has to pick one.
 */
export const PLANS: SaveKind<SavedPlans> = {
  name: 'plans',
  browserKey: 'monstar.planner',
  empty: { active: 0, plans: [] },
  isEmpty: ({ plans }) => plans.every(isBlank),
  read: (raw) => readPlans(raw, false),
  repair: (raw) => readPlans(raw, true),
  merge(base, mine, theirs) {
    const plans: SavedEntry[] = [];
    /** Add a plan next to the others, which may have its id and name */
    const addCopy = (plan: SavedEntry) => {
      const id = nextId([
        ...(base?.plans ?? []),
        ...mine.plans,
        ...theirs.plans,
        ...plans,
      ]);
      plans.push({ id, name: freeName(plan.name, plans), text: plan.text });
      return id;
    };

    if (!base) {
      // Ids were given out apart, so only the text tells plans from others
      plans.push(...theirs.plans);
      let { active } = theirs;
      const matched = new Set<number>();
      for (const plan of mine.plans) {
        if (isBlank(plan)) continue;
        const known = theirs.plans.find(
          ({ id, text }) => text === plan.text && !matched.has(id)
        );
        if (known) matched.add(known.id);
        const id = known?.id ?? addCopy(plan);
        // The student goes on with the plan they had open
        if (plan.id === mine.active) active = id;
      }
      return { data: { active, plans }, clashes: [] };
    }

    const { items, clashes } = mergeLists({
      base: base.plans,
      mine: mine.plans,
      theirs: theirs.plans,
      keyOf: ({ id }) => String(id),
    });
    const find = (from: SavedPlans, id: number) =>
      from.plans.find((plan) => plan.id === id);
    const copies: SavedEntry[] = [];
    for (const item of items) {
      if (!clashes.includes(String(item.id))) {
        plans.push(item);
        continue;
      }
      const old = find(base, item.id);
      const other = find(theirs, item.id)!;
      const name = changed(old?.name, item.name, other.name);
      const text = changed(old?.text, item.text, other.text);
      plans.push({
        id: item.id,
        name: name ?? item.name,
        text: text ?? item.text,
      });
      if (text === undefined) copies.push(other);
    }
    copies.forEach(addCopy);

    const active =
      changed(base.active, mine.active, theirs.active) ?? mine.active;
    return {
      data: {
        active: plans.some(({ id }) => id === active)
          ? active
          : (plans[0]?.id ?? 0),
        plans,
      },
      clashes: [],
    };
  },
};
