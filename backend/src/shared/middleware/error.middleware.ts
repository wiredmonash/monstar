import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const errorMiddleware: ErrorRequestHandler = (err, req, res, next) => {
  // Mongoose rejects a value the schema doesn't allow with one of these
  const isInvalidInput =
    err instanceof mongoose.Error.ValidationError ||
    err instanceof mongoose.Error.CastError;
  const statusCode = isInvalidInput ? 400 : err.statusCode || err.status || 500;

  console.error(`[Error] ${err.message}`);
  if (process.env.DEVELOPMENT === 'true') console.error(err.stack);

  res.status(statusCode).json({
    success: false,
    // Details of an unexpected error stay in the log above
    message:
      statusCode < 500 && err.message ? err.message : 'Internal Server Error',
  });
};

export default errorMiddleware;
