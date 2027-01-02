import { inOrder, taskFrom } from './tasks';

describe('taskFrom', () => {
  for (const [type, name, kind, shown] of [
    ['examination', 'Test', 'exam', 'Test'],
    ['quiz_test', 'Oral Exam', 'exam', 'Oral exam'],
    ['project', 'Final folio examination', 'exam', 'Final folio examination'],
    ['quiz_test', 'Exam Preparation Quiz', 'test', 'Exam preparation quiz'],
    ['exercise', 'Weekly quizzes', 'test', 'Weekly quizzes'],
    ['quiz_test', 'Name In-Class Test/s', 'test', 'Name in-class tests'],
    ['demonstration', 'Oral test /Assessment', 'test', 'Oral test'],
    ['written', 'Test your strategy', 'writing', 'Test your strategy'],
    [
      'demonstration',
      'Interactive Oral Assessment (IOA)',
      'presenting',
      'Oral assessment',
    ],
    ['written', 'Pitch Deck', 'presenting', 'Pitch deck'],
    ['artefact', 'Visual Essay', 'writing', 'Visual essay'],
    ['artefact', 'Media Task', 'project', 'Media task'],
    ['fieldwork', 'In class activity', 'exercise', 'In-class activity'],
  ] as const)
    it(`reads the ${type} "${name}" as ${kind}`, () => {
      expect(taskFrom({ type, name, weight: 20, hurdle: null })).toEqual({
        kind,
        name: shown,
        weight: 20,
        hurdle: false,
      });
    });

  it('puts exams first, and the biggest task of a kind before the others', () => {
    const tasks = [
      { type: 'exercise', name: 'Labs', weight: 60, hurdle: null },
      { type: 'written', name: 'Plan', weight: 5, hurdle: null },
      { type: 'written', name: 'Essay', weight: 10, hurdle: null },
      { type: 'examination', name: 'Exam', weight: 25, hurdle: null },
    ];
    expect(
      tasks
        .map(taskFrom)
        .sort(inOrder)
        .map(({ name }) => name)
    ).toEqual(['Exam', 'Essay', 'Plan', 'Labs']);
  });
});
