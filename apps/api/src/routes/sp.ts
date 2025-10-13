// apps/api/src/routes/sp.ts
import { Router } from "express";
import prisma from "../lib/prisma";
import { getMarketplaceParticipations } from "../integrations/amazon/spapi"; // if you created this helper

export const spRouter = Router();

spRouter.get("/ping", (_req, res) => {
  res.json({ ok: true, service: "sp-router" });
});

/** Show whether we have a saved SP-API refresh token for the dev user */
spRouter.get("/whoami", async (_req, res) => {
  const acct = await prisma.sellerAccount.findFirst({
    where: { userId: "dev-user" },
  });
  res.json({
    ok: true,
    hasToken: !!(acct as any)?.lwaRefreshTok,
    tokenPrefix: ((acct as any)?.lwaRefreshTok || "").slice(0, 6),
    sellerId: acct?.sellerId || null,
    marketplace: acct?.marketplace || null,
  });
});

/** List marketplaces (Sellers API) to prove your SP-API auth+signing works */
spRouter.get("/marketplaces", async (req, res, next) => {
  try {
    // getMarketplaceParticipations should call SP API using your saved refresh token
    const data = await getMarketplaceParticipations("dev-user");
    res.json({ ok: true, data });
  } catch (e) {
    next(e);
  }
});

/** Debug what client/redirect the server would use (handy during setup) */
spRouter.get("/oauth-debug", (_req, res) => {
  const cid = process.env.AMZ_LWA_CLIENT_ID || "";
  const rid = process.env.AMZ_LWA_REDIRECT_URI || "";
  const state = Buffer.from(JSON.stringify({ t: Date.now() })).toString(
    "base64",
  );
  const params = new URLSearchParams({
    client_id: cid,
    response_type: "code",
    redirect_uri: rid,
    state,
  });
  res.json({
    client_id: cid,
    redirect_uri: rid,
    assembled_init_url: "https://www.amazon.com/ap/oa?" + params.toString(),
  });
});

spRouter.get("/marketplaces", async (_req, res, next) => {
  try {
    const data = await getMarketplaceParticipations("dev-user");
    res.json({ ok: true, data });
  } catch (e) {
    next(e);
  }
});
