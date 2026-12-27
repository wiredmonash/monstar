import mongoose, { Schema } from 'mongoose';

// `id: false` turns off Mongoose's own `id`: the browser makes these ids
const options = { _id: false, id: false };
// `cast: false` refuses a wrong type instead of converting it
const number = { type: Number, cast: false };
const text = {
  type: String,
  cast: false,
  default: '',
  maxlength: 200,
  validate: (value: string | null) => value !== null,
};
// Random, so that two devices never give different items the same id
const uuid = {
  type: String,
  cast: false,
  match: /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/,
};
const taskId = {
  ...number,
  required: true,
  min: 0,
  max: 1e9,
  validate: Number.isInteger,
};
const percent = { ...number, min: 0, max: 100 };

const listOf = (schema: Schema, most: number) => ({
  type: [schema],
  default: undefined,
  required: true,
  validate: {
    validator: (list: ({ id: unknown } | null)[]) =>
      list.length <= most &&
      new Set(list.map((item) => item?.id)).size === list.length &&
      !list.includes(null),
    message: `{PATH} must have at most ${most} items, each with its own id`,
  },
});

const taskSchema = new Schema(
  {
    id: taskId,
    name: text,
    weight: { ...percent, required: true },
    mark: { ...number, default: null, min: 0, max: 10_000 },
    outOf: { ...number, required: true, min: 0.01, max: 10_000 },
    hurdle: { ...percent, default: null },
    guess: { ...percent, default: null },
  },
  options
);

const unitSchema = new Schema(
  {
    id: { ...uuid, required: true },
    code: text,
    name: text,
    level: { ...number, default: null, min: 0, max: 9 },
    creditPoints: { ...number, default: null, min: 0, max: 96 },
    tasks: listOf(taskSchema, 50),
    mark: { ...percent, default: null },
    outcome: {
      type: String,
      cast: false,
      default: null,
      enum: ['NH', 'WN', 'CREDIT', 'SFR', 'NSR', 'PGO', 'NGO', 'WDN', null],
    },
    guess: { ...percent, default: null },
  },
  options
);

const recordSchema = new Schema(
  {
    version: { ...number, required: true, enum: [1] },
    units: listOf(unitSchema, 100),
    targetWam: { ...percent, required: true },
    laterUnits: { ...number, required: true, min: 0, max: 48 },
    malaysia: { type: Boolean, cast: false, required: true },
  },
  options
);

const gradesSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    data: { type: recordSchema, required: true },
    savedAt: { type: Date, required: true },
  },
  { versionKey: false }
);

const Grades = mongoose.model('Grades', gradesSchema, 'grades');
export default Grades;
