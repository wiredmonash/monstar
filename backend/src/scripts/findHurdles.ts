import { getGeminiClient } from '@infrastructure/ai/gemini';

import type {
  Hurdle,
  HurdleAnswer,
  ScrapedUnit,
  UnitAssessments,
} from './assessments.types';

const PROMPT = `Find the hurdles in these Monash University units. A hurdle is a minimum mark a student must reach in one assessment, or in several assessments together, to pass the unit.

Each unit has numbered assessments and the handbook's own rules. For every hurdle whose minimum the rules state as a percentage, give:
- assessments: the numbers of the assessments it covers. List several only when their marks are added together for one minimum.
- minimum: the percentage.
- quote: the exact words from the rules that state the minimum, copied character for character, including the percentage.

These are not hurdles: the overall mark needed to pass the unit, a maximum mark after failing, and a cap on a second attempt.
Never guess a minimum. If the rules do not state one, leave the hurdle out.

Units:
`;

const ANSWER_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    required: ['code', 'hurdles'],
    properties: {
      code: { type: 'string' },
      hurdles: {
        type: 'array',
        items: {
          type: 'object',
          required: ['assessments', 'minimum', 'quote'],
          properties: {
            assessments: { type: 'array', items: { type: 'integer' } },
            minimum: { type: 'number' },
            quote: { type: 'string' },
          },
        },
      },
    },
  },
};

const plain = (html: string | null) =>
  (html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function readAssessments(unit: ScrapedUnit): UnitAssessments {
  const scraped = [...(unit.assessments ?? [])].sort(
    (a, b) => parseInt(a.name) - parseInt(b.name)
  );
  const assessments = scraped.map((assessment) => ({
    name: assessment.title?.trim() || assessment.name.replace(/^\d+ - /, ''),
    weight: Number(assessment.weight),
    offerings: (assessment.offerings ?? '')
      .split('</li>')
      .map(plain)
      .filter(Boolean),
    hurdle: assessment.hurdle,
  }));
  const review = [...assessments.keys()].filter((i) => assessments[i].hurdle);
  const rules = [
    plain(unit.assessment_summary),
    ...review.map((i) => `${i}: ${plain(scraped[i].hurdle_text)}`),
  ];

  return { assessments, rules: rules.join('\n'), hurdles: [], review };
}

export function checkHurdles(
  unit: UnitAssessments,
  found: Hurdle[]
): UnitAssessments {
  const sentences = unit.rules
    .split(/(?<=\.)\s|\n/)
    .filter((sentence) => !/capped|maximum mark of/i.test(sentence));
  const hurdles = found.filter(
    ({ assessments, minimum, quote }) =>
      assessments.length > 0 &&
      assessments.every((i) => unit.review.includes(i)) &&
      minimum > 0 &&
      minimum <= 100 &&
      sentences.some((sentence) => sentence.includes(quote)) &&
      new RegExp(`(?<![\\d.])${minimum}%`).test(quote)
  );
  const covered = new Set(hurdles.flatMap((hurdle) => hurdle.assessments));

  return {
    ...unit,
    hurdles,
    review: unit.review.filter((i) => !covered.has(i)),
  };
}

export async function findHurdles(
  units: Record<string, UnitAssessments>
): Promise<Record<string, UnitAssessments>> {
  const client = await getGeminiClient();
  const model = process.env.GEMINI_MODEL;
  if (!client || !model) {
    throw new Error('Set GEMINI_API_KEY and GEMINI_MODEL to find hurdles');
  }

  const asked = Object.entries(units).map(([code, unit]) => ({
    code,
    assessments: unit.assessments.map(({ name }, i) => `${i}: ${name}`),
    rules: unit.rules,
  }));
  const response = await client.models.generateContent({
    model,
    contents: PROMPT + JSON.stringify(asked),
    config: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseJsonSchema: ANSWER_SCHEMA,
    },
  });
  const answer: HurdleAnswer = JSON.parse(response.text ?? '');

  return Object.fromEntries(
    Object.entries(units).map(([code, unit]) => [
      code,
      checkHurdles(
        unit,
        answer.find((found) => found.code === code)?.hurdles ?? []
      ),
    ])
  );
}
