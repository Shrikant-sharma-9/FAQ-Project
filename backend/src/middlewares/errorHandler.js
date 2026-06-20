const { logger } = require('../utils/logger');

/**
 * Wraps async route handlers to catch errors and forward them to the error handler.
 */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * 404 Not Found handler.
 */
function notFoundHandler(req, res, next) {
  res.status(404).json({ detail: `Route ${req.method} ${req.originalUrl} not found` });
}

/**
 * Centralized error handling middleware.
 * Produces consistent JSON error responses matching FastAPI's format.
 */
function errorHandler(err, req, res, next) {
  logger.error(`${err.message}`, { stack: err.stack });

  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    detail: err.message || 'Internal Server Error',
  });
}

module.exports = { asyncHandler, notFoundHandler, errorHandler };
