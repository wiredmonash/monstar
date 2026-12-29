import mongoose from 'mongoose';

import type { Id } from '@shared/types';

import Planning from './planning.model';

const DUPLICATE_KEY = 11000;

class PlanningRepository {
  static async find(userId: Id) {
    const save = await Planning.findById(userId).lean();
    return save
      ? { version: save.version, data: save.data }
      : { version: 0, data: null };
  }

  static async replace(
    userId: Id,
    version: number,
    data: unknown
  ): Promise<boolean> {
    const next = new Planning({
      _id: userId,
      version: version + 1,
      data,
    });
    await next.validate();
    if (version > 0) {
      const { matchedCount } = await Planning.replaceOne(
        { _id: userId, version },
        next.toObject()
      );
      return matchedCount === 1;
    }
    try {
      await next.save();
      return true;
    } catch (error) {
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === DUPLICATE_KEY
      )
        return false;
      throw error;
    }
  }

  static async remove(userId: Id) {
    await Planning.deleteOne({ _id: userId });
  }
}

export default PlanningRepository;
