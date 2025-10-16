// apps/api/src/routes/ads.campaigns.ts
import { Router } from "express";
import fetch from "node-fetch";
import { z } from "zod";
import { prisma } from "../lib/prisma";

type Region = "NA" | "EU" | "FE";
const regionSchema = z.enum(["NA", "EU", "FE"]);
const profileSchema = z.string().min(1, "profileId is required");

const ADS_BASE: Record<Region, string> = {
  NA: "https://advertising-api.amazon.com",
  EU: "https://advertising-api-eu.amazon.com",
  FE: "https://advertising-api-fe.amazon.com",
};

const LWAOk = z
  .object({
    access_token: z.string(),
    expires_in: z.number().optional(),
    token_type: z.string().optional(),
  })
  .passthrough();

const LWAErr = z
  .object({
    error: z.string().optional(),
    error_description: z.string().optional(),
  })
  .passthrough();

const TokenResp = z.union([LWAOk, LWAErr]);

const router = Router();

async function refreshAdsAccessToken(refreshToken: string) {
  const tokenUrl =
    process.env.AMZ_ADS_TOKEN_URL || "https://api.amazon.com/auth/o2/token";
  const clientId = process.env.ADSAPI_CLIENT_ID!;
  const clientSecret = process.env.ADSAPI_CLIENT_SECRET!;

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });

  const resp = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const raw = await resp.json().catch(() => ({}));
  const parsed = TokenResp.safeParse(raw);
  if (!parsed.success || !("access_token" in parsed.data)) {
    const msg =
      (parsed.success && parsed.data.error_description) ||
      (parsed.success && (parsed.data as any).error) ||
      "Token refresh failed";
    throw new Error(String(msg));
  }

  return (parsed.data as z.infer<typeof LWAOk>).access_token;
}

/**
 * GET /api/ads/campaigns?region=NA&profileId=123
 * Mounted under /api/ads → path here remains "/campaigns".
 */
router.get("/campaigns", async (req, res) => {
  try {
    const userId =
      (req as any).userId || req.header("x-user-id") || "demo-user";
    const region = regionSchema.parse(req.query.region ?? "NA");
    const profileId = profileSchema.parse(String(req.query.profileId || ""));

    // Prefer explicit header for manual tests
    let refreshTok = req.header("x-refresh-token") || undefined;

    // Otherwise load latest refresh token for user
    if (!refreshTok) {
      const account = await prisma.sellerAccount.findFirst({
        where: {
          userId,
          // IMPORTANT: field is non-nullable → filter for non-empty string
          lwaRefreshTok: { not: "" },
        },
        orderBy: { createdAt: "desc" },
        select: { lwaRefreshTok: true },
      });
      refreshTok = account?.lwaRefreshTok || undefined;
    }

    if (!refreshTok) {
      return res.status(400).json({
        error: "No stored refresh token",
        hint: "Click Connect Amazon Ads and finish consent, or send x-refresh-token header.",
      });
    }

    // Exchange refresh → access
    let accessToken: string;
    try {
      accessToken = await refreshAdsAccessToken(refreshTok);
    } catch (err: any) {
      return res.status(400).json({
        error: "Failed to refresh access token",
        details: String(err?.message || err),
      });
    }

    // Sponsored Display campaigns (switch to /v2/sp/campaigns for SP)
    const api = ADS_BASE[region];
    const r = await fetch(`${api}/sd/campaigns`, {
      headers: {
        "Amazon-Advertising-API-ClientId": process.env.ADSAPI_CLIENT_ID!,
        "Amazon-Advertising-API-Scope": profileId,
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });

    const text = await r.text();
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }

    if (!r.ok) {
      return res.status(r.status).json({
        error: "Ads API call failed",
        status: r.status,
        body,
      });
    }

    return res.json({ ok: true, region, profileId, campaigns: body });
  } catch (err: any) {
    return res.status(500).json({
      error: "Internal error",
      details: String(err?.stack || err),
    });
  }
});

export default router;
