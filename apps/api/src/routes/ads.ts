// apps/api/src/routes/ads.ts
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";

type Region = "NA" | "EU" | "FE";

// Region-specific endpoints for Amazon Ads (LwA token + API host)
const TOKEN_URL: Record<Region, string> = {
  NA: "https://api.amazon.com/auth/o2/token",
  EU: "https://api.amazon.co.uk/auth/o2/token",
  FE: "https://api.amazon.co.jp/auth/o2/token",
};

const ADS_API_HOST: Record<Region, string> = {
  NA: "https://advertising-api.amazon.com",
  EU: "https://advertising-api-eu.amazon.com",
  FE: "https://advertising-api-fe.amazon.com",
};

const CLIENT_ID = process.env.ADSAPI_CLIENT_ID;
const CLIENT_SECRET = process.env.ADSAPI_CLIENT_SECRET;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.warn(
    "[ads] Missing ADSAPI_CLIENT_ID / ADSAPI_CLIENT_SECRET in env. " +
      "OAuth refresh will fail until these are set.",
  );
}

export const adsRouter = Router();

console.log("[ads] routes loaded");

// Simple health check for this router
adsRouter.get("/ping", (_req, res) => {
  res.json({ ok: true, service: "ads-router" });
});

// Optional direct route wired in app.ts for quick check
adsRouter.get("/ping-direct", (_req, res) => {
  res.json({ ok: true, via: "app.ts direct route" });
});

// GET /api/ads/profiles?region=NA|EU|FE
// Sources a refresh token in this order:
// 1) x-refresh-token header (override)
// 2) DB: SellerAccount (most recent for userId)
// userId source: x-user-id header (defaults to "demo-user")
adsRouter.get("/profiles", async (req, res) => {
  try {
    const userId = (req.get("x-user-id") || "demo-user").trim();
    const regionParam = String(req.query.region || "NA").toUpperCase();
    const region = z.enum(["NA", "EU", "FE"]).parse(regionParam) as Region;

    // 1) Header override to bypass DB (handy when DB is offline)
    const overrideRefresh = req.get("x-refresh-token")?.trim();
    let refreshTok: string | null = overrideRefresh || null;

    // 2) Otherwise fetch from DB
    if (!refreshTok) {
      try {
        const account = await prisma.sellerAccount.findFirst({
          where: {
            userId,
            lwaRefreshTok: { not: "" }, // ✅ simpler and valid in Prisma 6
          },
          orderBy: { createdAt: "desc" },
        });
        refreshTok = account?.lwaRefreshTok ?? null;
      } catch (dbErr: any) {
        // If the DB itself is unreachable, return a clean message
        console.error("[ads/profiles] DB read failed:", dbErr);
        return res.status(503).json({
          error: "Database unavailable",
          hint:
            "Neon may be paused or the connection string/SSL is misconfigured. " +
            "For now you can pass the refresh token via the 'x-refresh-token' header to test this route.",
          details: String(dbErr?.message || dbErr),
        });
      }
    }

    if (!refreshTok) {
      return res.status(400).json({
        error:
          "No stored refresh token. Run /api/auth/amazon/init and complete consent, or pass x-refresh-token header.",
      });
    }

    // Exchange refresh token for access token
    const token = await refreshAccessToken(refreshTok, region);

    // Narrow the union: use an in-guard
    if (!("access_token" in token) || !token.access_token) {
      const msg =
        ("error_description" in token && token.error_description) ||
        ("error" in token && token.error) ||
        "Failed to refresh access token";
      return res
        .status(400)
        .json({ error: "Failed to refresh access token", details: msg });
    }

    // Call Ads Profiles endpoint
    const profiles = await listAdsProfiles(token.access_token, region);
    return res.json({ ok: true, region, profiles });
  } catch (err: any) {
    console.error("[ads/profiles] error:", err);
    return res
      .status(500)
      .json({ error: "Internal error", details: String(err?.message || err) });
  }
});

export default adsRouter;

/* ---------------- helpers ---------------- */

async function refreshAccessToken(
  refreshToken: string,
  region: Region,
): Promise<
  | {
      access_token: string;
      token_type: string;
      expires_in: number;
      refresh_token?: string;
    }
  | { error?: string; error_description?: string }
> {
  const url = TOKEN_URL[region];

  const body = new URLSearchParams();
  body.set("grant_type", "refresh_token");
  body.set("refresh_token", refreshToken);
  body.set("client_id", CLIENT_ID as string);
  body.set("client_secret", CLIENT_SECRET as string);

  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const json = (await resp.json()) as any;

  if (!resp.ok) {
    console.error(
      `[ads] token refresh failed (${resp.status}):`,
      JSON.stringify(json),
    );
  }

  return json;
}

async function listAdsProfiles(accessToken: string, region: Region) {
  const api = ADS_API_HOST[region];

  const resp = await fetch(`${api}/v2/profiles`, {
    method: "GET",
    headers: {
      "Amazon-Advertising-API-ClientId": CLIENT_ID as string,
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });

  return resp.json();
}
