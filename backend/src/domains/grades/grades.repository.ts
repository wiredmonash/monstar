import type { Id } from '@shared/types';

import Grades from './grades.model';

interface SavedGrades {
  /** 0 is a student who never saved. */
  version: number;
  data: object | null;
}

const DUPLICATE_KEY = 11000;

class GradesRepository {
  static async find(userId: Id): Promise<SavedGrades> {
    const save = await Grades.findById(userId).lean();
    return save
      ? { version: save.version, data: save.data }
      : { version: 0, data: null };
  }

  /**
   * Throws on data the model does not allow. One atomic write, so of two
   * devices saving at once only one does.
   */
  static async replace(
    userId: Id,
    version: number,
    data: unknown
  ): Promise<boolean> {
    const next = new Grades({
      _id: userId,
      version: version + 1,
      data,
      savedAt: new Date(),
    });
    // An update would not check all of it by itself
    await next.validate();
    if (version > 0) {
      const { matchedCount } = await Grades.replaceOne(
        { _id: userId, version },
        next.toObject()
      );
      return matchedCount === 1;
    }
    try {
      await next.save();
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
      throw error;
    }
  }

  static async remove(userId: Id) {
    await Grades.deleteOne({ _id: userId });
  }
}

export default GradesRepository;
