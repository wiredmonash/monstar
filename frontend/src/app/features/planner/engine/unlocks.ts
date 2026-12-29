import { countsTowards, ELECTIVE } from './catalogue';
import { Catalogue, Group, Unit } from './catalogue.types';

export const unlocks = (
  code: string,
  planned: ReadonlySet<string>,
  catalogue: Catalogue
) => {
  const have = new Set([...planned, code]);
  const met = (group: Group, codes: ReadonlySet<string>) => {
    let count = 0;
    for (const other of codes) if (countsTowards(other, group)) count++;
    return count >= group.need && !group.loosened;
  };
  const ready: Unit[] = [];
  const partly: Unit[] = [];
  for (const unit of catalogue.units.values()) {
    if (unit.gone || unit.code === ELECTIVE || have.has(unit.code)) continue;
    if (!unit.prerequisites.some((group) => countsTowards(code, group)))
      continue;
    const open = unit.prerequisites.every((group) => met(group, have));
    (open ? ready : partly).push(unit);
  }
  return { ready, partly };
};
