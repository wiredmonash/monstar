import { IUnitDeeplyPopulated } from '../../unit.schema';
import { AiOverviewComponent } from './ai-overview.component';

describe('AiOverviewComponent short date', () => {
  const shortDate = (generatedAt: Date) => {
    const component = new AiOverviewComponent();
    component.unit = { aiOverview: { generatedAt } } as IUnitDeeplyPopulated;
    return component.getFormattedDate('short');
  };

  it('shows the day of the month and a two-digit month', () => {
    expect(shortDate(new Date(2026, 11, 16))).toBe('16/12/2026');
  });

  it('pads single digits', () => {
    expect(shortDate(new Date(2026, 6, 3))).toBe('03/07/2026');
  });
});
