const { HttpError } = require('../utils/httpError');

function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl.split('?')[0]} does not exist.`,
    },
  });
}

// Express identifies error-handling middleware by its 4 parameters.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong on our server. Please try again.';

  if (err instanceof HttpError) {
    status = err.status;
    code = err.code;
    message = err.message;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body must be valid JSON.';
  } else if (err?.type === 'entity.too.big') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large.';
  } else if (err?.code === '23505') {
    // Postgres unique_violation (e.g. partial unique index on default address)
    status = 409;
    code = 'CONFLICT';
    message = 'That change conflicts with an existing record.';
  } else if (err?.code === '23503') {
    // Postgres foreign_key_violation
    status = 400;
    code = 'INVALID_REFERENCE';
    message = 'Referenced item does not exist.';
  } else if (err?.code === '23514') {
    // Postgres check_violation
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'One or more fields failed database validation.';
  }

  if (status >= 500) {
    console.error(`[backend] Unhandled error on ${req.method} ${req.originalUrl}:`, err);
  }

  const body = { error: { code, message } };
  if (err instanceof HttpError && err.details !== undefined && status < 500) {
    body.error.details = err.details;
  }
  res.status(status).json(body);
}

module.exports = { notFoundHandler, errorHandler };
