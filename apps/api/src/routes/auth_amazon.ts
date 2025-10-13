// apps/api/src/routes/auth_amazon.ts
import { Router } from "express";
import { prisma } from "../lib/prisma";

const authAmazonRouter = Router();

/**
 * ENV needed:
 *  - ADSAPI_CLIENT_ID
 *  - ADSAPI_CLIENT_SECRET
 *  - AMZ_ADS_REDIRECT_URI  (must be whitelisted in LwA > Web Settings)
 */
const CLIENT_ID = process.env.ADSAPI_CLIENT_ID ?? "";
const CLIENT_SECRET = process.env.ADSAPI_CLIENT_SECRET ?? "";
const REDIRECT_URI = process.env.AMZ_ADS_REDIRECT_URI ?? "";

if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
  // Safe to log once at boot; route still exists but will return 500 on init
  console.warn(
    "[auth_amazon] Missing one of ADSAPI_CLIENT_ID / ADSAPI_CLIENT_SECRET / AMZ_ADS_REDIRECT_URI",
  );
}

/** Small helper to base64url encode/decode JSON state safely */
const encodeState = (obj: unknown) =>
  Buffer.from(JSON.stringify(obj)).toString("base64url");
const decodeState = (s?: string | null) => {
  if (!s) return {};
  try {
    return JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  } catch {
    return {};
  }
};

/**
 * Step 1: send user to Amazon consent.
 * GET /api/auth/amazon/init?userId=demo-user
 */
authAmazonRouter.get("/init", (req, res) => {
  if (!CLIENT_ID || !REDIRECT_URI) {
    return res
      .status(500)
      .json({ error: "Server not configured for Ads OAuth (envs missing)" });
  }

  const userId = (req.query.userId as string) || "demo-user";
  const state = encodeState({ t: Date.now(), userId });
  const scope = encodeURIComponent("advertising::campaign_management");

  const authorizeUrl =
    `https://www.amazon.com/ap/oa?client_id=${encodeURIComponent(CLIENT_ID)}` +
    `&response_type=code` +
    `&scope=${scope}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&state=${encodeURIComponent(state)}`;

  // You can also res.json({ authorizeUrl }); but redirect feels nicer:
  return res.redirect(authorizeUrl);
});

/**
 * Step 2: OAuth callback (Amazon redirects here)
 * GET /api/auth/amazon/callback?code=...&state=...
 * Exchanges code -> access + refresh token, stores refresh in SellerAccount.
 */
authAmazonRouter.get("/callback", async (req, res) => {
  try {
    const { code } = req.query as { code?: string };
    const state = decodeState(req.query.state as string | undefined);
    const userId = (state as any).userId || "demo-user";

    if (!code) {
      return res.status(400).send("Missing ?code");
    }
    if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
      return res.status(500).send("Server missing OAuth env configuration");
    }

    // Exchange auth code for tokens
    const tokenResp = await fetch("https://api.amazon.com/auth/o2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body:
        `grant_type=authorization_code` +
        `&code=${encodeURIComponent(code)}` +
        `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
        `&client_id=${encodeURIComponent(CLIENT_ID)}` +
        `&client_secret=${encodeURIComponent(CLIENT_SECRET)}`,
    });

    if (!tokenResp.ok) {
      const txt = await tokenResp.text();
      console.error(
        "[auth_amazon] token exchange failed:",
        tokenResp.status,
        txt,
      );
      return res.status(502).send("Token exchange failed with Amazon");
    }

    const tokens = (await tokenResp.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: "bearer";
      expires_in: number; // seconds
    };

    if (!tokens.refresh_token) {
      console.error("[auth_amazon] no refresh_token in response");
      return res.status(502).send("No refresh token from Amazon");
    }

    // Ensure a minimal User exists (adjust fields to your schema)
    await prisma.user.upsert({
      where: { id: userId },
      update: {},
      create: { id: userId, email: `${userId}@local.test` },
    });

    // Look up SellerAccount by relation (NOT by scalar userId)
    const existing = await prisma.sellerAccount.findFirst({
      where: { User: { id: userId } },
    });

    if (!existing) {
      await prisma.sellerAccount.create({
        data: {
          marketplace: "NA", // placeholder until you know the real one
          sellerId: "UNKNOWN", // placeholder; Ads OAuth doesn’t give sellerId
          lwaRefreshTok: tokens.refresh_token,
          User: { connect: { id: userId } },
        },
      });
    } else {
      await prisma.sellerAccount.update({
        where: { id: existing.id },
        data: { lwaRefreshTok: tokens.refresh_token },
      });
    }

    // Simple confirmation for local dev
    return res.send(
      `<h3>Amazon Ads OAuth success</h3>
       <p>Stored refresh token for user: <b>${userId}</b>.</p>
       <p>You can now call <code>/api/ads/profiles?region=NA</code> from your terminal.</p>`,
    );
  } catch (err) {
    console.error("[auth_amazon] callback error", err);
    return res.status(500).send("Internal error in Ads OAuth callback");
  }
});

export default authAmazonRouter;
