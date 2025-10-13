// apps/api/api/index.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import serverless from "serverless-http";

// import your existing Express app factory
import { createApp } from "../src/app";

// Make one Express app for all routes
const app = createApp();
const handler = serverless(app);

export default async function (req: VercelRequest, res: VercelResponse) {
  // Vercel passes req/res compatible with Node; serverless-http handles it
  return handler(req as any, res as any);
}
