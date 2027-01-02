import { INewUnit } from '../../unit.schema';
import { postersOf, titleSize } from './posters';

describe('The posters of new units', () => {
  const unit = (unitCode: string, school: string): INewUnit => ({
    unitCode,
    name: `Unit ${unitCode}`,
    level: Number(unitCode[3]),
    school,
    newIn: 2027,
    offerings: [
      { location: 'Caulfield', period: 'Winter semester' },
      { location: 'Clayton', period: 'Second semester' },
      { location: 'Malaysia', period: 'Second semester' },
    ],
  });

  it('show one unit of each faculty, before one for postgraduates', () => {
    const posters = postersOf([
      unit('ats5000', 'Faculty of Arts'),
      unit('ats2000', 'Faculty of Arts'),
      unit('ats5001', 'Faculty of Arts'),
      unit('edf5000', 'Faculty of Education'),
    ]);

    expect(posters.map(({ unitCode }) => unitCode).sort()).toEqual([
      'ats2000',
      'edf5000',
    ]);
    expect(posters[0].when).toBe('Semester 2');
    expect(posters[0].where).toBe('Clayton, Malaysia');
  });

  it('name the time of a unit that runs in neither semester', () => {
    const [poster] = postersOf([
      {
        ...unit('nut3009', 'Faculty of Science'),
        offerings: [{ location: 'Prato', period: 'Winter semester' }],
      },
    ]);

    expect([poster.when, poster.where]).toEqual(['Winter semester', 'Prato']);
  });

  it('write long names and long words smaller', () => {
    const short = titleSize('Dinosaurs');

    expect(titleSize('Telecommunications')).toBeLessThan(short);
    expect(
      titleSize('Genetics and nutritional immunology for health workers')
    ).toBeLessThan(short);
  });
});
