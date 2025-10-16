// apps/demo/pages/index.tsx
import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";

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

  /* ----- OAuth toast (5s) ----- */
  const [adsToast, setAdsToast] = useState<null | { kind: "ok" | "err"; msg: string }>(null);
  const toastTimer = useRef<NodeJS.Timeout | null>(null);

  const apiUpHref = useMemo(() => `${API_BASE}/api/health`, []);

  // Warm up the API on page load (helps Render free plan)
  useEffect(() => {
    fetch(`${API_BASE}/api/health`).catch(() => {});
  }, []);

  // Read ?ads_connected=1 from callback and show a 5s toast
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const connected = url.searchParams.get("ads_connected");
    const err = url.searchParams.get("error");
    if (connected === "1") {
      setAdsToast({ kind: "ok", msg: "✅ Amazon Ads connected. You can now fetch profiles & campaigns." });
      // remove the params from the URL so it doesn't re-trigger on refresh
      url.searchParams.delete("ads_connected");
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());
    } else if (connected === "0") {
      setAdsToast({ kind: "err", msg: `Ads connection failed: ${err ?? "unknown error"}` });
      url.searchParams.delete("ads_connected");
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  // Hide toast after 5 seconds
  useEffect(() => {
    if (!adsToast) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setAdsToast(null), 5000);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [adsToast]);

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
  function connectAdsPopup() {
    const returnTo = encodeURIComponent(window.location.href);
    const url = `${API_BASE}/api/auth/amazon/init?region=${region}&returnTo=${returnTo}`;

    const w = 600;
    const h = 750;
    const left = window.screenX + (window.outerWidth - w) / 2;
    const top = window.screenY + (window.outerHeight - h) / 2;
    const popup = window.open(
      url,
      "sellerpilot_ads_consent",
      `popup=yes,width=${w},height=${h},left=${left},top=${top}`,
    );
    if (!popup) {
      // Fallback to same-tab if popup blocked
      window.location.href = url;
    }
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

  /* =====================
     Glass presets
     ===================== */
  const glass =
    "backdrop-blur-2xl bg-white/5 border border-white/10 rounded-3xl shadow-[0_30px_80px_-20px_rgba(255,153,0,0.15)]";
  const glassHover =
    "hover:bg-white/7 hover:border-white/15 transition-all duration-500 ease-out";
  const inputClass =
    "input mt-1 w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-amber-500/30";
  const btnBase =
    "btn relative overflow-hidden rounded-full px-4 py-2 font-semibold";
  const btnPrimary =
    btnBase +
    " bg-gradient-to-tr from-amber-400 to-amber-300 text-amber-950 shadow-lg hover:shadow-xl transition-all";
  const btnGhost =
    btnBase +
    " bg-white/8 border border-white/15 text-white hover:bg-white/12 transition-all";

  return (
    <>
      <Head>
        <title>SellerPilot — Demo</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      {/* Ambient gradients */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute -top-24 left-1/2 h-[60vh] w-[80vw] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,_rgba(255,153,0,0.12),_transparent_60%)]" />
        <div className="absolute bottom-0 right-0 h-[50vh] w-[60vw] rounded-full bg-[radial-gradient(ellipse_at_center,_rgba(20,110,180,0.10),_transparent_60%)]" />
      </div>

      {/* Top bar */}
      <header className="bg-[#131921]/70 backdrop-blur supports-[backdrop-filter]:backdrop-blur sticky top-0 z-20 border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="h-7 w-7 rounded-lg bg-[#FF9900]" />
            <span className="text-lg font-semibold tracking-tight">SellerPilot</span>
          </div>
          <div className="text-xs opacity-80">
            API:{" "}
            <a
              className="underline hover:opacity-100"
              href={apiUpHref}
              target="_blank"
              rel="noreferrer"
            >
              {API_BASE}
            </a>
          </div>
        </div>
      </header>

      {/* Toast */}
      {adsToast && (
        <div className="fixed left-1/2 top-4 z-30 -translate-x-1/2">
          <div
            className={`${glass} ${glassHover} px-4 py-3 text-sm text-white`}
          >
            {adsToast.msg}
          </div>
        </div>
      )}

      {/* Hero */}
      <section className="border-b border-white/10 bg-gradient-to-b from-transparent to-white/5">
        <div className="mx-auto max-w-6xl px-6 py-10 text-white">
          <h1 className="text-4xl font-semibold tracking-tight">AI Listings & Amazon Ads — elegantly simple</h1>
          <p className="mt-3 max-w-2xl text-white/70">
            Minimal UI, clear actions, and Amazon-brand accents. Generate a listing, validate the feed,
            and peek at Ads profiles — all from one clean screen.
          </p>
        </div>
      </section>

      {/* Content grid: Left (Generate) | Right (Export + Ads) */}
      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-6 py-8 lg:grid-cols-3">
        {/* LEFT: Generate (span 2) */}
        <section className={`${glass} ${glassHover} p-6 lg:col-span-2`}>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">Generate Listing</h2>
            <span className="text-xs text-white/60">{busy ? "Working…" : "Idle"}</span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-white/60">Brand</label>
              <input className={inputClass} value={brand} onChange={(e) => setBrand(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-white/60">Product Name</label>
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-white/60">Material</label>
              <input className={inputClass} value={material} onChange={(e) => setMaterial(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-white/60">Size</label>
              <input className={inputClass} value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-white/60">Category</label>
              <input className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} />
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button disabled={busy} onClick={callGenerate} className={btnPrimary}>
              {busy ? "Generating…" : "Generate with AI"}
            </button>
            {listingVersionId && (
              <span className="text-xs text-white/60">
                Saved ListingVersion: {listingVersionId}
              </span>
            )}
          </div>

          {/* Variants */}
          <div className="mt-6">
            <h3 className="text-sm font-medium text-white/80">
              Variants ({variants.length})
            </h3>
            {variants.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-white/15 bg-white/5 p-8 text-center text-white/60">
                No variants yet — click <span className="font-medium text-white">Generate with AI</span>.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-4">
                {variants.map((v, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-white/10 bg-white/5 p-5 text-white hover:bg-white/7"
                  >
                    <div className="font-semibold">{v.title}</div>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/80">
                      {v.bullets.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                    <p className="mt-2 text-sm text-white/70">{v.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p className="mt-4 text-sm text-rose-300">{error}</p>}
        </section>

        {/* RIGHT: Export Feed + Amazon Ads (stacked) */}
        <aside className="flex flex-col gap-6">
          {/* Export Feed */}
          <div className={`${glass} ${glassHover} p-6`}>
            <h2 className="text-xl font-semibold text-white">Export Feed</h2>
            <p className="mt-2 text-sm text-white/70">
              Validates JSON against Amazon’s Listings Feed v2 schema.
            </p>
            <button disabled={busy} onClick={callExport} className={`${btnPrimary} mt-4 w-full`}>
              {busy ? "Validating…" : "Export & Validate"}
            </button>

            {feed && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-white">
                  <div className="text-sm">
                    Schema:{" "}
                    {feed.schema_ok ? (
                      <span className="font-semibold text-green-400">OK</span>
                    ) : (
                      <span className="font-semibold text-red-400">Invalid</span>
                    )}
                  </div>
                </div>
                <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-white/90">
                  {JSON.stringify(feed, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Amazon Ads */}
          <div className={`${glass} ${glassHover} p-6`}>
            <h2 className="text-xl font-semibold text-white">Amazon Ads</h2>
            <p className="mt-2 text-sm text-white/70">Connect and view ad profiles & campaigns.</p>

            {/* Connect + Region + Profiles button */}
            <div className="mt-3 flex items-center gap-2">
              <button onClick={connectAdsPopup} className={btnGhost}>
                Connect Amazon Ads
              </button>
              <select
                className="bg-white/5 text-white border border-white/10 rounded-xl px-3 py-2"
                value={region}
                onChange={(e) => setRegion(e.target.value as any)}
              >
                <option value="NA">NA</option>
                <option value="EU">EU</option>
                <option value="FE">FE</option>
              </select>
              <button disabled={busy} onClick={callProfiles} className={btnPrimary}>
                {busy ? "Checking…" : "Check Profiles"}
              </button>
            </div>

            {/* Profiles */}
            <div className="mt-4">
              <h3 className="text-sm font-medium text-white/80">Profiles</h3>
              {profiles.length === 0 ? (
                <div className="mt-2 rounded-xl border border-dashed border-white/15 bg-white/5 p-5 text-center text-white/60">
                  None found yet.
                </div>
              ) : (
                <ul className="mt-2 space-y-2">
                  {profiles.map((p, i) => {
                    const pid = String(p.profileId);
                    const label = p.accountInfo?.name
                      ? `${p.accountInfo.name} (${pid})`
                      : `${pid} — ${p.countryCode ?? ""}`;
                    const sub = `${p.currencyCode ?? ""} • ${p.timezone ?? ""}`;
                    return (
                      <li
                        key={i}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-white"
                      >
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
                        <span className="text-xs text-white/60">{sub}</span>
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
                className={`${btnGhost} w-full`}
              >
                {busy ? "Loading Campaigns…" : selectedProfileId ? "View Campaigns" : "Select a profile"}
              </button>

              {campaigns && (
                <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-white/90">
                  {JSON.stringify(campaigns, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-white/5">
        <div className="mx-auto max-w-6xl px-6 py-8 text-center text-xs text-white/70">
          © {new Date().getFullYear()} SellerPilot — minimal, focused, fast.
        </div>
      </footer>
    </>
  );
}
