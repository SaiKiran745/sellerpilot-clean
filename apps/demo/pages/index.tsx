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

/* =====================
   Small UI helpers
   ===================== */
function classNames(...xs: Array<string | false | null | undefined>) {
  return xs.filter(Boolean).join(" ");
}

export default function Demo() {
  /* ----- Form state ----- */
  const [brand, setBrand] = useState("NOVAWARE");
  const [name, setName] = useState("ChefPro Pan");
  const [material, setMaterial] = useState("Tri-ply steel");
  const [size, setSize] = useState("28cm");
  const [category, setCategory] = useState("Kitchen & Dining");

  /* ----- Results + UI state ----- */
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

  /* ----- Connection toast (auto-hide) ----- */
  const [toast, setToast] = useState<null | { kind: "ok" | "err"; text: string }>(null);

  const apiUpHref = useMemo(() => `${API_BASE}/api/health`, []);

  // Warm up the API on page load (helps Render free plan)
  useEffect(() => {
    fetch(`${API_BASE}/api/health`).catch(() => {});
  }, []);

  // Read query params for ads_connected and show a toast for 5s, then clean URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const connected = url.searchParams.get("ads_connected");
    const err = url.searchParams.get("error");

    if (connected === "1") {
      setToast({ kind: "ok", text: "✅ Amazon Ads connected. You can now fetch profiles & campaigns." });
      // Auto-hide in 5s
      const t = setTimeout(() => setToast(null), 5000);
      // Clean URL immediately
      url.searchParams.delete("ads_connected");
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());
      return () => clearTimeout(t);
    }
    if (connected === "0" || err) {
      setToast({ kind: "err", text: "Could not connect Amazon Ads. Please try again." });
      const t = setTimeout(() => setToast(null), 5000);
      url.searchParams.delete("ads_connected");
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());
      return () => clearTimeout(t);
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
  function connectAds() {
    // Start LWA in NEW TAB, return to current site
    const returnTo = window.location.origin;
    const url = `${API_BASE}/api/auth/amazon/init?region=${region}&returnTo=${encodeURIComponent(returnTo)}`;
    window.open(url, "_blank", "noopener,noreferrer");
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
      const res = await fetch(url, { headers: { "x-user-id": "demo-user" } });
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
     “Liquid glass” tokens (pure Tailwind)
     ===================== */
  const shellBg =
    "min-h-screen bg-gradient-to-br from-[#111827] via-[#0b0f17] to-[#0a0e14]"; // deep slate gradient
  const glass =
    "backdrop-blur-xl bg-white/5 ring-1 ring-white/10 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.6)]";
  const glassCard = classNames("rounded-2xl", "p-6", glass);
  const glassPill = classNames(
    "rounded-xl px-3 py-1 text-xs",
    "bg-white/10 ring-1 ring-white/15",
  );
  const primaryBtn =
    "btn btn-primary transition will-change-transform hover:scale-[1.01] active:scale-[0.99]";
  const subtleBtn =
    "btn transition bg-white/10 hover:bg-white/15 ring-1 ring-white/15";

  return (
    <>
      <Head>
        <title>SellerPilot — Demo</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      {/* App Shell */}
      <div className={shellBg}>
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-black/40 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="h-7 w-7 rounded-xl bg-[#ff9900]/90 ring-2 ring-white/20" />
              <span className="text-[15px] font-semibold tracking-tight text-white/90">
                SellerPilot
              </span>
              <span className={glassPill}>Preview</span>
            </div>
            <div className="text-xs text-white/70">
              API:{" "}
              <a
                className="underline decoration-white/30 underline-offset-4 hover:text-white"
                href={apiUpHref}
                target="_blank"
                rel="noreferrer"
              >
                {API_BASE}
              </a>
            </div>
          </div>
        </header>

        {/* Floating toast (auto hides in 5s) */}
        {toast && (
          <div className="fixed right-6 top-20 z-40">
            <div
              className={classNames(
                "rounded-xl px-4 py-3 text-sm",
                "shadow-xl",
                "ring-1",
                toast.kind === "ok" ? "ring-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "ring-rose-400/40 bg-rose-500/15 text-rose-200",
                "backdrop-blur-xl"
              )}
            >
              {toast.text}
            </div>
          </div>
        )}

        {/* Hero */}
        <section className="border-b border-white/10">
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="text-4xl font-semibold tracking-tight text-white">
              AI Listings & Amazon Ads — elegantly simple
            </h1>
            <p className="mt-3 max-w-2xl text-white/70">
              Minimal UI, clear actions, and Amazon-inspired accents. Generate a listing, validate the feed, and view Ads profiles & campaigns — fast.
            </p>
          </div>
        </section>

        {/* Content grid */}
        <main className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-6 py-10 lg:grid-cols-3">
          {/* Generate card */}
          <section className={classNames(glassCard, "lg:col-span-2")}>
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold text-white">Generate Listing</h2>
              <span className="text-xs text-white/60">{busy ? "Working…" : "Idle"}</span>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4">
              {[
                { label: "Brand", value: brand, set: setBrand },
                { label: "Product Name", value: name, set: setName },
                { label: "Material", value: material, set: setMaterial },
                { label: "Size", value: size, set: setSize },
              ].map((f, i) => (
                <div key={i}>
                  <label className="text-xs text-white/60">{f.label}</label>
                  <input
                    className="input mt-1 bg-white/5 text-white placeholder-white/40 ring-1 ring-white/10 focus:ring-[#ff9900]/40"
                    value={f.value}
                    onChange={(e) => f.set(e.target.value)}
                  />
                </div>
              ))}
              <div className="col-span-2">
                <label className="text-xs text-white/60">Category</label>
                <input
                  className="input mt-1 bg-white/5 text-white placeholder-white/40 ring-1 ring-white/10 focus:ring-[#ff9900]/40"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button disabled={busy} onClick={callGenerate} className={primaryBtn}>
                {busy ? "Generating…" : "Generate with AI"}
              </button>
              {listingVersionId && (
                <span className="text-xs text-white/60">
                  Saved ListingVersion: <span className="text-white/80">{listingVersionId}</span>
                </span>
              )}
            </div>

            {/* Variants */}
            <div className="mt-6">
              <h3 className="text-sm font-medium text-white/80">Variants ({variants.length})</h3>
              {variants.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-dashed border-white/15 p-8 text-center text-white/50">
                  No variants yet — click <span className="font-medium text-white/70">Generate with AI</span>.
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-4">
                  {variants.map((v, i) => (
                    <div key={i} className={classNames(glass, "rounded-2xl p-5 hover:bg-white/6 transition")}>
                      <div className="font-semibold text-white">{v.title}</div>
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

          {/* Side column */}
          <aside className="space-y-8">
            {/* Export Feed */}
            <div className={glassCard}>
              <h2 className="text-xl font-semibold text-white">Export Feed</h2>
              <p className="mt-2 text-sm text-white/70">
                Validates JSON against Amazon’s Listings Feed v2 schema.
              </p>
              <button disabled={busy} onClick={callExport} className={classNames(primaryBtn, "mt-4 w-full")}>
                {busy ? "Validating…" : "Export & Validate"}
              </button>

              {feed && (
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-white/80">
                      Schema:{" "}
                      {feed.schema_ok ? (
                        <span className="font-semibold text-emerald-300">OK</span>
                      ) : (
                        <span className="font-semibold text-rose-300">Invalid</span>
                      )}
                    </div>
                  </div>
                  <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-white/80 ring-1 ring-white/10">
                    {JSON.stringify(feed, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Amazon Ads */}
            <div className={glassCard}>
              <h2 className="text-xl font-semibold text-white">Amazon Ads</h2>
              <p className="mt-2 text-sm text-white/70">Connect and view ad profiles & campaigns.</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button onClick={connectAds} className={subtleBtn}>
                  Connect Amazon Ads
                </button>
                <select
                  className="input bg-white/5 text-white ring-1 ring-white/10"
                  value={region}
                  onChange={(e) => setRegion(e.target.value as any)}
                >
                  <option value="NA">NA</option>
                  <option value="EU">EU</option>
                  <option value="FE">FE</option>
                </select>
                <button disabled={busy} onClick={callProfiles} className={primaryBtn}>
                  {busy ? "Checking…" : "Check Profiles"}
                </button>
              </div>

              {/* Profiles */}
              <div className="mt-4">
                <h3 className="text-sm font-medium text-white/80">Profiles</h3>
                {profiles.length === 0 ? (
                  <div className="mt-2 rounded-2xl border border-dashed border-white/15 p-5 text-center text-white/50">
                    None found yet.
                  </div>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {profiles.map((p, i) => {
                      const pid = String(p.profileId);
                      const label = p.accountInfo?.name ? `${p.accountInfo.name} (${pid})` : `${pid} — ${p.countryCode ?? ""}`;
                      return (
                        <li
                          key={i}
                          className={classNames(
                            "flex items-center justify-between rounded-2xl p-3",
                            "ring-1 ring-white/10 bg-white/5 hover:bg-white/7 transition"
                          )}
                        >
                          <label className="flex items-center gap-2 text-white/80">
                            <input
                              type="radio"
                              name="profile"
                              value={pid}
                              checked={selectedProfileId === pid}
                              onChange={() => setSelectedProfileId(pid)}
                            />
                            <span>{label}</span>
                          </label>
                          <span className="text-xs text-white/60">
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
                  className={classNames(subtleBtn, "w-full")}
                >
                  {busy ? "Loading Campaigns…" : selectedProfileId ? "View Campaigns" : "Select a profile"}
                </button>

                {campaigns && (
                  <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-white/80 ring-1 ring-white/10">
                    {JSON.stringify(campaigns, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          </aside>
        </main>

        {/* Footer */}
        <footer className="border-t border-white/10">
          <div className="mx-auto max-w-6xl px-6 py-8 text-center text-xs text-white/60">
            © {new Date().getFullYear()} SellerPilot — minimal, focused, fast.
          </div>
        </footer>
      </div>
    </>
  );
}
