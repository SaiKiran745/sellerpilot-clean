import Head from "next/head";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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

  /* ----- Toast (auto-hide) ----- */
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const showToast = useCallback((kind: "success" | "error", text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ kind, text });
    toastTimerRef.current = setTimeout(() => setToast(null), 5000); // 5s max
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const apiUpHref = useMemo(() => `${API_BASE}/api/health`, []);

  // Warm up the API on page load (helps Render free plan)
  useEffect(() => {
    fetch(`${API_BASE}/api/health`).catch(() => {});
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
     Amazon Ads — OAuth (popup) + Profiles + Campaigns
     ===================== */
  const handleOAuthMessage = useCallback(
    (event: MessageEvent) => {
      // In production, check event.origin against your site origin if you want to restrict.
      const data = event.data || {};
      if (typeof data !== "object") return;
      if ("success" in data) {
        if (data.success) {
          showToast("success", "✅ Amazon Ads connected. You can now fetch profiles & campaigns.");
        } else {
          showToast("error", "⚠️ Amazon Ads connection failed.");
        }
      }
    },
    [showToast],
  );

  useEffect(() => {
    window.addEventListener("message", handleOAuthMessage);
    return () => window.removeEventListener("message", handleOAuthMessage);
  }, [handleOAuthMessage]);

  function connectAdsPopup() {
    const returnTo = window.location.origin;
    const url = `${API_BASE}/api/auth/amazon/init?type=ads&region=${region}&mode=popup&returnTo=${encodeURIComponent(
      returnTo,
    )}`;
    window.open(url, "_blank", "width=600,height=700");
  }

  async function callProfiles() {
    setBusy(true);
    setError(null);
    setProfiles([]);
    setSelectedProfileId(null);
    setCampaigns(null);
    try {
      const res = await fetch(`${API_BASE}/api/ads/profiles?region=${region}`, {
        headers: { "x-user-id": "demo-user" }, // demo header your API expects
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

  return (
    <>
      <Head>
        <title>SellerPilot</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      {/* Background glow */}
      <div className="hero-gradient" />

      {/* Toast */}
      {toast && (
        <div className={`toast ${toast.kind === "success" ? "toast-success" : "toast-error"}`}>
          {toast.text}
        </div>
      )}

      <div className="container">
        {/* Header with floating shapes */}
        <div className="header">
          <div className="floating-shapes">
            <div className="shape shape-1"></div>
            <div className="shape shape-2"></div>
            <div className="shape shape-3"></div>
            <div className="shape shape-4"></div>
            <div className="shape shape-5"></div>
            <div className="shape shape-6"></div>
          </div>
          <h1 className="logo">SellerPilot</h1>
          <p className="tagline">AI Listings & Amazon Ads — elegantly simple</p>
          <a className="api-badge" href={apiUpHref} target="_blank" rel="noreferrer">
            <span>⚡</span>
            <span>{API_BASE.replace(/^https?:\/\//, "")}</span>
          </a>
        </div>

        {/* Intro: what SellerPilot is and how to try the demo */}
        <section className="intro" aria-labelledby="intro-title">
          <h2 id="intro-title" className="intro-title">What is SellerPilot?</h2>
          <p className="intro-lead">
            SellerPilot automates Amazon catalog work for sellers. It turns a few product details into a
            ready-to-submit listing, checks it against Amazon&apos;s listing rules and feed schema, and connects to
            a seller&apos;s Amazon account to manage ads.
          </p>

          <ol className="intro-steps">
            <li className="intro-step">
              <span className="intro-step-num">1</span>
              <div>
                <h3>Describe the product</h3>
                <p>Enter a brand, product name, material, size and category. The demo comes pre-filled.</p>
              </div>
            </li>
            <li className="intro-step">
              <span className="intro-step-num">2</span>
              <div>
                <h3>Generate with AI</h3>
                <p>OpenAI structured outputs write the title, bullets and description as predictable fields.</p>
              </div>
            </li>
            <li className="intro-step">
              <span className="intro-step-num">3</span>
              <div>
                <h3>Validate and export</h3>
                <p>The listing feed is checked against a JSON Schema before it goes to the Selling Partner API.</p>
              </div>
            </li>
          </ol>

          <div className="intro-stats">
            <div className="intro-stat">
              <strong>~45 to under 10 min</strong>
              <span>time to list a product</span>
            </div>
            <div className="intro-stat">
              <strong>0 rejections</strong>
              <span>across 1,000+ submitted feeds</span>
            </div>
            <div className="intro-stat">
              <strong>40% less</strong>
              <span>manual data entry</span>
            </div>
          </div>

          <p className="intro-footer">
            Try it below: click <em>Generate with AI</em>, then <em>Export &amp; Validate</em>. Built by Sai Kiran Yarramasu
            with Next.js, TypeScript, PostgreSQL, the OpenAI API and the Amazon SP-API.{" "}
            <a href="https://github.com/SaiKiran745/sellerpilot-clean" target="_blank" rel="noreferrer">
              View the code on GitHub
            </a>
          </p>
        </section>

        {/* Grid */}
        <div className="grid">
          {/* LEFT: Generate Listing */}
          <div className="card card-generate">
            <div className="card-header">
              <div className="card-icon">
                <div className="icon-ai">◆</div>
              </div>
              <div>
                <h2 className="card-title">Generate Listing</h2>
              </div>
              <span className="status-badge">{busy ? "Working…" : "Idle"}</span>
            </div>

            <div className="form-group">
              <label className="form-label">Brand</label>
              <input
                type="text"
                className="form-input"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Enter brand name"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Product Name</label>
              <input
                type="text"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter product name"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Material</label>
              <input
                type="text"
                className="form-input"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="Enter material"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Size</label>
              <input
                type="text"
                className="form-input"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="Enter size"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Category</label>
              <input
                type="text"
                className="form-input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Enter category"
              />
            </div>

            <div className="action-buttons">
              <button className="btn btn-primary" disabled={busy} onClick={callGenerate}>
                {busy ? "Generating…" : "Generate with AI"}
              </button>
            </div>

            <div className="variants-section">
              <h3 className="variants-title">Variants ({variants.length})</h3>

              {variants.length === 0 ? (
                <p className="variants-empty">No variants yet — click Generate with AI</p>
              ) : (
                <div className="variants-list">
                  {variants.map((v, i) => (
                    <div key={i} className="variant">
                      <div className="variant-title">{v.title}</div>
                      <ul className="variant-bullets">
                        {v.bullets.map((b, j) => (
                          <li key={j}>{b}</li>
                        ))}
                      </ul>
                      <p className="variant-desc">{v.description}</p>
                    </div>
                  ))}
                </div>
              )}

              {listingVersionId && (
                <div className="hint-id">Saved ListingVersion: {listingVersionId}</div>
              )}
              {error && <p className="error-text">{error}</p>}
            </div>
          </div>

          {/* RIGHT: stack Export Feed + Amazon Ads */}
          <div className="right-col">
            {/* Export Feed Card */}
            <div className="card card-export">
              <div className="card-header">
                <div className="card-icon">📦</div>
                <div>
                  <h2 className="card-title">Export Feed</h2>
                </div>
              </div>

              <p className="description">
                Validates JSON against Amazon&apos;s Listings Feed v2 schema for seamless integration.
              </p>

              <div className="action-buttons">
                <button className="btn btn-primary" disabled={busy} onClick={callExport}>
                  {busy ? "Validating…" : "Export & Validate"}
                </button>
              </div>

              {feed && (
                <div className="info-box">
                  <p>
                    Schema:{" "}
                    {feed.schema_ok ? (
                      <b style={{ color: "#4CAF50" }}>OK</b>
                    ) : (
                      <b style={{ color: "#FF6B6B" }}>Invalid</b>
                    )}
                  </p>
                  <pre className="pre">{JSON.stringify(feed, null, 2)}</pre>
                </div>
              )}
            </div>

            {/* Amazon Ads Card */}
            <div className="card card-ads">
              <div className="card-header">
                <div className="card-icon">📊</div>
                <div>
                  <h2 className="card-title">Amazon Ads</h2>
                </div>
              </div>

              <p className="description">
                Connect and view ad profiles & campaigns across all Amazon regions.
              </p>

              <div className="action-buttons">
                <button className="btn btn-secondary" onClick={connectAdsPopup}>
                  Connect Amazon Ads
                </button>

                <select
                  className="form-input"
                  value={region}
                  onChange={(e) => setRegion(e.target.value as any)}
                  style={{ maxWidth: 200 }}
                >
                  <option value="NA">NA</option>
                  <option value="EU">EU</option>
                  <option value="FE">FE</option>
                </select>

                <button className="btn btn-secondary" disabled={busy} onClick={callProfiles}>
                  {busy ? "Checking…" : "Check Profiles"}
                </button>
              </div>

              <div className="profiles-section">
                <h3 className="profiles-title">Active Profiles</h3>

                {profiles.length === 0 ? (
                  <p className="profiles-note">No profiles yet. Connect and then check profiles.</p>
                ) : (
                  <div className="profiles-grid">
                    {profiles.map((p) => {
                      const pid = String(p.profileId);
                      const label = p.accountInfo?.name ? p.accountInfo.name : pid;
                      const selected = selectedProfileId === pid;
                      return (
                        <button
                          key={pid}
                          className="profile-item"
                          onClick={() => setSelectedProfileId(pid)}
                          aria-pressed={selected}
                          style={
                            selected
                              ? {
                                  background: "rgba(255,153,0,0.1)",
                                  borderColor: "rgba(255,153,0,0.3)",
                                }
                              : undefined
                          }
                        >
                          <span className="profile-flag">🇺🇸</span>
                          <div className="profile-label">{label}</div>
                          <div className="profile-sublabel">
                            {p.currencyCode ?? ""} {p.timezone ? `• ${p.timezone}` : ""}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="action-buttons" style={{ marginTop: 8 }}>
                  <button
                    className="btn btn-primary"
                    disabled={busy || !selectedProfileId}
                    onClick={callCampaigns}
                  >
                    {busy ? "Loading Campaigns…" : selectedProfileId ? "View Campaigns" : "Select a profile"}
                  </button>
                </div>

                {campaigns && (
                  <div className="info-box">
                    <p>Fetched campaigns:</p>
                    <pre className="pre">{JSON.stringify(campaigns, null, 2)}</pre>
                  </div>
                )}
              </div>
            </div>
          </div>
          {/* /RIGHT */}
        </div>

        {/* Footer */}
        <div className="footer">
          <p className="footer-main">© {new Date().getFullYear()} SellerPilot — minimal, focused, fast</p>
          <p className="footer-sub">Colors inspired by Amazon</p>
        </div>
      </div>

      {/* ======= Styles (liquid glass) ======= */}
      <style jsx global>{`
        * { margin: 0; padding: 0; box-sizing: border-box; }
        :root {
          --amazon-orange: #ff9900;
          --amazon-dark: #131921;
          --amazon-darker: #0f1419;
          --amazon-light: #232f3e;
          --amazon-lighter: #37475a;
          --amazon-blue: #146eb4;
          --text-primary: #ffffff;
          --text-secondary: rgba(255, 255, 255, 0.7);
          --text-tertiary: rgba(255, 255, 255, 0.5);
        }
        html, body { height: 100%; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', sans-serif;
          background: var(--amazon-darker);
          color: var(--text-primary);
          min-height: 100vh;
          overflow-x: hidden;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }
        .hero-gradient {
          position: fixed; inset: 0 0 auto 0; height: 100vh; z-index: 0; pointer-events: none;
          background:
            radial-gradient(ellipse 80% 50% at 50% -20%, rgba(255,153,0,0.15) 0%, transparent 60%),
            radial-gradient(ellipse 60% 40% at 20% 80%, rgba(20,110,180,0.1) 0%, transparent 50%);
        }
        .container { max-width: 1400px; margin: 0 auto; padding: 40px 24px; position: relative; z-index: 1; }
        .header { 
          text-align: center; 
          margin-bottom: 80px; 
          animation: fadeInDown 1s cubic-bezier(0.16,1,0.3,1);
          position: relative;
          padding: 60px 0;
        }

        /* Floating shapes animation */
        .floating-shapes {
          position: absolute;
          top: 0;
          left: 50%;
          transform: translateX(-50%);
          width: 100%;
          max-width: 800px;
          height: 100%;
          pointer-events: none;
          z-index: 0;
        }

        .shape {
          position: absolute;
          border-radius: 50%;
          opacity: 0.15;
          filter: blur(40px);
          animation: float 20s infinite ease-in-out;
        }

        .shape-1 {
          width: 120px;
          height: 120px;
          background: linear-gradient(135deg, var(--amazon-orange), var(--amazon-blue));
          top: 10%;
          left: 10%;
          animation-delay: 0s;
          animation-duration: 25s;
        }

        .shape-2 {
          width: 180px;
          height: 180px;
          background: linear-gradient(135deg, var(--amazon-blue), var(--amazon-orange));
          top: 20%;
          right: 15%;
          animation-delay: 2s;
          animation-duration: 30s;
        }

        .shape-3 {
          width: 100px;
          height: 100px;
          background: linear-gradient(135deg, var(--amazon-orange), #FFD700);
          bottom: 30%;
          left: 20%;
          animation-delay: 4s;
          animation-duration: 22s;
        }

        .shape-4 {
          width: 150px;
          height: 150px;
          background: linear-gradient(135deg, var(--amazon-blue), var(--amazon-lighter));
          top: 50%;
          right: 10%;
          animation-delay: 6s;
          animation-duration: 28s;
        }

        .shape-5 {
          width: 90px;
          height: 90px;
          background: linear-gradient(135deg, #FFD700, var(--amazon-orange));
          bottom: 20%;
          right: 25%;
          animation-delay: 3s;
          animation-duration: 26s;
        }

        .shape-6 {
          width: 130px;
          height: 130px;
          background: linear-gradient(135deg, var(--amazon-lighter), var(--amazon-blue));
          top: 40%;
          left: 5%;
          animation-delay: 5s;
          animation-duration: 24s;
        }

        @keyframes float {
          0%, 100% {
            transform: translate(0, 0) rotate(0deg) scale(1);
          }
          25% {
            transform: translate(30px, -30px) rotate(90deg) scale(1.1);
          }
          50% {
            transform: translate(-20px, 40px) rotate(180deg) scale(0.9);
          }
          75% {
            transform: translate(40px, 20px) rotate(270deg) scale(1.05);
          }
        }

        .logo {
          font-size: 64px; font-weight: 700;
          background: linear-gradient(135deg, #ff9900 0%, #ffb84d 100%);
          -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
          margin-bottom: 16px; letter-spacing: -2px;
          position: relative;
          z-index: 1;
        }
        .tagline { 
          font-size: 21px; 
          color: var(--text-secondary); 
          font-weight: 400; 
          letter-spacing: -0.2px; 
          margin-bottom: 20px;
          position: relative;
          z-index: 1;
        }
        .api-badge {
          display: inline-flex; align-items: center; gap: 8px; padding: 10px 24px; border-radius: 100px;
          background: rgba(255,153,0,0.1);
          backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
          border: 1px solid rgba(255,153,0,0.2);
          font-size: 14px; color: var(--amazon-orange); font-weight: 500;
          transition: all .4s cubic-bezier(0.16,1,0.3,1); text-decoration: none;
          position: relative;
          z-index: 1;
        }
        .api-badge:hover { background: rgba(255,153,0,0.15); border-color: rgba(255,153,0,0.4); transform: translateY(-2px); }

        .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 24px; margin-bottom: 40px; }

        /* Left card stays at 6 columns */
        .card-generate { grid-column: span 6; animation: fadeInUp 1s cubic-bezier(0.16,1,0.3,1) .1s backwards; }

        /* NEW: right column wrapper to stack the two cards */
        .right-col { grid-column: span 6; display: flex; flex-direction: column; gap: 24px; }

        .card {
          background: linear-gradient(135deg, rgba(35,47,62,0.4) 0%, rgba(19,25,33,0.6) 100%);
          backdrop-filter: blur(40px) saturate(180%); -webkit-backdrop-filter: blur(40px) saturate(180%);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 28px; padding: 48px; transition: all .6s cubic-bezier(0.16,1,0.3,1);
          position: relative; overflow: hidden; opacity: 1; transform: translateY(0);
        }
        .card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px;
          background: linear-gradient(90deg, transparent 0%, var(--amazon-orange) 50%, transparent 100%);
          opacity: 0; transition: opacity .6s cubic-bezier(0.16,1,0.3,1);
        }
        .card:hover {
          transform: translateY(-8px) scale(1.01);
          border-color: rgba(255,153,0,0.2);
          background: linear-gradient(135deg, rgba(35,47,62,0.5) 0%, rgba(19,25,33,0.7) 100%);
          box-shadow: 0 30px 80px -20px rgba(255,153,0,0.3), 0 0 0 1px rgba(255,153,0,0.1);
        }
        .card:hover::before { opacity: 1; }

        /* Override old grid-span rules inside the right column */
        .right-col .card-export,
        .right-col .card-ads { grid-column: auto; }

        .card-header { display: flex; align-items: center; gap: 20px; margin-bottom: 40px; }
        .card-icon {
          width: 64px; height: 64px; border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 32px;
          background: linear-gradient(135deg, rgba(255,153,0,0.2) 0%, rgba(255,153,0,0.05) 100%);
          border: 1px solid rgba(255,153,0,0.2);
          backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
          transition: all .6s cubic-bezier(0.16,1,0.3,1);
        }
        .card:hover .card-icon { transform: scale(1.1) rotate(-5deg);
          background: linear-gradient(135deg, rgba(255,153,0,0.3) 0%, rgba(255,153,0,0.1) 100%);
        }
        .icon-ai {
          background: linear-gradient(135deg, #ff9900, #ffb84d);
          -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
          font-size: 36px;
        }
        .card-title { font-size: 32px; font-weight: 700; letter-spacing: -1px; line-height: 1.1; }
        .status-badge {
          margin-left: auto; padding: 8px 18px; border-radius: 100px; font-size: 13px; font-weight: 600; letter-spacing: .3px;
          background: rgba(76,175,80,0.1); border: 1px solid rgba(76,175,80,0.3); color: #4caf50;
        }

        .form-group { margin-bottom: 20px; }
        .form-label { display: block; margin-bottom: 12px; font-size: 15px; font-weight: 600; color: var(--text-secondary); letter-spacing: -0.2px; }
        .form-input {
          width: 100%; padding: 18px 20px; border-radius: 16px; outline: none; font-weight: 400;
          background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); color: var(--text-primary); font-size: 17px;
          transition: all .3s cubic-bezier(0.16,1,0.3,1);
        }
        .form-input:focus { background: rgba(255,255,255,0.06); border-color: var(--amazon-orange); box-shadow: 0 0 0 4px rgba(255,153,0,0.1); }
        .form-input::placeholder { color: var(--text-tertiary); }

        .btn {
          padding: 18px 36px; border: none; border-radius: 980px; font-size: 17px; font-weight: 600; cursor: pointer;
          transition: all .4s cubic-bezier(0.16,1,0.3,1); font-family: inherit; position: relative; overflow: hidden; letter-spacing: -0.2px;
          color: var(--amazon-dark);
        }
        .btn::before {
          content: ''; position: absolute; top: 50%; left: 50%; width: 0; height: 0; border-radius: 50%;
          background: rgba(255,255,255,0.15); transform: translate(-50%, -50%);
          transition: width .6s cubic-bezier(0.16,1,0.3,1), height .6s cubic-bezier(0.16,1,0.3,1);
        }
        .btn:hover::before { width: 400px; height: 400px; }

        .btn-primary {
          width: 100%;
          background: linear-gradient(135deg, #ff9900 0%, #ffb84d 100%); background-size: 200% 200%;
          box-shadow: 0 10px 30px rgba(255,153,0,0.3); z-index: 1; animation: gradientShift 3s ease infinite;
        }
        .btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 15px 40px rgba(255,153,0,0.4);
          animation: gradientShiftFast 1.5s ease infinite, buttonGlow 2s ease-in-out infinite;
        }
        .btn-primary:active { transform: translateY(0); }

        .btn-secondary {
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.1);
          color: var(--text-primary);
        }
        .btn-secondary:hover {
          background: rgba(255,255,255,0.1);
          border-color: rgba(255,153,0,0.3);
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(255,153,0,0.2);
        }

        .action-buttons { display: flex; gap: 16px; margin: 24px 0 8px; flex-wrap: wrap; }
        .action-buttons .btn { min-width: 200px; flex: 1; }

        .variants-section {
          margin-top: 24px; padding: 24px; border-radius: 20px;
          background: rgba(0,0,0,0.3); border: 1px dashed rgba(255,255,255,0.1); text-align: left;
        }
        .variants-title { font-size: 17px; font-weight: 600; margin-bottom: 12px; letter-spacing: -0.3px; }
        .variants-empty { color: var(--text-tertiary); font-size: 15px; text-align: center; }

        .variants-list { display: grid; gap: 12px; }
        .variant { padding: 16px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.03); }
        .variant-title { font-weight: 600; margin-bottom: 8px; }
        .variant-bullets { padding-left: 18px; margin: 8px 0; }
        .variant-bullets li { margin: 4px 0; color: var(--text-secondary); }
        .variant-desc { color: var(--text-secondary); }

        .hint-id { margin-top: 12px; color: var(--text-tertiary); font-size: 13px; }
        .error-text { margin-top: 12px; color: #ff6b6b; font-size: 14px; }

        .description { color: var(--text-secondary); font-size: 17px; line-height: 1.6; margin-bottom: 12px; letter-spacing: -0.2px; }
        .info-box {
          padding: 18px; background: rgba(20,110,180,0.1);
          border: 1px solid rgba(20,110,180,0.2); border-radius: 18px; margin-top: 16px;
        }
        .pre {
          margin-top: 12px; max-height: 260px; overflow: auto; font-size: 12px;
          background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
          border-radius: 12px; padding: 12px; color: var(--text-primary);
        }

        .profiles-section { margin-top: 24px; }
        .profiles-title { font-size: 24px; font-weight: 700; margin-bottom: 16px; letter-spacing: -0.5px; }
        .profiles-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; margin-bottom: 12px; }
        .profile-item {
          padding: 28px 20px; border-radius: 20px; text-align: center; transition: all .4s cubic-bezier(0.16,1,0.3,1);
          cursor: pointer; position: relative; overflow: hidden;
          background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); color: var(--text-primary);
        }
        .profile-item:hover {
          background: rgba(255,255,255,0.06);
          border-color: rgba(255,153,0,0.3);
          transform: translateY(-6px);
          box-shadow: 0 20px 40px rgba(255,153,0,0.15);
        }
        .profile-flag { font-size: 42px; margin-bottom: 12px; display: block; transition: transform .4s cubic-bezier(0.16,1,0.3,1); }
        .profile-item:hover .profile-flag { transform: scale(1.15) rotate(-5deg); }
        .profile-label { font-size: 15px; font-weight: 600; }
        .profile-sublabel { font-size: 13px; color: var(--text-tertiary); margin-top: 4px; }
        .profiles-note { text-align: left; color: var(--text-tertiary); font-size: 15px; }

        .footer {
          text-align: center; margin-top: 80px; padding: 40px;
          background: linear-gradient(135deg, rgba(35,47,62,0.3) 0%, rgba(19,25,33,0.5) 100%);
          backdrop-filter: blur(40px) saturate(180%); -webkit-backdrop-filter: blur(40px) saturate(180%);
          border: 1px solid rgba(255,255,255,0.08); border-radius: 28px; color: var(--text-secondary); font-size: 15px;
        }
        .footer-main { font-weight: 500; margin-bottom: 8px; }
        .footer-sub { font-size: 13px; color: var(--text-tertiary); }

        .toast {
          position: fixed; top: 18px; left: 50%; transform: translateX(-50%);
          padding: 12px 18px; border-radius: 100px; z-index: 20; font-weight: 600; letter-spacing: .2px;
          backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
          border: 1px solid rgba(255,255,255,0.14);
          box-shadow: 0 8px 24px rgba(0,0,0,0.25);
          animation: fadeInDown .4s ease;
        }
        .toast-success { background: rgba(76,175,80,0.15); color: #c8f7cf; border-color: rgba(76,175,80,0.35); }
        .toast-error { background: rgba(255,107,107,0.15); color: #ffd6d6; border-color: rgba(255,107,107,0.35); }

        @keyframes fadeInDown { from { opacity: 0; transform: translate(-50%, -20px); } to { opacity: 1; transform: translate(-50%, 0); } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes gradientShift {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes gradientShiftFast {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes buttonGlow {
          0% { box-shadow: 0 10px 30px rgba(255,153,0,0.3); }
          50% { box-shadow: 0 12px 36px rgba(255,153,0,0.45); }
          100% { box-shadow: 0 10px 30px rgba(255,153,0,0.3); }
        }

        /* Responsive: stack columns on tablet/mobile */

        /* Intro section */
        .intro {
          max-width: 960px; margin: -40px auto 64px; padding: 40px 48px;
          background: linear-gradient(135deg, rgba(35,47,62,0.4) 0%, rgba(19,25,33,0.6) 100%);
          border: 1px solid rgba(255,255,255,0.08); border-radius: 28px;
          animation: fadeInUp 1s cubic-bezier(0.16,1,0.3,1) backwards;
        }
        .intro-title { font-size: 32px; font-weight: 700; letter-spacing: -1px; margin-bottom: 16px; }
        .intro-lead { font-size: 18px; line-height: 1.6; color: var(--text-secondary); margin-bottom: 32px; }
        .intro-steps { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-bottom: 32px; }
        .intro-step { display: flex; gap: 14px; align-items: flex-start; }
        .intro-step h3 { font-size: 17px; font-weight: 600; margin-bottom: 6px; }
        .intro-step p { font-size: 15px; line-height: 1.5; color: var(--text-secondary); }
        .intro-step-num {
          flex: 0 0 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
          font-weight: 700; color: var(--amazon-darker); background: var(--amazon-orange);
        }
        .intro-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 28px; }
        .intro-stat {
          padding: 18px 20px; border-radius: 18px; background: rgba(255,153,0,0.06); border: 1px solid rgba(255,153,0,0.2);
          display: flex; flex-direction: column; gap: 4px;
        }
        .intro-stat strong { font-size: 20px; color: var(--amazon-orange); }
        .intro-stat span { font-size: 14px; color: var(--text-tertiary); }
        .intro-footer { font-size: 15px; line-height: 1.6; color: var(--text-secondary); }
        .intro-footer a { color: var(--amazon-orange); font-weight: 600; text-decoration: none; }
        .intro-footer a:hover { text-decoration: underline; }
        @media (max-width: 1024px) {
          .card-generate { grid-column: span 12; }
          .right-col { grid-column: span 12; }
        }
        @media (max-width: 768px) {
          .container { padding: 24px 16px; }
          .logo { font-size: 48px; }
          .tagline { font-size: 18px; }
          .card { padding: 32px 24px; }
          .card-title { font-size: 26px; }
          .action-buttons { flex-direction: column; }
          .action-buttons .btn { min-width: 100%; }
          .profiles-grid { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
          .shape { display: none; }
          .intro { padding: 28px 20px; margin-top: -24px; }
          .intro-steps, .intro-stats { grid-template-columns: 1fr; }
          .intro-title { font-size: 26px; }
        }
      `}</style>
    </>
  );
}