import type { Hurdle } from './assessments.types';
import { checkHurdles, findHurdles, readAssessments } from './findHurdles';

const unit = readAssessments({
  handbook_year: 2026,
  assessment_summary:
    '<p>You must achieve at least 45% in total for in-semester assessments. If not, you will receive a maximum mark of 45% for the unit. A second attempt is capped at 50%.</p>',
  assessments: [
    {
      name: '3 - Examination',
      title: 'Final exam',
      weight: '50',
      offerings: '',
      hurdle: 'threshold',
      hurdle_text: '<p>The exam is a hurdle.\u00a0</p>',
    },
    {
      name: '1 - Project',
      title: null,
      weight: '37.5',
      offerings:
        '<ul><li>First semester, Clayton</li><li>First semester, Malaysia</li></ul>',
      hurdle: 'threshold',
      hurdle_text: '<p>Part of the in-semester hurdle.</p>',
    },
    {
      name: '2 - Quiz / Test',
      title: 'Quizzes',
      weight: '12.5',
      offerings: null,
      hurdle: null,
      hurdle_text: null,
    },
  ],
});
const inSemester: Hurdle = {
  assessments: [0],
  minimum: 45,
  quote: 'at least 45% in total for in-semester assessments',
};

describe('findHurdles', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('reads the assessments in order and flags every hurdle', () => {
    expect(unit.assessments).toEqual([
      {
        name: 'Project',
        weight: 37.5,
        offerings: ['First semester, Clayton', 'First semester, Malaysia'],
        hurdle: 'threshold',
      },
      { name: 'Quizzes', weight: 12.5, offerings: [], hurdle: null },
      { name: 'Final exam', weight: 50, offerings: [], hurdle: 'threshold' },
    ]);
    expect(unit.review).toEqual([0, 2]);
  });

  it('leaves a hurdle without a stated minimum for a person', () => {
    const checked = checkHurdles(unit, [inSemester]);

    expect(checked.hurdles).toEqual([inSemester]);
    expect(checked.review).toEqual([2]);
  });

  it.each([
    ['words that are not in the handbook', { quote: 'at least 45% overall' }],
    ['a minimum the quote does not state', { minimum: 50 }],
    ['part of a number in the quote', { minimum: 5 }],
    ['the mark after failing', { quote: 'a maximum mark of 45%' }],
    ['a cap on a second attempt', { minimum: 50, quote: 'at 50%' }],
    ['an assessment that is not a hurdle', { assessments: [1] }],
    ['an assessment that does not exist', { assessments: [7] }],
  ])('refuses %s', (_, wrong) => {
    const checked = checkHurdles(unit, [{ ...inSemester, ...wrong }]);

    expect(checked.hurdles).toEqual([]);
    expect(checked.review).toEqual([0, 2]);
  });

  it('flags a whole unit when the answer leaves it out', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test');
    vi.stubEnv('GEMINI_MODEL', 'test');
    const answer = [{ code: 'FIT0001', hurdles: [inSemester] }];
    vi.stubGlobal('fetch', async () =>
      Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(answer) }] } },
        ],
      })
    );

    const found = await findHurdles({ FIT0001: unit, FIT0002: unit });

    expect(found.FIT0001.review).toEqual([2]);
    expect(found.FIT0002.review).toEqual([0, 2]);
  });
});
