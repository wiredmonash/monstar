import type UnitRepository from './unit.repository';

type PageUnit = NonNullable<
  Awaited<ReturnType<typeof UnitRepository.findOneByUnitcode>>
>;

export interface UnitPages {
  indexHtml: string;
  renderUnitPage(unit: PageUnit): string;
  renderElectivesPage(
    units: Awaited<ReturnType<typeof UnitRepository.findElectives>>
  ): string;
}
