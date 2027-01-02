import mongoose, { Schema } from 'mongoose';

export const encrypted = (maxlength: number) =>
  ({
    type: String,
    cast: false,
    required: true,
    maxlength: [maxlength, '{PATH} is too long'],
    match: [/^[\w-]+\.[\w-]+$/, '{PATH} is not encrypted'],
  }) as const;

export const saveModel = (name: string, collection: string) =>
  mongoose.model(
    name,
    new Schema(
      {
        _id: { type: Schema.Types.ObjectId, required: true },
        version: { type: Number, required: true },
        data: encrypted(100_000),
      },
      { versionKey: false }
    ),
    collection
  );
