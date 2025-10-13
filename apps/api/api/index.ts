// Wrap your existing Express app as a Vercel serverless function.
import serverless from "serverless-http";
import app from "../src/app";

export default serverless(app);
