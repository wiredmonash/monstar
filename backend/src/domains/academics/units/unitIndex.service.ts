import UnitRepository from './unit.repository';

/**
 * Every unit, for the unit list to search in the browser. Nothing here may be
 * about a person: the CDN keeps one copy for everyone.
 *
 * Columns and lookup tables compress better than one object per unit.
 */
class UnitIndexService {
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

    // [period, location, period, location, ...], or null for no offerings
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
