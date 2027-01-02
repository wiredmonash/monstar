import mongoose, { Schema } from 'mongoose';

const UnitTags = {
  MOST_REVIEWS: 'most-reviews',
  CONTROVERSIAL: 'controversial',
  WAM_BOOSTER: 'wam-booster',
};

const RequisiteSchema = new Schema({
  NumReq: { type: Number, required: false },
  units: { type: [String], required: false },
  // The handbook asks for more than this group can say
  loosened: { type: Boolean },
  rule: { type: String },
});

const AssessmentSchema = new Schema(
  {
    name: { type: String, required: true },
    type: { type: String, required: true },
    weight: { type: Number },
    hurdle: { type: String },
    offerings: { type: [String], default: undefined },
  },
  { _id: false }
);

const ClassSchema = new Schema(
  {
    type: { type: String, required: true },
    hours: { type: Number, required: true },
  },
  { _id: false }
);

const TakeoverSchema = new Schema(
  {
    year: { type: Number, required: true },
    from: { type: [String], required: true },
  },
  { _id: false }
);

const UnitSchema = new Schema({
  unitCode: {
    type: String,
    required: true,
    unique: true,
    index: true,
    set: (value: string) => value.toLowerCase(),
  },
  name: { type: String, required: true },
  description: { type: String },
  reviews: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Review' }],

  avgOverallRating: { type: Number, default: 0, min: 0, max: 5 },
  avgRelevancyRating: { type: Number, default: 0, min: 0, max: 5 },
  avgFacultyRating: { type: Number, default: 0, min: 0, max: 5 },
  avgContentRating: { type: Number, default: 0, min: 0, max: 5 },
  betterHandbookRatings: { type: [Number], default: undefined },

  level: { type: Number, required: true },
  creditPoints: { type: Number, required: true },
  school: { type: String, required: true },
  academicOrg: { type: String, required: true },
  scaBand: { type: String, required: true },

  requisites: {
    permission: { type: Boolean, default: false },
    prohibitions: { type: [String], required: false },
    corequisites: { type: [RequisiteSchema], required: false },
    prerequisites: { type: [RequisiteSchema], required: false },
    cpRequired: { type: Number, default: 0 },
    // Rules only the handbook's text has. Left out of every query that does not
    // name it, as it can be longer than the rest of the unit. An aggregate has
    // to leave it out itself.
    written: { type: [String], default: undefined, select: false },
  },

  offerings: [
    {
      location: { type: String, required: true },
      mode: { type: String, required: true },
      name: { type: String, required: true },
      period: { type: String, required: true },
    },
  ],
  assessments: [AssessmentSchema],
  classes: [ClassSchema],
  elective: { type: String, enum: ['open', 'ask'] },
  conditions: { type: [String], default: undefined },

  // Written by the handbook sync (unitSync.service), never by the app.
  // The handbook year the fields above were last read from
  handbookYear: { type: Number },
  // No longer in the current handbook
  discontinued: { type: Boolean, default: false },
  newIn: { type: Number },
  tookOver: { type: TakeoverSchema },
  replacedBy: { type: [String] },
  knownPrerequisites: { type: [String] },
  leadsTo: { type: [String] },

  tags: {
    type: [{ type: String, enum: Object.values(UnitTags) }],
    validate: {
      validator: (val: unknown[]) => val.length <= 2,
      message: 'Unit can only have up to 2 tags',
    },
  },

  aiOverview: {
    summary: { type: String },
    generatedAt: { type: Date },
    model: { type: String },
    totalReviewsConsidered: { type: Number },
    reviewSampleSize: { type: Number },
  },
});

const Unit = mongoose.model('Unit', UnitSchema);
export default Unit;
