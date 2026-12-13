import { ZodError } from 'zod';

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      error: 'Duplicate record conflict',
      detail: err.detail || 'A record with these unique fields already exists',
    });
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: 'Uploaded file exceeds the maximum allowed size (5 MB)',
    });
  }

  const status = err.statusCode || err.status || 500;
  if (status >= 500) {
    console.error(`[${req.method} ${req.path}]`, err.message);
  }
  res.status(status).json({
    error: status >= 500 ? 'Internal server error' : err.message,
  });
}
