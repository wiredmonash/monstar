import { IUnit } from '@features/units/unit.schema';
import { knownNumber } from './engine/grade-record';
import { FoundUnit } from './unit-search/unit-search.types';

export const levelOf = (code: string) => knownNumber(Number(code[3]), 0, 9);

export const foundUnit = ({
  unitCode,
  name,
  creditPoints,
}: Pick<IUnit, 'unitCode' | 'name' | 'creditPoints'>): FoundUnit => ({
  code: unitCode.toUpperCase(),
  name: name ?? '',
  level: levelOf(unitCode),
  creditPoints: knownNumber(creditPoints, 0, 96),
});
