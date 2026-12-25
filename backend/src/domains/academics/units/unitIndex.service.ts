import UnitRepository from './unit.repository';

/**
 * What the unit list needs to search, filter and sort every unit in the
 * browser: public handbook fields here, ratings and review counts in the live
 * part. Neither holds a review or anything about a person.
 *
 * Columns instead of one object per unit, and each distinct set of offerings
 * once, which makes the compressed size a third smaller.
 */
class UnitIndexService {
  /**
   * The handbook part, which changes when the handbook is synced. Units are in
   * `_id` order, the order the list endpoint puts equal units in.
   */
  static fetchIndex = async () => {
    const units = await UnitRepository.findAllForIndex();

    const ids = () => {
      const seen = new Map<string, number>();
      const idOf = (value: string) => {
        if (!seen.has(value)) seen.set(value, seen.size);
        return seen.get(value)!;
      };
      return { idOf, values: () => [...seen.keys()] };
    };
    const schools = ids();
    const periods = ids();
    const locations = ids();
    const offerings = ids();

    // Each set is [period, location, period, location, ...], or null, which the
    // list treats as "no offerings"
    const offeringsOf = (unit: (typeof units)[number]) =>
      unit.offerings
        ? [
            ...new Set(
              unit.offerings.map(
                (o) => `${periods.idOf(o.period)},${locations.idOf(o.location)}`
              )
            ),
          ].flatMap((pair) => pair.split(',').map(Number))
        : null;

    const columns = {
      codes: units.map((unit) => unit.unitCode),
      names: units.map((unit) => unit.name),
      levels: units.map((unit) => unit.level),
      school: units.map((unit) => schools.idOf(unit.school)),
      offering: units.map((unit) =>
        offerings.idOf(JSON.stringify(offeringsOf(unit)))
      ),
      years: units.map((unit) => unit.handbookYear ?? 0),
      discontinued: units.flatMap((unit, i) => (unit.discontinued ? [i] : [])),
    };

    return {
      schools: schools.values(),
      periods: periods.values(),
      locations: locations.values(),
      offerings: offerings
        .values()
        .map((set) => JSON.parse(set) as number[] | null),
      ...columns,
    };
  };

  /**
   * The part reviews change: `{ code: [review count, average, tags] }`, only for
   * units that have any of the three.
   */
  static fetchLive = async () => {
    const units = await UnitRepository.findAllLive();
    return Object.fromEntries(
      units.map((unit) => [
        unit.unitCode,
        [unit.reviewCount, unit.avgOverallRating, unit.tags ?? []],
      ])
    ) as Record<string, [number, number, string[]]>;
  };
}

export default UnitIndexService;
