export function notFound(_req, res) { res.status(404).json({ success:false, code:'NOT_FOUND', message:'Route not found' }); }
// Client mistakes get a plain explanation. Server faults are logged and never described to the visitor in production.
const client = { 400: 'The request could not be read.', 413: 'That file is too large.', 415: 'That file type is not supported.' };
export function errorHandler(err, _req, res, _next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ success:false, code: status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST', message: client[status] ?? (process.env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message) });
}
