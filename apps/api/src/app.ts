import express from "express";
import cors, { CorsOptions } from "cors";
import bodyParser from "body-parser";
import adsCampaignsRouter from "./routes/ads.campaigns";
import authAmazonRouter from "./routes/auth_amazon";
import adsRouter from "./routes/ads";
import listingsRouter from "./routes/listings";
import feedsRouter from "./routes/feeds";

// ✅ extra routes you mentioned
import demoRouter from "./routes/demo";
import adsAccountsRouter from "./routes/ads.accounts";

const app = express();

// Trust Render/Proxy (helps with correct Origin/Proto)
app.set("trust proxy", true);

// --- CORS: allow our demo origins + localhost, and be generous with headers ---
const ALLOW_LIST = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3010",
  "http://127.0.0.1:3010",
  "https://www.sellerpilot.in",
  "https://sellerpilot-clean-demo.vercel.app",
  // Vercel preview URLs (any branch build)
  // e.g. sellerpilot-clean-demo-git-main-*.vercel.app
];

const vercelPreviewRegex = /^https:\/\/sellerpilot-clean-demo.*\.vercel\.app$/;

const corsOptions: CorsOptions = {
  origin(origin, cb) {
    if (!origin) return cb(null, true); // allow curl/postman/no-origin
    if (ALLOW_LIST.includes(origin) || vercelPreviewRegex.test(origin)) {
      return cb(null, true);
    }
    // NOTE: if you want truly open CORS during demo, uncomment:
    // return cb(null, true);
    return cb(new Error(`CORS: origin not allowed: ${origin}`));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "x-user-id",
    "x-refresh-token",
  ],
  credentials: false,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

// JSON body
app.use(bodyParser.json({ limit: "1mb" }));

// Request log (helps debug from Render logs)
app.use((req, _res, next) => {
  console.log(
    "[req]",
    req.method,
    req.path,
    "origin:",
    req.headers.origin || "-"
  );
  next();
});

// Health & version
app.get("/health", (_req, res) => res.json({ ok: true }));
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

// 🔍 CORS debug endpoint (visit from the browser console)
app.get("/api/debug/cors", (req, res) => {
  res.json({
    ok: true,
    origin: req.headers.origin || null,
    "access-control-request-headers":
      req.headers["access-control-request-headers"] || null,
    "access-control-request-method":
      req.headers["access-control-request-method"] || null,
  });
});

// Feature routers
app.use("/api/auth/amazon", authAmazonRouter);
app.use("/api/ads", adsRouter);
app.use("/api/listings", listingsRouter);
app.use("/api/feeds", feedsRouter);

// extra demo routes
app.use("/api", demoRouter);
app.use("/api/ads", adsAccountsRouter);
app.use("/api/ads", adsCampaignsRouter);
// Global error handler (prints nice JSON to the browser)
app.use(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = Number(err?.status) || 400;
    const msg = String(err?.message || err || "Bad Request");
    res.status(status).send(msg);
  }
);
app.use("/api", demoRouter);
export default app;
