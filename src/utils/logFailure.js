'use strict';

// Call with a fixed operation label only. Error objects may include cookies,
// third-party request data, SQL parameter values or one-time credentials.
const categories = new Set([
  'SequelizeUniqueConstraintError', 'SequelizeValidationError', 'SequelizeForeignKeyConstraintError',
  'SequelizeConnectionError', 'SequelizeDatabaseError', 'TypeError', 'RangeError', 'SyntaxError',
  'AbortError', 'AxiosError', 'TimeoutError', 'ServiceError',
]);

function logFailure(operation, error) {
  console.error(operation, categories.has(error?.name) ? error.name : 'Error');
}

module.exports = { logFailure };
