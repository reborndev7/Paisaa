export function errorHandler(err, req, res, _next) {
  const status = err.status ?? err.statusCode ?? 500
  // ALWAYS log the real error server-side. The client message is sanitised for
  // 5xx to avoid leaking internals, but the developer needs the trace.
  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl} →`, err.message)
    if (err.stack) console.error(err.stack.split('\n').slice(0, 6).join('\n'))
  }
  const msg = status < 500 ? err.message : 'Internal server error'
  res.status(status).json({ error: msg })
}
