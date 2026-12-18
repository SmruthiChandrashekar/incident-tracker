// Checks the request against Zod schemas before the controller runs.
// If parsing fails, Zod throws a ZodError and Express sends it to errorHandler,
// which turns it into a 400 VALIDATION_ERROR with one detail per field.
//
// Usage: router.post('/', validate({ body: someSchema }), controller)
export function validate({ body, params, query }) {
  return (req, res, next) => {
    if (body) {
      // Replace the body with the parsed version (trimmed, lowercased, unknown fields removed).
      req.body = body.parse(req.body);
    }
    if (params) {
      req.params = params.parse(req.params);
    }
    if (query) {
      // In Express 5 req.query is read-only, so the parsed query is stored separately.
      req.validatedQuery = query.parse(req.query);
    }
    next();
  };
}
