import mongoose from 'mongoose';

import type { Id } from '@shared/types';

import type { SaveModel } from './save.types';

const DUPLICATE_KEY = 11000;

class SaveRepository {
  constructor(private readonly Save: SaveModel) {}

  async find(userId: Id) {
    const save = await this.Save.findById(userId).lean();
    return save
      ? { version: save.version, data: save.data }
      : { version: 0, data: null };
  }

  async replace(userId: Id, version: number, data: unknown): Promise<boolean> {
    const next = new this.Save({
      _id: userId,
      version: version + 1,
      data,
    });
    await next.validate();
    if (version > 0) {
      const { matchedCount } = await this.Save.replaceOne(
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

  async remove(userId: Id) {
    await this.Save.deleteOne({ _id: userId });
  }
}

export default SaveRepository;
