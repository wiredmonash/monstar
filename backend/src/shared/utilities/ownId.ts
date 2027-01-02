import type { Request } from 'express';

import { Error403Forbidden } from '@shared/errors/errors';

const ownId = (req: Request) => {
  const { userId } = req.params;
  if (req.user?.id !== userId)
    throw new Error403Forbidden('This is not your account');
  return userId;
};

export default ownId;
