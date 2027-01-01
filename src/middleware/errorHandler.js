const { logFailure } = require('../utils/logFailure');

/**
 * Centralized error handling middleware
 */

/**
 * Generic error handler middleware
 * Catches errors from async routes and provides consistent error responses
 */
const errorHandler = (err, req, res, _next) => {
  const status = err.statusCode || err.status;
  const statusCode = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
  const development = process.env.NODE_ENV === 'development';
  logFailure('HTTP request failed (' + statusCode + ')', err);
  const message = development || (statusCode < 500 && err.expose === true)
    ? err.message : statusCode < 500 ? 'Invalid request' : 'Internal server error';

  // Send error response
  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};

/**
 * Async route wrapper to catch errors and pass to error handler
 * @param {Function} fn - Async route handler function
 * @returns {Function} Wrapped route handler
 */
const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * Create a custom error with status code
 * @param {string} message - Error message
 * @param {number} statusCode - HTTP status code
 * @returns {Error} Error object with statusCode property
 */
const createError = (message, statusCode = 500) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.expose = statusCode < 500;
  return error;
};

module.exports = {
  errorHandler,
  asyncHandler,
  createError
};
