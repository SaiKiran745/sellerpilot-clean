// /api/index.js  (repo root)
const appModule = require("../apps/api/dist/app.js"); // built express app
const app = appModule.default || appModule;

// Pass through to Express
module.exports = (req, res) => app(req, res);
