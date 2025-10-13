const path = require('path');
const serverless = require('serverless-http');

const { createApp } = require(path.join(__dirname, '..', 'dist', 'app'));

const app = createApp();
const handler = serverless(app);

module.exports = (req, res) => handler(req, res);
