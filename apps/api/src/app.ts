import express from "express";
import cors from "cors";

// Routers
import authAmazonRouter from "./routes/auth_amazon";
import adsRouter from "./routes/ads";
import listingsRouter from "./routes/listings";
import feedsRouter from "./routes/feeds";
import demoRouter from "./routes/demo";
import adsAccountsRouter from "./routes/ads.accounts";

const app = express();

// ------------ CORS (allow demo origins) ------------
const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "https://sellerpilot-clean-demo.vercel.app",
  "https://sellerpilot-clean-demo-git-main-sks-projects-b40d4296.vercel.app",
  // add custom domain for the UI later if you set one, e.g.:
  // "https://app.yourdomain.com",
];

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true); // allow curl/postman/no-origin
      cb(null, ALLOWED_ORIGINS.includes(origin));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  })
);
app.options("*", cors());

// ------------ JSON body parsing ------------
app.use(express.json({ limit: "1mb" }));

// ------------ Health & version ------------
app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/version", (_req, res) => {
  res.json({
    ok: true,
    commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT || "local",
    builtAt: process.env.BUILD_TIME || new Date().toISOString(),
    service: "sellerpilot-api",
  });
});

// ------------ Feature routers ------------
app.use("/api/auth/amazon", authAmazonRouter);
app.use("/api/ads", adsRouter);
app.use("/api/listings", listingsRouter);
app.use("/api/feeds", feedsRouter);
app.use("/api", demoRouter);
app.use("/api/ads", adsAccountsRouter);

export default app;
