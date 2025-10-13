// apps/api/api/index.js
const serverless = require('serverless-http');

// Load the compiled Express app
// (this path is from apps/api/api -> apps/api/dist/app.js)
const { createApp } = require('../dist/app');

const app = createApp();
const handler = serverless(app);

// Vercel Node.js Function export
export default function (req, res) {
  return handler(req, res);
}
