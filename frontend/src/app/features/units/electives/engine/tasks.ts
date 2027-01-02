import { IAssessment } from '../../unit.schema';
import { Task, TaskKind } from '../electives.types';

export const KINDS: { kind: TaskKind; label: string }[] = [
  { kind: 'exam', label: 'Exams' },
  { kind: 'test', label: 'Tests' },
  { kind: 'writing', label: 'Writing' },
  { kind: 'project', label: 'Projects' },
  { kind: 'presenting', label: 'Presenting' },
  { kind: 'exercise', label: 'Exercises' },
];

const QUIZ = /\bquiz(zes)?\b/i;
const EXAM = /(\b|_)exam(s|inations?)?\b/i;
const TEST = /\btests?\b(?! your)/i;
const PRESENTING = /present|pitch|\boral\b|interview|perform|debate/i;
const WRITING =
  /essay|reflect|writ|report|bibliograph|case study|journal|critique/i;

const KIND_OF_TYPE: Partial<Record<string, TaskKind>> = {
  quiz_test: 'test',
  written: 'writing',
  report: 'writing',
  assignment: 'writing',
  research_assignment: 'writing',
  project: 'project',
  portfolio: 'project',
  folio: 'project',
  artefact: 'project',
  presentation: 'presenting',
  performance: 'presenting',
};

const kindOf = ({ type, name }: IAssessment): TaskKind => {
  if (QUIZ.test(name)) return 'test';
  if (EXAM.test(`${type} ${name}`)) return 'exam';
  if (type === 'quiz_test' || TEST.test(name)) return 'test';
  if (PRESENTING.test(name)) return 'presenting';
  if (WRITING.test(name)) return 'writing';
  return KIND_OF_TYPE[type] ?? 'exercise';
};

const SHORTER: [RegExp, string][] = [
  [/^Assignment \d+\s*:\s*/i, ''],
  [/^.*\binteractive oral assessment.*$/i, 'Oral assessment'],
  [/\s*\(.*$/, ''],
  [/\/s\b/g, 's'],
  [/^Oral test\s*\/\s*assessment$/i, 'Oral test'],
  [/^Quiz\/Quizzes$/i, 'Quizzes'],
  [/^Quiz \/ Test$/i, 'Test'],
  [/^In[ -]+class\b/i, 'In-class'],
];

const shortName = (name: string) => {
  const short = SHORTER.reduce(
    (text, [long, shorter]) => text.replace(long, shorter),
    name.trim()
  );
  const isSentence = /\s[a-z]{4}/.test(short);
  return isSentence
    ? short
    : short.replace(/[\s-][A-Z](?=[a-z])/g, (start) => start.toLowerCase());
};

export const taskFrom = (assessment: IAssessment): Task => ({
  kind: kindOf(assessment),
  name: shortName(assessment.name),
  weight: assessment.weight ?? 0,
  hurdle: !!assessment.hurdle,
});

const placeOf = (task: Task) =>
  KINDS.findIndex(({ kind }) => kind === task.kind);

export const inOrder = (a: Task, b: Task) =>
  placeOf(a) - placeOf(b) || b.weight - a.weight;
