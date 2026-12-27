import type { Request } from 'express';

import { UserRepository } from '@domains/identity/users';
import {
  Error400BadRequest,
  Error403Forbidden,
  Error404NotFound,
} from '@shared/errors/errors';
import asyncHandler from '@shared/utilities/asyncHandler';

import PlanningRepository from './planning.repository';

/**
 * Refuses admins too. The id is in the address because another tab can sign in
 * to another account, and this tab must not read or change that one's data.
 */
const ownId = (req: Request) => {
  const { userId } = req.params;
  if (req.user?.id !== userId)
    throw new Error403Forbidden('This is not your account');
  return userId;
};

class PlanningController {
  static get = asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const userId = ownId(req);
    if (!(await UserRepository.exists(userId)))
      throw new Error404NotFound('User not found');
    return res.status(200).json(await PlanningRepository.find(userId));
  });

  static put = asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const userId = ownId(req);
    const { version, data } = req.body;
    if (!Number.isSafeInteger(version) || version < 0)
      throw new Error400BadRequest('version must be a whole number');
    // A deleted account can still be restored, so its plans must not change
    if (!(await UserRepository.exists(userId)))
      throw new Error404NotFound('User not found');

    const saved = await PlanningRepository.replace(userId, version, data);
    if (saved) return res.status(200).json({ version: version + 1 });
    return res.status(409).json({
      message: 'Saved on another device since',
      ...(await PlanningRepository.find(userId)),
    });
  });
}

export default PlanningController;
