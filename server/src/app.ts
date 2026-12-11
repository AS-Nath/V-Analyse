import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { Config } from "./config.ts";
import { makeExtensionCors, makeOriginGuard, makeRequireAuth, makeRequireExtensionAuth } from "./auth/middleware.ts";
import { createAuthRouter, googleVerifier, type IdTokenVerifier } from "./auth/routes.ts";
import { mongoUserStore, type UserStore } from "./auth/store.ts";
import { makeStandingRouter } from "./routes/standing.ts";
import { makeCohortRouter } from "./routes/cohorts.ts";
import { makeExtensionRouter } from "./routes/extension.ts";
import { mongoDataStore } from "./data/mongoStore.ts";
import type { DataStore } from "./data/store.ts";

export interface AppDeps { cfg: Config; store?: UserStore; verify?: IdTokenVerifier; data?: DataStore }

export function createApp({ cfg, store = mongoUserStore, verify = googleVerifier(cfg), data = mongoDataStore }: AppDeps) {
  const app = express();
  app.set("trust proxy", 1);                       // correct client IPs behind a reverse proxy
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use("/api/extension", makeExtensionCors(cfg));
  app.use(makeOriginGuard(cfg));

  const requireAuth = makeRequireAuth(cfg, store);
  const requireExtensionAuth = makeRequireExtensionAuth(cfg, store);
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/auth", rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }),
    createAuthRouter({ cfg, store, verify, requireAuth }));
  const api = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });
  app.use("/api/extension", api, makeExtensionRouter(requireExtensionAuth, data));
  app.use("/api", api, makeCohortRouter(requireAuth, data), makeStandingRouter(requireAuth, data, cfg));
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "internal error" });
  });
  return app;
}
