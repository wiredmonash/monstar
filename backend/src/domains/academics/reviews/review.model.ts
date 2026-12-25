import mongoose, { Schema } from 'mongoose';

// Replace 3 or more newlines with exactly 2 newlines
const collapseNewlines = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\n{3,}/g, '\n\n') : value;

const reviewSchema = new Schema(
  {
    title: { type: String, required: true },
    semester: { type: String, required: true },
    year: { type: Number, required: true },
    grade: {
      type: String,
      enum: ['HD', 'D', 'C', 'P', 'N', null],
      default: null,
    },

    overallRating: { type: Number, required: true, min: 0, max: 5 },
    relevancyRating: { type: Number, required: true, min: 0, max: 5 },
    facultyRating: { type: Number, required: true, min: 0, max: 5 },
    contentRating: { type: Number, required: true, min: 0, max: 5 },

    // A setter, because it runs on both creates and updates
    description: { type: String, required: true, set: collapseNewlines },
    likes: { type: Number, min: 0, default: 0 },
    dislikes: { type: Number, min: 0, default: 0 },

    unit: { type: mongoose.Schema.Types.ObjectId, ref: 'Unit', required: true },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    // Production holds real data, so its index is built by hand, not at startup
    autoIndex: false,
  }
);

// One review per user and unit
reviewSchema.index({ author: 1, unit: 1 }, { unique: true });

const Review = mongoose.model('Review', reviewSchema);
export default Review;
