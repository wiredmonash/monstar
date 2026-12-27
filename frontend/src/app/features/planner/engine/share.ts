import { ELECTIVE } from './catalogue';
import { Slot, slotByKey } from './periods';
import { Placement } from './rules';

export interface PlanPlacement extends Placement {
  locked?: boolean;
  /** The auto-planner put it in, as other units need it */
  added?: boolean;
}

/** The credit points of a three-year degree */
export const DEFAULT_TOTAL = 144;

/** A plan as it is saved and shared */
export interface SavedPlan {
  startYear: number;
  years: number;
  midYear: boolean;
  campuses: string[];
  limit: number;
  /** Credit points of the whole degree */
  total: number;
  /** Units already passed */
  done: string[];
  /** Units not placed yet */
  waiting: string[];
  placements: PlanPlacement[];
  /** Periods shown besides semesters 1 and 2, as slot keys */
  extraSlots: string[];
}

const VERSION = '1';
const LOCK = '!';
const ADDED = '~';
const ELECTIVE_MARK = '*';
/** More than any degree has. A long list would make every check slow. */
const MAX_UNITS = 300;

/** "FIT1045.FIT1047!.MAT1830" becomes "FIT1045.1047!.MAT1830" */
const writeCodes = (codes: Omit<PlanPlacement, 'slot'>[]) => {
  let area = '';
  return codes
    .map(({ code, locked, added }) => {
      let text = ELECTIVE_MARK;
      if (code !== ELECTIVE) {
        text = code.startsWith(area) && area ? code.slice(3) : code;
        area = code.slice(0, 3);
      }
      return text + (locked ? LOCK : '') + (added ? ADDED : '');
    })
    .join('.');
};

const readCodes = (text: string) => {
  let area = '';
  const codes: Omit<PlanPlacement, 'slot'>[] = [];
  for (const part of text.split('.')) {
    const match = /^(?:([A-Z]{3})?(\d{4})|\*)(!?)(~?)$/.exec(part);
    if (!match) {
      // It may have named the area of the codes after it
      area = '';
      continue;
    }
    const marks = {
      ...(match[3] && { locked: true }),
      ...(match[4] && { added: true }),
    };
    if (match[2] === undefined) {
      codes.push({ code: ELECTIVE, ...marks });
      continue;
    }
    area = match[1] ?? area;
    if (area) codes.push({ code: area + match[2], ...marks });
  }
  return codes;
};

/**
 * Write a plan as text for the part of a link after "#", which browsers never
 * send to a server. Readable, about 5 characters a unit.
 */
export const encodePlan = (plan: SavedPlan): string => {
  const fields: [string, string][] = [
    ['v', VERSION],
    ['y', `${plan.startYear}-${plan.years}${plan.midYear ? 'm' : ''}`],
    ['l', String(plan.limit)],
    ['t', plan.total === DEFAULT_TOTAL ? '' : String(plan.total)],
    ['c', plan.campuses.map(encodeURIComponent).join('.')],
    ['d', writeCodes(plan.done.map((code) => ({ code })))],
    ['w', writeCodes(plan.waiting.map((code) => ({ code })))],
    ['x', plan.extraSlots.join('.')],
  ];
  const bySlot = new Map<Slot, PlanPlacement[]>();
  for (const placement of plan.placements)
    bySlot.set(placement.slot, [
      ...(bySlot.get(placement.slot) ?? []),
      placement,
    ]);
  for (const [slot, placements] of bySlot)
    fields.push([slot.key, writeCodes(placements)]);
  return fields
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
};

/** Read a shared plan. Anything malformed is skipped, `undefined` if it is all. */
export const decodePlan = (text: string): SavedPlan | undefined => {
  const fields = new Map(
    text.split('&').map((field) => {
      const split = field.indexOf('=');
      return [field.slice(0, split), field.slice(split + 1)] as const;
    })
  );
  const span = /^(20\d\d)-([1-8])(m?)$/.exec(fields.get('y') ?? '');
  if (fields.get('v') !== VERSION || !span) return undefined;

  const startYear = Number(span[1]);
  const years = Number(span[2]);
  const inside = (slot: Slot) =>
    slot.year >= startYear && slot.year < startYear + years;
  const seen = new Set<string>();
  let count = 0;
  // A unit can only be in one place
  const once = ({ code }: { code: string }) => {
    if (seen.has(code) || count === MAX_UNITS) return false;
    if (code !== ELECTIVE) seen.add(code);
    count++;
    return true;
  };

  const placements: SavedPlan['placements'] = [];
  for (const [key, value] of fields) {
    const slot = slotByKey(key);
    if (!slot || !inside(slot)) continue;
    for (const { code, ...marks } of readCodes(value).filter(once))
      placements.push({ code, slot, ...marks });
  }
  const codes = (key: string) =>
    readCodes(fields.get(key) ?? '')
      .filter(once)
      .map(({ code }) => code);
  const limit = Number(fields.get('l'));
  const total = Number(fields.get('t'));
  return {
    startYear,
    years,
    midYear: span[3] === 'm',
    campuses: (fields.get('c') ?? '')
      .split('.')
      .filter(Boolean)
      .map(safeDecode),
    limit: [6, 12, 18, 24, 30].includes(limit) ? limit : 24,
    total: total % 6 === 0 && total > 0 && total <= 600 ? total : DEFAULT_TOTAL,
    done: codes('d'),
    waiting: codes('w'),
    placements,
    extraSlots: (fields.get('x') ?? '').split('.').filter((key) => {
      const slot = slotByKey(key);
      return !!slot && inside(slot);
    }),
  };
};

const safeDecode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
