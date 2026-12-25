import type { IUnitCardEnum } from '../enums';
import type { FilterData } from '../unit.model';
import type { UnitCardData } from '../unit.schema';

// Only types above: the backend's parity test imports this file as it is.

/** `GET /units/index`: one entry per unit in each column, in `_id` order. */
export interface IndexColumns {
  codes: string[];
  names: string[];
  levels: number[];
  /** Position in `schools` */
  school: number[];
  /** Position in `offerings` */
  offering: number[];
  years: number[];
  /** Positions of the units that left the handbook */
  discontinued: number[];

  schools: string[];
  periods: string[];
  locations: string[];
  /** Period and location positions in turn, null for no offerings */
  offerings: (number[] | null)[];
}

/** `GET /units/live`: review count, average and tags, for units with any. */
export type LiveUnits = Record<string, [number, number, IUnitCardEnum[]]>;

export interface FoundUnits {
  units: UnitCardData[];
  total: number;
  /** No unit holds the search as typed, so these are the nearest ones */
  close: boolean;
}

const NO_MATCH = 255;

/**
 * Every unit, searched in the browser the way `GET /units/filter` does it.
 * When nothing holds the search as typed, it also finds units whose name or
 * code has a word near each typed word.
 */
export class UnitIndex {
  private live: LiveUnits = {};
  private orders = new Map<string, number[]>();
  private cards: UnitCardData[] = [];
  // Scrolling asks the same question again, for more of the answer
  private last?: { question: string; found: number[]; close: boolean };
  private text: string[];
  private schoolOf: Map<string, number>;
  private words?: { all: string[]; of: number[][] };

  constructor(private data: IndexColumns) {
    // No typed search holds a line break, so none can match across the two
    this.text = data.codes.map(
      (code, i) => `${code}\n${data.names[i].toLowerCase()}`
    );
    this.schoolOf = new Map(data.schools.map((name, i) => [name, i]));
  }

  setLive(live: LiveUnits) {
    this.live = live;
    this.orders.clear();
    this.cards = [];
    this.last = undefined;
  }

  find(filters: FilterData): FoundUnits {
    const question = JSON.stringify({ ...filters, offset: 0, limit: 0 });
    if (this.last?.question !== question)
      this.last = { question, ...this.findAll(filters) };
    const { found, close } = this.last;
    return {
      units: found
        .slice(filters.offset, filters.offset + filters.limit)
        .map((i) => (this.cards[i] ??= this.card(i))),
      total: found.length,
      close,
    };
  }

  private findAll(filters: FilterData) {
    const typed = filters.search.toLowerCase();
    let order = this.order(filters.sort);
    let close = false;

    if (typed) {
      const hits = order.filter((i) => this.text[i].includes(typed));
      if (hits.length || !typed.trim()) order = hits;
      else ({ order, close } = this.nearest(typed, order));
    }

    return { found: order.filter(this.filter(filters)), close };
  }

  /** All units in the order of a sort, equal ones in `_id` order. */
  private order(sort: string): number[] {
    const known = this.orders.get(sort);
    if (known) return known;

    const { codes } = this.data;
    const reviews = codes.map((code) => this.live[code]?.[0] ?? 0);
    const rating = codes.map((code) => this.live[code]?.[1] ?? 0);
    // Units without reviews come last, whichever way ratings are sorted
    const reviewedFirst = (a: number, b: number) =>
      Number(reviews[b] > 0) - Number(reviews[a] > 0);
    const order = codes.map((_, i) => i);
    switch (sort) {
      case 'Most Reviews':
        order.sort((a, b) => reviews[b] - reviews[a]);
        break;
      case 'Highest Overall':
        order.sort((a, b) => reviewedFirst(a, b) || rating[b] - rating[a]);
        break;
      case 'Lowest Overall':
        order.sort((a, b) => reviewedFirst(a, b) || rating[a] - rating[b]);
        break;
      default:
        order.sort((a, b) => (codes[a] < codes[b] ? -1 : 1));
    }
    this.orders.set(sort, order);
    return order;
  }

  private filter(f: FilterData): (unit: number) => boolean {
    const { data, live } = this;
    const schools = f.selectedFaculties.map((name) =>
      this.schoolOf.get(`Faculty of ${name}`)
    );
    const levels = (f.selectedLevels ?? []).map(Number);
    const semesters = f.selectedSemesters;
    const campuses = f.selectedCampuses;
    // Semester and campus must hold for the same offering
    const offered = data.offerings.map((set) => {
      if (!semesters.length && !campuses.length)
        return !f.hideNoOfferings || set !== null;
      for (let i = 0; set && i < set.length; i += 2) {
        if (
          (!semesters.length || semesters.includes(data.periods[set[i]])) &&
          (!campuses.length || campuses.includes(data.locations[set[i + 1]]))
        )
          return true;
      }
      return false;
    });

    return (i) => {
      const reviews = live[data.codes[i]]?.[0] ?? 0;
      return (
        offered[data.offering[i]] &&
        (!schools.length || schools.includes(data.school[i])) &&
        (!levels.length || levels.includes(data.levels[i])) &&
        // The backend lets "no reviews" win when both are asked for
        (f.showUnreviewed ? !reviews : !f.showReviewed || reviews > 0)
      );
    };
  }

  /** Takes a while the first time, so it is better done before it is needed. */
  prepareTypos() {
    return (this.words ??= this.splitWords());
  }

  /** The units with the fewest typos between them and the search. */
  private nearest(typed: string, order: number[]) {
    const { all, of } = this.prepareTypos();
    const tokens = typed.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (!tokens.length) return { order: [], close: false };

    const typosTo = tokens.map((token) =>
      all.map((word) => typos(token, word))
    );
    const cost = of.map((words) => {
      let sum = 0;
      for (const typosOf of typosTo) {
        let least = NO_MATCH;
        for (const word of words) least = Math.min(least, typosOf[word]);
        if (least === NO_MATCH) return NO_MATCH;
        sum += least;
      }
      return sum;
    });
    const least = cost.reduce((a, b) => Math.min(a, b), NO_MATCH);
    return {
      order: least === NO_MATCH ? [] : order.filter((i) => cost[i] === least),
      close: least > 0 && least < NO_MATCH,
    };
  }

  /** Every distinct word once, and which of them each unit has. */
  private splitWords() {
    const ids = new Map<string, number>();
    const of = this.text.map((text, i) => {
      const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      // "2004" finds fit2004
      words.push(this.data.codes[i].slice(3));
      return words.map((word) => {
        if (!ids.has(word)) ids.set(word, ids.size);
        return ids.get(word)!;
      });
    });
    return { all: [...ids.keys()], of };
  }

  private card(i: number): UnitCardData {
    const { data } = this;
    const code = data.codes[i];
    const [reviews, rating, tags] = this.live[code] ?? [0, 0, []];
    const set = data.offerings[data.offering[i]] ?? [];
    const offerings = [];
    for (let j = 0; j < set.length; j += 2)
      offerings.push({
        period: data.periods[set[j]],
        location: data.locations[set[j + 1]],
      });
    return {
      unitCode: code,
      name: data.names[i],
      avgOverallRating: rating,
      // The card only counts them
      reviews: Array(reviews).fill(''),
      tags,
      offerings,
      handbookYear: data.years[i] || undefined,
      discontinued: data.discontinued.includes(i),
    };
  }
}

/**
 * Typos between a typed word and the start of a word, NO_MATCH when there are
 * too many. A typo is a letter missing, added, wrong or swapped with the next.
 * Short words and numbers must be right: one digit off is another unit.
 */
export function typos(typed: string, word: string): number {
  if (word.startsWith(typed)) return 0;
  const allowed =
    typed.length < 4 || /\d/.test(typed) ? 0 : typed.length < 8 ? 1 : 2;
  if (!allowed || word.length < typed.length - allowed) return NO_MATCH;

  // Edit distance, one row per typed letter, only near the diagonal
  const width = Math.min(word.length, typed.length + allowed);
  let before: number[] = [];
  let above = Array.from({ length: width + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const row: number[] = Array(width + 1).fill(NO_MATCH);
    if (i <= allowed) row[0] = i;
    let least = row[0];
    const to = Math.min(width, i + allowed);
    for (let j = Math.max(1, i - allowed); j <= to; j++) {
      let cost = Math.min(
        above[j - 1] + Number(typed[i - 1] !== word[j - 1]),
        above[j] + 1,
        row[j - 1] + 1
      );
      if (
        i > 1 &&
        j > 1 &&
        typed[i - 1] === word[j - 2] &&
        typed[i - 2] === word[j - 1]
      )
        cost = Math.min(cost, before[j - 2] + 1);
      row[j] = cost;
      least = Math.min(least, cost);
    }
    if (least > allowed) return NO_MATCH;
    before = above;
    above = row;
  }
  // Any end will do, so that a half-typed word finds the whole one
  const least = Math.min(...above);
  return least <= allowed ? least : NO_MATCH;
}
