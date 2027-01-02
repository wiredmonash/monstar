import { IAssessment, IElective } from '../../unit.schema';
import { Choices } from '../electives.types';
import {
  countOpen,
  electivesAt,
  partsOf,
  thatFit,
  waysBack,
} from './find-electives';

describe('finding electives', () => {
  const unit = (
    unitCode: string,
    more: Partial<IElective> = {}
  ): IElective => ({
    unitCode,
    name: unitCode,
    level: 1,
    creditPoints: 6,
    school: 'Faculty of Arts',
    academicOrg: 'School of Music',
    elective: 'open',
    conditions: [],
    assessments: [],
    offerings: [{ location: 'Clayton', period: 'First semester' }],
    reviewCount: 0,
    ratingCount: 0,
    overallRating: 0,
    score: 0,
    ...more,
  });
  const task = (
    type: string,
    weight: number | null,
    more: Partial<IAssessment> = {}
  ): IAssessment => ({ name: type, type, weight, hurdle: null, ...more });
  const atClayton = (units: IElective[]) =>
    electivesAt(units, 'Clayton', 'semester-1');
  const codes = (electives: { unitCode: string }[]) =>
    electives.map(({ unitCode }) => unitCode);

  it('finds what a campus teaches then, both summer semesters included', () => {
    const units = [
      unit('ats1000'),
      unit('ats2000', {
        offerings: [{ location: 'Clayton', period: 'Summer semester A' }],
      }),
      unit('ats3000', {
        offerings: [
          { location: 'Clayton', period: 'Summer semester B' },
          { location: 'Caulfield', period: 'First semester' },
        ],
      }),
    ];

    expect(codes(atClayton(units))).toEqual(['ats1000']);
    expect(codes(electivesAt(units, 'Clayton', 'summer'))).toEqual([
      'ats2000',
      'ats3000',
    ]);
    expect(codes(electivesAt(units, 'Caulfield', 'semester-1'))).toEqual([
      'ats3000',
    ]);
    expect(electivesAt(units, 'Peninsula', 'winter')).toEqual([]);
  });

  it('counts only the tasks of that campus and semester', () => {
    const offerings = ['First semester, Clayton, On-campus'];
    const elsewhere = ['First semester, Malaysia, On-campus'];
    const [elective] = atClayton([
      unit('dgn1000', {
        assessments: [
          task('examination', 50, { offerings: elsewhere }),
          task('project', 50, { offerings }),
          task('written', 50),
        ],
      }),
    ]);

    expect(elective.tasks.map(({ kind }) => kind)).toEqual([
      'writing',
      'project',
    ]);
    expect(elective.has).toEqual([]);
  });

  it('notes what to know before, and hurdles that no brick can show', () => {
    const [elective] = atClayton([
      unit('sci1000', {
        conditions: ['Beginners only'],
        creditPoints: 12,
        school: 'Office of the DVC Education',
        assessments: [
          task('quiz_test', null, { hurdle: 'Pass this' }),
          task('written', 100),
        ],
      }),
    ]);

    expect(elective.notes).toEqual([
      'Beginners only',
      'Counts as 2 units',
      'Hurdle without marks',
    ]);
    expect(elective.tasks.length).toBe(1);
    expect(elective.has).toEqual(['tests', 'hurdles']);
    expect(elective.faculty).toBe('Rich Experiences');
  });

  it('names the one change that helps when nothing fits', () => {
    const electives = atClayton([
      unit('ats1000', { assessments: [task('examination', 60)] }),
      unit('sci2000', {
        level: 2,
        school: 'Faculty of Science',
        assessments: [task('quiz_test', 60)],
      }),
      unit('sci3000', { school: 'Faculty of Science', elective: 'ask' }),
    ]);
    const ways = (limits: Partial<Choices>) => {
      const all = { without: [], level: [], faculty: [], ...limits };
      expect(countOpen(thatFit(electives, all))).toBe(0);
      return waysBack(electives, all).map(
        ({ label, count }) => `${label}: ${count}`
      );
    };

    expect(ways({ without: ['exams'], faculty: ['Arts'] })).toEqual([
      'Allow exams: 1',
      'Any faculty: 1',
    ]);
    expect(ways({ without: ['tests'], faculty: ['Science'] })).toEqual([
      'Allow tests: 1',
      'Any faculty: 1',
    ]);
    expect(ways({ without: ['exams', 'tests'], level: ['3'] })).toEqual([
      'Start again: 2',
    ]);
  });

  it('sorts by rating, subject or size, the ones to ask about last', () => {
    const electives = atClayton([
      unit('sci1000', {
        academicOrg: 'School of Physics',
        assessments: [task('written', 40), task('project', 60)],
      }),
      unit('ats1000', { elective: 'ask' }),
      unit('ats2000', {
        ratingCount: 1,
        overallRating: 5,
        score: 3.95,
        assessments: [task('written', 100)],
      }),
      unit('ats3000', {
        ratingCount: 6,
        overallRating: 4.5,
        score: 4.2,
        assessments: [task('written', 50), task('project', 50)],
      }),
    ]);
    const parts = (sort: Choices['sort']) =>
      partsOf(electives, sort).map((part) => [
        part.title,
        ...codes(part.electives),
      ]);
    const ask = ['1 more to ask about first', 'ats1000'];

    expect(parts('rating')).toEqual([
      [undefined, 'ats3000', 'ats2000'],
      ['1 without a rating yet', 'sci1000'],
      ask,
    ]);
    expect(parts('subject')).toEqual([
      ['Music', 'ats2000', 'ats3000'],
      ['Physics', 'sci1000'],
      ask,
    ]);
    expect(parts('smallest-tasks')).toEqual([
      [undefined, 'ats3000', 'sci1000', 'ats2000'],
      ask,
    ]);
  });
});
