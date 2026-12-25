import type { Request } from 'express';

import {
  Error400BadRequest,
  Error403Forbidden,
  Error404NotFound,
} from '@shared/errors/errors';
import asyncHandler from '@shared/utilities/asyncHandler';

import StudentSaveRepository from './student-save.repository';
import { checkSave, isSaveKind } from './student-save.validator';

/**
 * Whose data is asked for, and which. Only the student's own: admins get no
 * more than anyone else.
 *
 * The id is in the address, not only in the token, because another tab can
 * sign in to another account. A tab that still shows the old one must then be
 * refused, not given or allowed to change the new one's data.
 */
const target = (req: Request) => {
  const { userId, kind } = req.params;
  if (req.user?.id !== userId)
    throw new Error403Forbidden('This is not your account');
  if (!isSaveKind(kind)) throw new Error404NotFound('Nothing is saved here');
  return { userId, kind };
};

class StudentSaveController {
  /**
   * Get what the student saved
   */
  static get = asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { userId, kind } = target(req);
    const save = await StudentSaveRepository.find(userId, kind);
    if (!save) throw new Error404NotFound('User not found');
    return res.status(200).json(save);
  });

  /**
   * Replace what the student saved, unless another device did so since the
   * version this one started from. That newer save is then the answer.
   */
  static put = asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { userId, kind } = target(req);
    const { version, data } = req.body;
    if (!Number.isSafeInteger(version) || version < 0)
      throw new Error400BadRequest('version must be a whole number');
    const checked = checkSave(kind, data);

    if (await StudentSaveRepository.replace(userId, kind, version, checked))
      return res.status(200).json({ version: version + 1 });

    const newer = await StudentSaveRepository.find(userId, kind);
    if (!newer) throw new Error404NotFound('User not found');
    return res
      .status(409)
      .json({ message: 'Saved on another device since', ...newer });
  });
}

export default StudentSaveController;
