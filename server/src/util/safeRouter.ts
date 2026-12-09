import { Router, type RequestHandler } from "express";

/** Express 4 does not forward rejected promises from async handlers; this does, so errors hit the error middleware. */
export function safeRouter(): Router {
  const r = Router();
  for (const m of ["get", "post", "put", "delete", "patch"] as const) {
    const orig = (r as any)[m].bind(r);
    (r as any)[m] = (path: string, ...handlers: RequestHandler[]) =>
      orig(path, ...handlers.map((h): RequestHandler => (req, res, next) => {
        try { Promise.resolve(h(req, res, next)).catch(next); } catch (e) { next(e); }
      }));
  }
  return r;
}
