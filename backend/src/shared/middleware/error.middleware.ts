import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';

const errorMiddleware: ErrorRequestHandler = (err, req, res, _next) => {
  // Mongoose rejects a value the schema doesn't allow with one of these
  const isInvalidInput =
    err instanceof mongoose.Error.ValidationError ||
    err instanceof mongoose.Error.CastError;
  const statusCode = isInvalidInput ? 400 : err.statusCode || err.status || 500;

  console.error(`[Error] ${err.message}`);
  if (process.env.DEVELOPMENT === 'true') console.error(err.stack);

  const message =
    err instanceof mongoose.Error.ValidationError
      ? Object.values(err.errors)
          .map((e) => e.message)
          .join('. ')
      : err.message;

  res.status(statusCode).json({
    success: false,
    // Details of an unexpected error stay in the log above
    message: statusCode < 500 && message ? message : 'Internal Server Error',
  });
};

export default errorMiddleware;
