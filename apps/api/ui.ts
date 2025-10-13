export default async function handler(req: any, res: any) {
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.status(200).send(`<!doctype html>
  <html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SellerPilot API</title>
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:24px;line-height:1.4}
    code{background:#f5f5f5;padding:2px 6px;border-radius:4px}
    a{color:#0366d6;text-decoration:none}
    a:hover{text-decoration:underline}
  </style>
  </head><body>
    <h1>SellerPilot API</h1>
    <p>Status: <b>OK</b></p>
    <p>Endpoints:</p>
    <ul>
      <li><code>GET /health</code></li>
      <li><code>POST /api/listings/validate</code></li>
      <li><code>POST /api/ads/plan</code></li>
      <li><code>POST /api/auth/amazon/init</code></li>
      <li><code>GET  /api/auth/amazon/callback</code></li>
      <li><code>POST /api/products</code></li>
      <li><code>GET  /api/products/:id/history</code></li>
    </ul>
  </body></html>`);
}

export const config = { maxDuration: 5 };
