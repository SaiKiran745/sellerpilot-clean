// apps/api/src/routes/auth_amazon.ts
import { Router } from "express";
import fetch from "node-fetch";
import { z } from "zod";
import { prisma } from "../lib/prisma";

const router = Router();

// ---- Config & helpers ----
const CLIENT_ID = process.env.ADSAPI_CLIENT_ID!;
const CLIENT_SECRET = process.env.ADSAPI_CLIENT_SECRET!;
const REDIRECT_URI =
  process.env.AMZ_ADS_REDIRECT_URI || "https://api.sellerpilot.in/api/auth/amazon/callback";

const TOKEN_URL = process.env.AMZ_ADS_TOKEN_URL || "https://api.amazon.com/auth/o2/token";

// Minimal scopes for Ads API; add more if needed later
const ADS_SCOPES = [
  "cpc_advertising:campaign_management",
  "cpc_advertising:profile_management",
].join(" ");

// Encode small state payload
function encodeState(obj: Record<string, any>) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}
function decodeState(s: string | undefined) {
  if (!s) return {};
  try {
    return JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

// ---- 1) INIT: send user to Amazon consent in a NEW TAB ----
router.get("/init", (req, res) => {
  const userId = (req as any).userId || req.header("x-user-id") || "demo-user";
  const region = String(req.query.region || "NA"); // optional FYI
  // Allow frontend to specify where to land after callback; default to your site
  const returnTo =
    (req.query.returnTo as string) ||
    process.env.APP_RETURN_TO ||
    "https://sellerpilot.in";

  const state = encodeState({ u: userId, r: returnTo, g: region });

  // Amazon Login with Amazon (LWA) authorize endpoint
  const authURL = new URL("https://www.amazon.com/ap/oa");
  authURL.searchParams.set("client_id", CLIENT_ID);
  authURL.searchParams.set("scope", ADS_SCOPES);
  authURL.searchParams.set("response_type", "code");
  authURL.searchParams.set("redirect_uri", REDIRECT_URI);
  authURL.searchParams.set("state", state);

  return res.redirect(authURL.toString());
});

// ---- 2) CALLBACK: exchange code → refresh token, store, and redirect back ----
router.get("/callback", async (req, res) => {
  try {
    const code = z.string().min(1).parse(req.query.code);
    const stateStr = (req.query.state as string) || "";
    const state = decodeState(stateStr) as { u?: string; r?: string; g?: string };
    const userId = state.u || "demo-user";
    const returnTo =
      state.r || process.env.APP_RETURN_TO || "https://sellerpilot.in";

    // Exchange authorization_code → access/refresh token
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
    });

    const tokenResp = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    const json = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !json?.refresh_token) {
      const errMsg =
        json?.error_description || json?.error || "Token exchange failed";
      // Land back on your app with the error visible in the UI
      const url = new URL(returnTo);
      url.searchParams.set("ads_connected", "0");
      url.searchParams.set("error", String(errMsg));
      return res.redirect(url.toString());
    }

    // Save/Upsert SellerAccount for this user
    await prisma.sellerAccount.upsert({
      where: { userId }, // if you have a different unique constraint, adjust it
      update: { lwaRefreshTok: json.refresh_token as string },
      create: {
        userId,
        lwaRefreshTok: json.refresh_token as string,
        // add any other columns your schema requires
      },
    });

    // Success → back to your site (this page can show a green “Connected”)
    const url = new URL(returnTo);
    url.searchParams.set("ads_connected", "1");
    return res.redirect(url.toString());
  } catch (err: any) {
    const url = new URL(
      process.env.APP_RETURN_TO || "https://sellerpilot.in",
    );
    url.searchParams.set("ads_connected", "0");
    url.searchParams.set("error", String(err?.message || err));
    return res.redirect(url.toString());
  }
});

export default router;
