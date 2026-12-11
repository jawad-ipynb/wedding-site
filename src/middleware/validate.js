'use strict';
/** Zod-powered request body validation middleware. */

/**
 * usage: validate(schema) — validates req.body against the zod schema.
 * On success replaces req.body with the parsed value; on failure replies 400
 * with a machine-readable field error list.
 */
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error.issues.map(i => ({
        field: i.path.join('.'),
        message: i.message
      }));
      return res.status(400).json({ error: 'Validation failed', issues });
    }
    req.body = result.data;
    next();
  };
}

module.exports = { validate };
