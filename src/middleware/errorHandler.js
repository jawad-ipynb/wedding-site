'use strict';
/** Central error handler + JSON 404 for unknown API routes. */

function notFound(req, res) {
  res.status(404).json({ error: `No route: ${req.method} ${req.path}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  if (status >= 500) console.error('[error]', err);
  const expose = err.expose || status < 500;   // 4xx messages are safe to show
  res.status(status).json({
    error: expose ? err.message : 'Internal server error',
    ...(err.issues ? { issues: err.issues } : {})
  });
}

module.exports = { notFound, errorHandler };
