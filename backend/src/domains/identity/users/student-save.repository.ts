import type { Id } from '@shared/types';

import type { SaveKind } from './student-save.validator';
import User from './user.model';

export interface StudentSave {
  /** Goes up by one with every save. 0 is an account that never saved. */
  version: number;
  data: object | null;
}

const FIELDS = { grades: 'savedGrades', plans: 'savedPlans' } as const;

class StudentSaveRepository {
  /**
   * Find what an account saved, or null if there is no such account
   */
  static async find(userId: Id, kind: SaveKind): Promise<StudentSave | null> {
    const field = FIELDS[kind];
    const user = await User.findById(userId, { [field]: 1 }).lean();
    if (!user) return null;
    const { version, data } = (user[field] as StudentSave | undefined) ?? {
      version: 0,
      data: null,
    };
    return { version, data };
  }

  /**
   * Save if the account still has the given version. One atomic update, so of
   * two devices saving at once only one does. Returns whether it saved.
   */
  static async replace(
    userId: Id,
    kind: SaveKind,
    version: number,
    data: object
  ): Promise<boolean> {
    const field = FIELDS[kind];
    const { matchedCount } = await User.updateOne(
      {
        _id: userId,
        ...(version ? { [`${field}.version`]: version } : { [field]: null }),
      },
      { $set: { [field]: { version: version + 1, data, savedAt: new Date() } } }
    );
    return matchedCount === 1;
  }
}

export default StudentSaveRepository;
