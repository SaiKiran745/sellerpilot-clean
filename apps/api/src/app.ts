import express from "express";
import cors from "cors";
import bodyParser from "body-parser";

import authAmazonRouter from "./routes/auth_amazon";
import adsRouter from "./routes/ads";
import listingsRouter from "./routes/listings";
import feedsRouter from "./routes/feeds";

// ✅ NEW
import demoRouter from "./routes/demo";
import adsAccountsRouter from "./routes/ads.accounts";
const allowedOrigins = ["http://localhost:3010", "https://sellerpilot.co.in"];
const app = express();
app.use(cors({ origin: allowedOrigins }));
app.use(cors());
app.use(bodyParser.json());

// Health & version
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/version", (_req, res) => {
  res.json({
    ok: true,
    commit:
      process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT || "local",
    builtAt: process.env.BUILD_TIME || new Date().toISOString(),
    service: "sellerpilot-api",
  });
});
app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/api/health', (_req, res) => res.json({ ok: true }));
// Mount feature routers (existing)
app.use("/api/auth/amazon", authAmazonRouter);
app.use("/api/ads", adsRouter);
app.use("/api/listings", listingsRouter);
app.use("/api/feeds", feedsRouter);

// ✅ NEW: in-browser demo + accounts inspector
app.use("/api", demoRouter);
app.use("/api/ads", adsAccountsRouter);

export default app;
