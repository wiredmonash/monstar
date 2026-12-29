import mongoose, { Schema } from 'mongoose';

const halfStars = {
  type: Number,
  required: true,
  min: 0,
  max: 5,
  validate: (rating: number) => Number.isInteger(rating * 2),
} as const;

// Replace 3 or more newlines with exactly 2 newlines
const collapseNewlines = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\n{3,}/g, '\n\n') : value;

export const GRADES = ['HD', 'D', 'C', 'P', 'N'] as const;

const reviewSchema = new Schema(
  {
    title: { type: String, required: true, maxlength: 120 },
    semester: { type: String, required: true, maxlength: 100 },
    year: {
      type: Number,
      required: true,
      min: 2000,
      validate: (year: number) =>
        Number.isInteger(year) && year <= new Date().getFullYear() + 1,
    },
    grade: {
      type: String,
      enum: [...GRADES, null],
      default: null,
      select: false,
    },

    overallRating: {
      type: Number,
      required: true,
      min: 0,
      max: 5,
      validate: (rating: number) => Number(rating.toFixed(1)) === rating,
    },
    relevancyRating: halfStars,
    facultyRating: halfStars,
    contentRating: halfStars,

    // A setter, because it runs on both creates and updates
    description: {
      type: String,
      required: true,
      maxlength: 5000,
      set: collapseNewlines,
    },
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
  }
);

const Review = mongoose.model('Review', reviewSchema);
export default Review;
