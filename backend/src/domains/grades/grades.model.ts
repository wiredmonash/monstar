import mongoose, { Schema } from 'mongoose';

const encryptedGradeRecord = {
  type: String,
  cast: false,
  required: true,
  maxlength: [100_000, '{PATH} is too long'],
  match: [/^[\w-]+\.[\w-]+$/, '{PATH} is not encrypted'],
} as const;

const gradesSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    data: encryptedGradeRecord,
  },
  { versionKey: false }
);

const Grades = mongoose.model('Grades', gradesSchema, 'grades');
export default Grades;
