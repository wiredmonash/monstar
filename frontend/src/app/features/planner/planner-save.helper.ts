import { SaveKind } from '@features/auto-save/auto-save.types';
import { mergeLists } from '@features/auto-save/merge.helper';
import { decodePlan } from './engine/share';
import { SavedEntry, SavedPlans } from './planner.types';

export const MOST_PLANS = 30;
const MOST_NAME = 100;

export const freeName = (name: string, plans: { name: string }[]) => {
  const taken = new Set(plans.map((plan) => plan.name));
  let free = name.slice(0, MOST_NAME);
  for (let i = 2; taken.has(free); i++)
    free = `${name.slice(0, MOST_NAME - 5)} ${i}`;
  return free;
};

const isObject = (raw: unknown): raw is object =>
  typeof raw === 'object' && raw !== null;

const isEntry = (raw: unknown): raw is SavedEntry =>
  isObject(raw) &&
  'id' in raw &&
  typeof raw.id === 'string' &&
  'name' in raw &&
  typeof raw.name === 'string' &&
  raw.name.length > 0 &&
  'text' in raw &&
  typeof raw.text === 'string' &&
  !!decodePlan(raw.text);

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
    if (!isObject(raw) || !('plans' in raw) || !Array.isArray(raw.plans))
      throw new Error('Not plans');
    const plans: SavedEntry[] = [];
    for (const plan of raw.plans) {
      if (!isEntry(plan) || plans.some(({ id }) => id === plan.id))
        throw new Error('Not a plan');
      plans.push({ id: plan.id, name: plan.name, text: plan.text });
    }
    const active =
      'active' in raw && typeof raw.active === 'string' ? raw.active : null;
    return { active: openIn(plans, active), plans };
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
      const other = clashes.includes(item.id) && find(theirs.plans, item.id);
      if (!other) {
        add(item);
        continue;
      }
      const old = find(before, item.id);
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
