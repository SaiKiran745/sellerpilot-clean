import { Router } from "express";
import { z } from "zod";
import fetch from "node-fetch";
import { prisma } from "../lib/prisma";

type Region = "NA" | "EU" | "FE";
const regionSchema = z.enum(["NA", "EU", "FE"]);
const profileSchema = z.string().min(1, "profileId is required");

// Regional hosts (Ads API)
const ADS_BASE: Record<Region, string> = {
  NA: "https://advertising-api.amazon.com",
  EU: "https://advertising-api-eu.amazon.com",
  FE: "https://advertising-api-fe.amazon.com",
};

const router = Router();

async function refreshAdsAccessToken(refreshToken: string) {
  const tokenUrl = process.env.AMZ_ADS_TOKEN_URL || "https://api.amazon.com/auth/o2/token";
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

  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    const msg = typeof data?.error_description === "string" ? data.error_description : "Token refresh failed";
    throw new Error(msg);
  }
  return data.access_token as string;
}

// IMPORTANT: the path here is just "/campaigns" so that when mounted at "/api/ads" the full path is "/api/ads/campaigns"
router.get("/campaigns", async (req, res) => {
  try {
    const userId = (req as any).userId || req.header("x-user-id") || "demo-user";
    const region = regionSchema.parse(req.query.region ?? "NA");
    const profileId = profileSchema.parse(String(req.query.profileId || ""));

    // Try header first, then DB
    let refreshTok = req.header("x-refresh-token") || undefined;
    if (!refreshTok) {
      const account = await prisma.sellerAccount.findFirst({
        where: { userId, NOT: [{ lwaRefreshTok: null as any }] },
        orderBy: { createdAt: "desc" },
        select: { lwaRefreshTok: true },
      });
      refreshTok = account?.lwaRefreshTok || undefined;
    }

    if (!refreshTok) {
      return res.status(400).json({
        error: "No stored refresh token",
        hint: "Click Connect Amazon Ads, complete consent, or pass x-refresh-token header.",
      });
    }

    let accessToken: string;
    try {
      accessToken = await refreshAdsAccessToken(refreshTok);
    } catch (err: any) {
      return res.status(400).json({ error: "Failed to refresh access token", details: String(err?.message || err) });
    }

    const api = ADS_BASE[region];
    const r = await fetch(`${api}/sd/campaigns`, {
      headers: {
        "Amazon-Advertising-API-ClientId": process.env.ADSAPI_CLIENT_ID!,
        "Amazon-Advertising-API-Scope": profileId,
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });

    const bodyText = await r.text();
    let body: any;
    try {
      body = JSON.parse(bodyText);
    } catch {
      body = bodyText;
    }

    if (!r.ok) {
      return res.status(r.status).json({ error: "Ads API call failed", status: r.status, body });
    }

    return res.json({ ok: true, region, profileId, campaigns: body });
  } catch (err: any) {
    return res.status(500).json({ error: "Internal error", details: String(err?.stack || err) });
  }
});

export default router;
