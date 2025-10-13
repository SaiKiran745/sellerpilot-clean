// /api/index.ts  (repo root)
import serverless from "serverless-http";
import app from "../apps/api/src/app";

export default serverless(app);
