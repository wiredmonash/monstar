import { SaveKind } from '@features/auto-save/auto-save.types';
import { mergeLists } from '@features/auto-save/merge.helper';
import { decodePlan } from './engine/share';

export interface SavedEntry {
  id: string;
  name: string;
  text: string;
}

export interface SavedPlans {
  active: string | null;
  plans: SavedEntry[];
}

export const MOST_PLANS = 30;
const MOST_NAME = 100;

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
    typeof id === 'string' &&
    typeof name === 'string' &&
    name.length > 0 &&
    typeof text === 'string' &&
    !!decodePlan(text)
  );
};

const openIn = (plans: SavedEntry[], id?: string | null) =>
  (plans.find((plan) => plan.id === id) ?? plans[0])?.id ?? null;

const changed = <T>(base: T | undefined, mine: T, theirs: T) =>
  mine === theirs || theirs === base
    ? mine
    : mine === base
      ? theirs
      : undefined;

function pairUp(
  base: SavedEntry[],
  { active, plans }: SavedPlans,
  theirs: SavedEntry[]
): SavedPlans {
  const has = (list: SavedEntry[], plan: SavedEntry) =>
    list.some(({ id }) => id === plan.id);
  const left = theirs.filter((plan) => !has(base, plan) && !has(plans, plan));
  const paired = plans.map((plan) => {
    if (has(base, plan) || has(theirs, plan)) return plan;
    const twin = left.findIndex(({ text }) => text === plan.text);
    return twin < 0 ? plan : left.splice(twin, 1)[0];
  });
  const opened = paired[plans.findIndex(({ id }) => id === active)];
  return { active: opened?.id ?? null, plans: paired };
}

export const PLANS: SaveKind<SavedPlans> = {
  name: 'planning',
  read(raw) {
    const { active, plans } = (raw ?? {}) as Partial<SavedPlans>;
    if (!Array.isArray(plans)) throw new Error('Not plans');
    const read: SavedEntry[] = [];
    for (const plan of plans) {
      if (!isEntry(plan) || read.some(({ id }) => id === plan.id))
        throw new Error('Not a plan');
      read.push({ id: plan.id, name: plan.name, text: plan.text });
    }
    return { active: openIn(read, active), plans: read };
  },
  merge(base, mine, theirs) {
    const before = base?.plans ?? [];
    const ours = pairUp(before, mine, theirs.plans);
    const { items, clashes } = mergeLists({
      base: before,
      mine: ours.plans,
      theirs: theirs.plans,
      keyOf: ({ id }) => id,
    });
    const find = (from: SavedEntry[], id: string) =>
      from.find((plan) => plan.id === id);
    const plans: SavedEntry[] = [];
    const add = (plan: SavedEntry) =>
      plans.push({ ...plan, name: freeName(plan.name, plans) });
    const copies: SavedEntry[] = [];
    for (const item of items) {
      if (!clashes.includes(item.id)) {
        add(item);
        continue;
      }
      const old = find(before, item.id);
      const other = find(theirs.plans, item.id)!;
      const name = changed(old?.name, item.name, other.name);
      const text = changed(old?.text, item.text, other.text);
      add({ id: item.id, name: name ?? item.name, text: text ?? item.text });
      if (text === undefined)
        copies.push({ ...other, id: crypto.randomUUID() });
    }
    copies.forEach(add);

    const active =
      changed(base?.active ?? null, ours.active, theirs.active) ?? ours.active;
    return { data: { active: openIn(plans, active), plans }, clashes: [] };
  },
};
