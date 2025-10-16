// apps/demo/pages/index.tsx
import Head from "next/head";
import { useEffect, useMemo, useState } from "react";

/* =====================
   API base selection
   ===================== */
const DEFAULT_API = "http://127.0.0.1:4000";
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL && process.env.NEXT_PUBLIC_API_URL.trim() !== ""
    ? process.env.NEXT_PUBLIC_API_URL
    : DEFAULT_API;

/* =====================
   Types
   ===================== */
type Variant = {
  title: string;
  bullets: string[];
  description: string;
  search_terms?: string;
};

type FeedExport = {
  feed: unknown;
  schema_ok: boolean;
  schema_errors?: unknown[];
};

type AdsProfile = {
  profileId: number | string;
  countryCode?: string;
  currencyCode?: string;
  timezone?: string;
  accountInfo?: {
    marketplaceStringId?: string;
    id?: string;
    type?: string;
    name?: string;
    validPaymentMethod?: boolean;
  };
};

export default function Demo() {
  /* =====================
     Form state
     ===================== */
  const [brand, setBrand] = useState("NOVAWARE");
  const [name, setName] = useState("ChefPro Pan");
  const [material, setMaterial] = useState("Tri-ply steel");
  const [size, setSize] = useState("28cm");
  const [category, setCategory] = useState("Kitchen & Dining");

  /* =====================
     Results + UI state
     ===================== */
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [listingVersionId, setListingVersionId] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedExport | null>(null);

  /* ----- Ads UI state ----- */
  const [region, setRegion] = useState<"NA" | "EU" | "FE">("NA");
  const [profiles, setProfiles] = useState<AdsProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<any[] | null>(null);

  /* ----- Ads connect banner ----- */
  const [adsConnected, setAdsConnected] = useState<boolean | null>(null);
  const [adsError, setAdsError] = useState<string | null>(null);

  const apiUpHref = useMemo(() => `${API_BASE}/api/health`, []);

  // Warm up the API on page load (helps Render free plan)
  useEffect(() => {
    fetch(`${API_BASE}/api/health`).catch(() => {});
  }, []);

  // Detect if the *new tab* finished OAuth and redirected back with flags
  useEffect(() => {
    if (typeof window === "undefined") return;
    const qs = new URLSearchParams(window.location.search);
    const ac = qs.get("ads_connected");
    const err = qs.get("error");
    if (ac === "1") {
      setAdsConnected(true);
      setAdsError(null);
    } else if (ac === "0") {
      setAdsConnected(false);
      setAdsError(err || "Amazon Ads connection failed");
    }
  }, []);

  /* =====================
     Generate -> Save Version
     ===================== */
  async function callGenerate() {
    setBusy(true);
    setError(null);
    setFeed(null);
    setListingVersionId(null);
    try {
      const genBody = { attributes: { brand, name, material, size }, category };

      const res = await fetch(`${API_BASE}/api/listings/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        mode: "cors",
        body: JSON.stringify(genBody),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`API ${res.status}: ${text}`);
      }

      const genJson = await res.json();
      const v: Variant[] = Array.isArray(genJson?.variants) ? genJson.variants : [];
      setVariants(v);

      // Save first variant for exporting
      if (v[0]) {
        const saveRes = await fetch(`${API_BASE}/api/listings/save-version`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          mode: "cors",
          body: JSON.stringify({
            productId: "SKU-DEMO",
            status: "draft",
            title: v[0].title,
            bullets: v[0].bullets,
            description: v[0].description,
            search_terms: (v[0].search_terms ?? "")
              .split(/[;,]/)
              .map((s) => s.trim())
              .join(";"),
            compliance: { flags: [] },
          }),
        });

        if (!saveRes.ok) {
          const text = await saveRes.text();
          throw new Error(`Save ${saveRes.status}: ${text}`);
        }

        const saved = await saveRes.json();
        setListingVersionId(saved.id);
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  /* =====================
     Export & Validate
     ===================== */
  async function callExport() {
    if (!listingVersionId) {
      setError("Generate first — no saved listingVersionId.");
      return;
    }
    setBusy(true);
    setError(null);
    setFeed(null);
    try {
      const res = await fetch(`${API_BASE}/api/feeds/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingVersionId }),
      });
      if (!res.ok) throw new Error(await res.text());
      const json = (await res.json()) as FeedExport;
      setFeed(json);
    } catch (e: any) {
      setError(e?.message ?? "Feed export failed");
    } finally {
      setBusy(false);
    }
  }

  /* =====================
     Amazon Ads — OAuth + Profiles + Campaigns
     ===================== */

  function getReturnTo(): string {
    if (typeof window === "undefined") return "https://sellerpilot.in";
    return window.location.origin; // e.g. https://sellerpilot.in
  }

  // OPEN CONSENT IN NEW TAB and send returnTo so the new tab lands back on our site
  function connectAdsInNewTab() {
    const returnTo = encodeURIComponent(getReturnTo());
    const url = `${API_BASE}/api/auth/amazon/init?region=${region}&returnTo=${returnTo}`;
    window.open(url, "_blank"); // new tab; keep this tab here
  }

  async function callProfiles() {
    setBusy(true);
    setError(null);
    setProfiles([]);
    setSelectedProfileId(null);
    setCampaigns(null);
    try {
      const res = await fetch(`${API_BASE}/api/ads/profiles?region=${region}`, {
        headers: { "x-user-id": "demo-user" },
      });
      if (!res.ok) throw new Error(await res.text());
      const json = await res.json();
      const list: AdsProfile[] = Array.isArray(json?.profiles) ? json.profiles : [];
      setProfiles(list);
      if (list.length === 1 && list[0].profileId) {
        setSelectedProfileId(String(list[0].profileId));
      }
    } catch (e: any) {
      setError(e?.message ?? "Profiles call failed");
    } finally {
      setBusy(false);
    }
  }

  async function callCampaigns() {
    if (!selectedProfileId) {
      setError("Select a profile first.");
      return;
    }
    setBusy(true);
    setError(null);
    setCampaigns(null);
    try {
      const url = `${API_BASE}/api/ads/campaigns?region=${region}&profileId=${encodeURIComponent(
        selectedProfileId,
      )}`;
      const res = await fetch(url, {
        headers: { "x-user-id": "demo-user" },
      });
      const text = await res.text();
      if (!res.ok) throw new Error(text);
      const json = JSON.parse(text);
      setCampaigns(Array.isArray(json?.campaigns) ? json.campaigns : [json?.campaigns ?? {}]);
    } catch (e: any) {
      setError(e?.message ?? "Campaigns call failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Head>
        <title>SellerPilot — Demo</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      {/* Top bar (Amazon navy) */}
      <header className="bg-amazon-navy text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="h-7 w-7 rounded-lg bg-amazon-orange" />
            <span className="text-lg font-semibold tracking-tight">SellerPilot</span>
          </div>
          <div className="text-sm opacity-80">
            API:{" "}
            <a className="underline hover:opacity-100" href={apiUpHref} target="_blank" rel="noreferrer">
              {API_BASE}
            </a>
          </div>
        </div>
      </header>

      {/* OAuth status banner */}
      {adsConnected === true && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm px-6 py-3">
          ✅ Amazon Ads connected. You can now fetch profiles & campaigns.
        </div>
      )}
      {adsConnected === false && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-6 py-3">
          ⚠️ Amazon Ads not connected{adsError ? `: ${adsError}` : ""}.
        </div>
      )}

      {/* Hero */}
      <section className="bg-gradient-to-b from-white to-amazon-cloud/70 border-b border-gray-200">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <h1 className="text-4xl font-semibold tracking-tight text-amazon-black">
            AI Listings & Amazon Ads — elegantly simple
          </h1>
          <p className="mt-3 max-w-2xl text-gray-600">
            Minimal UI, clear actions, and Amazon-brand accents. Generate a listing, validate the feed, and peek at Ads profiles — all from one
            clean screen.
          </p>
        </div>
      </section>

      {/* Content grid */}
      <main className="mx-auto max-w-6xl px-6 py-10 grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Generate card */}
        <section className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Generate Listing</h2>
            <span className="text-xs text-gray-500">{busy ? "Working…" : "Idle"}</span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500">Brand</label>
              <input className="input mt-1" value={brand} onChange={(e) => setBrand(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-gray-500">Product Name</label>
              <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-gray-500">Material</label>
              <input className="input mt-1" value={material} onChange={(e) => setMaterial(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-gray-500">Size</label>
              <input className="input mt-1" value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-gray-500">Category</label>
              <input className="input mt-1" value={category} onChange={(e) => setCategory(e.target.value)} />
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button disabled={busy} onClick={callGenerate} className="btn btn-primary">
              {busy ? "Generating…" : "Generate with AI"}
            </button>
            {listingVersionId && (
              <span className="text-xs text-gray-500">Saved ListingVersion: {listingVersionId}</span>
            )}
          </div>

          {/* Variants */}
          <div className="mt-6">
            <h3 className="text-sm font-medium text-gray-700">Variants ({variants.length})</h3>
            {variants.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
                No variants yet — click <span className="font-medium">Generate with AI</span>.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-4">
                {variants.map((v, i) => (
                  <div key={i} className="rounded-xl border border-gray-200 p-5 hover:shadow-sm transition">
                    <div className="font-semibold">{v.title}</div>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
                      {v.bullets.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                    <p className="mt-2 text-sm text-gray-600">{v.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </section>

        {/* Actions side column */}
        <aside className="space-y-8">
          {/* Export Feed */}
          <div className="card p-6">
            <h2 className="text-xl font-semibold">Export Feed</h2>
            <p className="mt-2 text-sm text-gray-600">Validates JSON against Amazon’s Listings Feed v2 schema.</p>
            <button disabled={busy} onClick={callExport} className="btn btn-primary mt-4 w-full">
              {busy ? "Validating…" : "Export & Validate"}
            </button>

            {feed && (
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm">
                    Schema:{" "}
                    {feed.schema_ok ? (
                      <span className="font-semibold text-green-600">OK</span>
                    ) : (
                      <span className="font-semibold text-red-600">Invalid</span>
                    )}
                  </div>
                </div>
                <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-gray-50 p-3 text-xs">
                  {JSON.stringify(feed, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Amazon Ads */}
          <div className="card p-6">
            <h2 className="text-xl font-semibold">Amazon Ads</h2>
            <p className="mt-2 text-sm text-gray-600">Connect and view ad profiles & campaigns.</p>

            {/* Connect + region + profiles */}
            <div className="mt-3 flex items-center gap-2">
              <button onClick={connectAdsInNewTab} className="btn">Connect Amazon Ads</button>
              <select className="input" value={region} onChange={(e) => setRegion(e.target.value as any)}>
                <option value="NA">NA</option>
                <option value="EU">EU</option>
                <option value="FE">FE</option>
              </select>
              <button disabled={busy} onClick={callProfiles} className="btn btn-primary">
                {busy ? "Checking…" : "Check Profiles"}
              </button>
            </div>

            {/* Profiles list */}
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-700">Profiles</h3>
              {profiles.length === 0 ? (
                <div className="mt-2 rounded-xl border border-dashed border-gray-300 p-5 text-center text-gray-500">
                  None found yet.
                </div>
              ) : (
                <ul className="mt-2 space-y-2">
                  {profiles.map((p, i) => {
                    const pid = String(p.profileId);
                    const label =
                      p.accountInfo?.name
                        ? `${p.accountInfo.name} (${pid})`
                        : `${pid} — ${p.countryCode ?? ""}`;
                    return (
                      <li key={i} className="rounded-xl border border-gray-200 p-3 text-sm flex items-center justify-between">
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="profile"
                            value={pid}
                            checked={selectedProfileId === pid}
                            onChange={() => setSelectedProfileId(pid)}
                          />
                          <span>{label}</span>
                        </label>
                        <span className="text-xs text-gray-500">
                          {p.currencyCode ?? ""} • {p.timezone ?? ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Campaigns */}
            <div className="mt-4">
              <button
                disabled={busy || !selectedProfileId}
                onClick={callCampaigns}
                className="btn w-full"
              >
                {busy ? "Loading Campaigns…" : selectedProfileId ? "View Campaigns" : "Select a profile"}
              </button>

              {campaigns && (
                <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-gray-50 p-3 text-xs">
                  {JSON.stringify(campaigns, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Footer */}
      <footer className="bg-amazon-cloud">
        <div className="mx-auto max-w-6xl px-6 py-8 text-center text-xs text-gray-600">
          © {new Date().getFullYear()} SellerPilot — minimal, focused, fast. Colors inspired by Amazon.
        </div>
      </footer>
    </>
  );
}
