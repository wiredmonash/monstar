import mongoose, { Schema } from 'mongoose';

const MOST_PLANS = 30;

const options = { _id: false, id: false };
const uuid = {
  type: String,
  cast: false,
  match: /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/,
};

const planSchema = new Schema(
  {
    id: { ...uuid, required: true },
    name: { type: String, cast: false, required: true, maxlength: 100 },
    text: {
      type: String,
      cast: false,
      required: true,
      maxlength: 4000,
      match: /^[\x20-\x7e]*$/,
    },
  },
  options
);

const recordSchema = new Schema(
  {
    active: { ...uuid, default: null },
    plans: {
      type: [planSchema],
      default: undefined,
      required: true,
      validate: {
        validator: (plans: ({ id: string } | null)[]) =>
          plans.length <= MOST_PLANS &&
          new Set(plans.map((plan) => plan?.id)).size === plans.length &&
          !plans.includes(null),
        message: `plans must have at most ${MOST_PLANS} items, each with its own id`,
      },
    },
  },
  options
);

const planningSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    data: { type: recordSchema, required: true },
    savedAt: { type: Date, required: true },
  },
  { versionKey: false }
);

const Planning = mongoose.model('Planning', planningSchema, 'planning');
export default Planning;
