// apps/api/src/routes/auth_amazon.ts
import { Router } from "express";
import fetch from "node-fetch";
import { z } from "zod";

const router = Router();

/** ---------- Config / helpers ---------- */

const Region = z.enum(["NA", "EU", "FE"]);
type RegionT = z.infer<typeof Region>;

// Amazon OAuth endpoints (ads) are region-agnostic for auth; token host is global.
const LWA_AUTH_URL = "https://www.amazon.com/ap/oa";
const LWA_TOKEN_URL = process.env.AMZ_ADS_TOKEN_URL || "https://api.amazon.com/auth/o2/token";

// These must be set in Render env:
const CLIENT_ID = process.env.ADSAPI_CLIENT_ID || "";
const CLIENT_SECRET = process.env.ADSAPI_CLIENT_SECRET || "";
const REDIRECT_URI = process.env.AMZ_ADS_REDIRECT_URI || "";

/** We’ll carry state = JSON { region, returnTo } base64url-encoded */
function encodeState(s: unknown): string {
  return Buffer.from(JSON.stringify(s)).toString("base64url");
}
function decodeState(s: string | null): any | null {
  if (!s) return null;
  try {
    return JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/** ---------- Zod responses for token exchange ---------- */

const LWAOk = z
  .object({
    access_token: z.string(),
    token_type: z.string().optional(),
    expires_in: z.number().optional(),
    refresh_token: z.string().optional(),
    scope: z.string().optional(),
  })
  .passthrough();

const LWAErr = z
  .object({
    error: z.string().optional(),
    error_description: z.string().optional(),
  })
  .passthrough();

type LWAOkT = z.infer<typeof LWAOk>;
type LWAErrT = z.infer<typeof LWAErr>;

/** ---------- Routes ---------- */

/**
 * GET /api/auth/amazon/init?region=NA&returnTo=<https://sellerpilot.in>
 * Starts LWA in a NEW tab (frontend uses window.open) and we redirect back to returnTo with flags.
 */
router.get("/init", async (req, res) => {
  try {
    if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
      console.error("[auth_amazon] Missing one of ADSAPI_CLIENT_ID / ADSAPI_CLIENT_SECRET / AMZ_ADS_REDIRECT_URI");
      return res.status(500).send("Server not configured for Amazon Ads OAuth");
    }

    const region = Region.catch("NA").parse(String(req.query.region || "NA"));
    const returnTo =
      typeof req.query.returnTo === "string" && req.query.returnTo.startsWith("http")
        ? String(req.query.returnTo)
        : "https://sellerpilot.in"; // safe default

    // Amazon Ads scopes (minimal for profiles & campaigns; expand as needed)
    const scope = encodeURIComponent("advertising::campaign_management");

    const state = encodeState({ region, returnTo });

    const authURL =
      `${LWA_AUTH_URL}` +
      `?client_id=${encodeURIComponent(CLIENT_ID)}` +
      `&scope=${scope}` +
      `&response_type=code` +
      `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
      `&state=${state}`;

    return res.redirect(authURL);
  } catch (e: any) {
    return res.status(400).send(e?.message || "Bad request");
  }
});

/**
 * GET /api/auth/amazon/callback?code=...&state=...
 * Exchanges code -> tokens. Saves refresh_token in DB for demo user.
 * Redirects back to `returnTo` with ?ads_connected=1 or error.
 */
router.get("/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : null;
  const stateRaw = typeof req.query.state === "string" ? req.query.state : null;
  const parsedState = decodeState(stateRaw) || {};
  const region: RegionT = Region.catch("NA").parse(parsedState.region || "NA");
  const returnTo: string =
    typeof parsedState.returnTo === "string" && parsedState.returnTo.startsWith("http")
      ? parsedState.returnTo
      : "https://sellerpilot.in";

  if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
    const url = new URL(returnTo);
    url.searchParams.set("ads_connected", "0");
    url.searchParams.set("error", "server_not_configured");
    return res.redirect(url.toString());
  }

  if (!code) {
    const url = new URL(returnTo);
    url.searchParams.set("ads_connected", "0");
    url.searchParams.set("error", "missing_code");
    return res.redirect(url.toString());
  }

  try {
    // Exchange code for tokens
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
    });

    const r = await fetch(LWA_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    const json = (await r.json()) as unknown;
    const ok = LWAOk.safeParse(json);
    if (!r.ok || !ok.success) {
      const err = LWAErr.safeParse(json);
      const message = err.success
        ? `${err.data.error || "oauth_error"}: ${err.data.error_description || "no_description"}`
        : `oauth_error_${r.status}`;
      const url = new URL(returnTo);
      url.searchParams.set("ads_connected", "0");
      url.searchParams.set("error", message);
      return res.redirect(url.toString());
    }

    const tokens: LWAOkT = ok.data;
    const refreshTok = tokens.refresh_token || "";

    // Persist refresh token for our demo user (or derive userId from your auth layer)
    const userId = (req as any).userId || "demo-user";

    const { prisma } = await import("../lib/prisma");

    // Minimal, safe persistence: update if exists; else create with placeholders
    const existing = await prisma.sellerAccount.findFirst({
      where: { userId },
      select: { id: true },
    });

    if (existing) {
      await prisma.sellerAccount.update({
        where: { id: existing.id },
        data: { lwaRefreshTok: refreshTok },
      });
    } else {
      // NOTE: adapt required fields to your schema; these placeholders satisfy common SellerAccount schemas.
      await prisma.sellerAccount.create({
        data: {
          userId,
          marketplace: region,        // or a more precise marketplace code if your schema expects it
          sellerId: "DEMO-SELLER",    // replace with real seller id after SP-API auth
          lwaRefreshTok: refreshTok,
        },
      });
    }

    const url = new URL(returnTo);
    url.searchParams.set("ads_connected", "1");
    return res.redirect(url.toString());
  } catch (e: any) {
    const url = new URL(returnTo);
    url.searchParams.set("ads_connected", "0");
    url.searchParams.set("error", e?.message || "exchange_failed");
    return res.redirect(url.toString());
  }
});

export default router;
