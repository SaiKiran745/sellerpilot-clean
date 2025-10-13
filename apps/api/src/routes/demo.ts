import { Router } from "express";

const r = Router();

/**
 * GET /api/demo
 * A minimal HTML page that calls your API from the browser.
 */
r.get("/demo", (_req, res) => {
  res.type("html").send(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>SellerPilot Demo</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body{font-family:ui-sans-serif,system-ui;max-width:880px;margin:32px auto;padding:0 16px}
    h1{margin:0 0 8px} .card{border:1px solid #eee;border-radius:12px;padding:16px;margin:16px 0}
    button{padding:8px 12px;border-radius:8px;border:1px solid #ddd;background:#fafafa;cursor:pointer}
    input,select,textarea{width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:8px}
    pre{background:#0b1020;color:#d8e0ff;padding:12px;border-radius:8px;overflow:auto}
    .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  </style>
</head>
<body>
  <h1>SellerPilot — Live Demo</h1>
  <p>Generate → Validate → Save → Export feed, and view Ads profiles.</p>

  <div class="card">
    <h3>1) Generate Listing</h3>
    <div class="row">
      <div><label>Brand<input id="brand" value="NOVAWARE"/></label></div>
      <div><label>Name<input id="name" value="ChefPro Pan"/></label></div>
    </div>
    <div class="row">
      <div><label>Material<input id="material" value="Tri-ply steel"/></label></div>
      <div><label>Size<input id="size" value="28cm"/></label></div>
    </div>
    <div><label>Category<input id="category" value="Kitchen & Dining"/></label></div>
    <p><button id="btnGen">Generate Variants</button></p>
    <pre id="outGen">// results appear here</pre>
  </div>

  <div class="card">
    <h3>2) Validate & Save</h3>
    <p>Paste 5 bullets (one per line) and a title/description; we’ll validate and save.</p>
    <div><label>Title<input id="title" /></label></div>
    <div><label>Description<textarea id="desc" rows="4"></textarea></label></div>
    <div><label>Bullets (5 lines)<textarea id="bullets" rows="5"></textarea></label></div>
    <div class="row">
      <div><label>ProductId (SKU)<input id="sku" value="SKU-123"/></label></div>
      <div><label>Status<select id="status"><option>draft</option><option>published</option></select></label></div>
    </div>
    <p>
      <button id="btnValidate">Validate</button>
      <button id="btnSave">Save Version</button>
    </p>
    <pre id="outValidate">// validation…</pre>
    <pre id="outSave">// saved listingVersion…</pre>
  </div>

  <div class="card">
    <h3>3) Export Feed (v2 JSON)</h3>
    <p>Enter the listingVersionId from the step above and export.</p>
    <div><label>listingVersionId<input id="lvId"/></label></div>
    <p><button id="btnExport">Export</button></p>
    <pre id="outExport">// feed JSON…</pre>
  </div>

  <div class="card">
    <h3>4) Amazon Ads</h3>
    <p>Start OAuth (Ads). After consenting, query profiles.</p>
    <div class="row">
      <div><button id="btnOAuth">Start Ads OAuth</button></div>
      <div>
        <label>Region
          <select id="region">
            <option value="NA">NA</option>
            <option value="EU">EU</option>
            <option value="FE">FE</option>
          </select>
        </label>
      </div>
    </div>
    <p><button id="btnProfiles">List Profiles</button></p>
    <pre id="outProfiles">// profiles…</pre>
  </div>

<script>
const j = (el) => document.getElementById(el);
const pretty = (obj) => JSON.stringify(obj, null, 2);

j('btnGen').onclick = async () => {
  const payload = {
    attributes: {
      brand: j('brand').value, name: j('name').value,
      material: j('material').value, size: j('size').value
    },
    category: j('category').value
  };
  const r = await fetch('/api/listings/generate', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)});
  j('outGen').textContent = pretty(await r.json());
};

j('btnValidate').onclick = async () => {
  const bullets = j('bullets').value.split('\\n').filter(Boolean);
  const payload = { title: j('title').value, bullets, description: j('desc').value };
  const r = await fetch('/api/listings/validate', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)});
  j('outValidate').textContent = pretty(await r.json());
};

j('btnSave').onclick = async () => {
  const bullets = j('bullets').value.split('\\n').filter(Boolean);
  const payload = {
    productId: j('sku').value,
    status: j('status').value,
    title: j('title').value,
    bullets,
    description: j('desc').value,
    search_terms: '',
    compliance: { flags: [] }
  };
  const r = await fetch('/api/listings/save-version', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)});
  const json = await r.json();
  j('outSave').textContent = pretty(json);
  if (json?.id) j('lvId').value = json.id;
};

j('btnExport').onclick = async () => {
  const payload = { listingVersionId: j('lvId').value };
  const r = await fetch('/api/feeds/export', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)});
  j('outExport').textContent = pretty(await r.json());
};

j('btnOAuth').onclick = async () => {
  // Opens the Ads OAuth flow in a new tab
  window.open('/api/auth/amazon/init', '_blank');
};

j('btnProfiles').onclick = async () => {
  const region = j('region').value;
  const r = await fetch('/api/ads/profiles?region=' + encodeURIComponent(region), {
    headers: { 'x-user-id': 'demo-user' }
  });
  j('outProfiles').textContent = pretty(await r.json());
};
</script>
</body></html>`);
});

export default r;
