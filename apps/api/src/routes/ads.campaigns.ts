import { Router } from "express";
import { z } from "zod";
import fetch from "node-fetch";
import { prisma } from "../lib/prisma";

const LWAOk = z
  .object({
    access_token: z.string(),
    expires_in: z.number().optional(),
  })
  .passthrough();

const LWAErr = z
  .object({
    error_description: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

type LWAOkT = z.infer<typeof LWAOk>;
type LWAErrT = z.infer<typeof LWAErr>;

const router = Router();

type Region = "NA" | "EU" | "FE";

// Regional hosts (Ads API)
const ADS_BASE: Record<Region, string> = {
  NA: "https://advertising-api.amazon.com",
  EU: "https://advertising-api-eu.amazon.com",
  FE: "https://advertising-api-fe.amazon.com",
};

const regionSchema = z.enum(["NA", "EU", "FE"]);
const profileSchema = z.string().min(1, "profileId is required");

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

  const raw: unknown = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    const errParsed = LWAErr.safeParse(raw);
    const msg = errParsed.success
      ? errParsed.data.error_description ?? errParsed.data.error ?? "Token refresh failed"
      : "Token refresh failed";
    throw new Error(msg);
  }

  const ok: LWAOkT = LWAOk.parse(raw);
  return ok.access_token;
}

router.get("/ads/campaigns", async (req, res) => {
  try {
    const userId = (req as any).userId as string; // from devAuth
    const region = regionSchema.parse(req.query.region ?? "NA");
    const profileId = profileSchema.parse(req.query.profileId);

    // Prefer explicit header (useful when DB is paused)
    let refreshTok = req.header("x-refresh-token") || undefined;

    if (!refreshTok) {
      // Pull the most recent non-null token for this user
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
        hint:
          "Re-run /api/auth/amazon/init and complete consent, or pass x-refresh-token header.",
      });
    }

    // Exchange refresh token for access token
    let accessToken: string;
    try {
      accessToken = await refreshAdsAccessToken(refreshTok);
    } catch (err: any) {
      return res.status(400).json({
        error: "Failed to refresh access token",
        details: String(err?.message || err),
      });
    }

    // Call Sponsored Display GET /sd/campaigns (simplest)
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
    let body: unknown;
    try {
      body = JSON.parse(bodyText);
    } catch {
      body = bodyText;
    }

    if (!r.ok) {
      return res.status(r.status).json({
        error: "Ads API call failed",
        status: r.status,
        body,
      });
    }

    // Success
    return res.json({ ok: true, region, profileId, campaigns: body });
  } catch (err: any) {
    return res.status(500).json({
      error: "Internal error",
      details: String(err?.stack || err),
    });
  }
});

export default router;
