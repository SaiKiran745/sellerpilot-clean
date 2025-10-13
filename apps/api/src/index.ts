import app from "./app";

// Only for local dev (not used on Vercel)
const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
