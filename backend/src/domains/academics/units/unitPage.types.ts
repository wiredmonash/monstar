import type UnitRepository from './unit.repository';

type PageUnit = NonNullable<
  Awaited<ReturnType<typeof UnitRepository.findForPage>>
>;

export interface UnitPages {
  indexHtml: string;
  renderUnitPage(unit: PageUnit): string;
  renderNotFoundPage(): string;
}
