"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
exports.default = handler;
async function handler(_req, res) {
  res.setHeader("content-type", "application/json");
  res.status(200).send(JSON.stringify({ ok: true }));
}
exports.config = { maxDuration: 5 };
