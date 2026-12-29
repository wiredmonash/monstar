import { ELECTIVE } from './catalogue';
import { Slot, slotByKey } from './periods';
import { Placement } from './rules';

export interface SavedPlan {
  startYear: number;
  years: number;
  midYear: boolean;
  campuses: string[];
  limit: number;
  done: string[];
  waiting: string[];
  placements: (Placement & { locked?: boolean })[];
  extraSlots: string[];
}

const VERSION = '1';
const LOCK = '!';
const ELECTIVE_MARK = '*';
const MAX_UNITS = 300;

const writeCodes = (codes: { code: string; locked?: boolean }[]) => {
  let area = '';
  return codes
    .map(({ code, locked }) => {
      let text = ELECTIVE_MARK;
      if (code !== ELECTIVE) {
        text = code.startsWith(area) && area ? code.slice(3) : code;
        area = code.slice(0, 3);
      }
      return text + (locked ? LOCK : '');
    })
    .join('.');
};

const readCodes = (text: string) => {
  let area = '';
  const codes: { code: string; locked: boolean }[] = [];
  for (const part of text.split('.')) {
    const match = /^(?:([A-Z]{3})?(\d{4})|\*)(!?)$/.exec(part);
    if (!match) {
      area = '';
      continue;
    }
    const locked = match[3] === LOCK;
    if (match[2] === undefined) {
      codes.push({ code: ELECTIVE, locked });
      continue;
    }
    area = match[1] ?? area;
    if (area) codes.push({ code: area + match[2], locked });
  }
  return codes;
};

export const encodePlan = (plan: SavedPlan): string => {
  const fields: [string, string][] = [
    ['v', VERSION],
    ['y', `${plan.startYear}-${plan.years}${plan.midYear ? 'm' : ''}`],
    ['l', String(plan.limit)],
    ['c', plan.campuses.map(encodeURIComponent).join('.')],
    ['d', writeCodes(plan.done.map((code) => ({ code })))],
    ['w', writeCodes(plan.waiting.map((code) => ({ code })))],
    ['x', plan.extraSlots.join('.')],
  ];
  const bySlot = new Map<Slot, Placement[]>();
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
    for (const { code, locked } of readCodes(value).filter(once))
      placements.push(locked ? { code, slot, locked } : { code, slot });
  }
  const codes = (key: string) =>
    readCodes(fields.get(key) ?? '')
      .filter(once)
      .map(({ code }) => code);
  const limit = Number(fields.get('l'));
  return {
    startYear,
    years,
    midYear: span[3] === 'm',
    campuses: (fields.get('c') ?? '')
      .split('.')
      .filter(Boolean)
      .map(safeDecode),
    limit: [6, 12, 18, 24, 30].includes(limit) ? limit : 24,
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
