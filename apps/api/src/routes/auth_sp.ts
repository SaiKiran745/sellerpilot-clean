import { Router } from "express";

import { z } from "zod";
import { prisma } from "../lib/prisma";

/**
 * ENV expected:
 *  - AMZ_LWA_CLIENT_ID
 *  - AMZ_LWA_CLIENT_SECRET
 *  - AMZ_SP_REDIRECT_URI  (e.g. http://localhost:4000/api/auth/sp/callback)
 *
 * This router implements a simple SP-API LwA Authorization Code Grant without scope,
 * which avoids the "unknown scope" 400 you encountered.
 */

const LWA_AUTH_URL_NA = "https://www.amazon.com/ap/oa";
const LWA_TOKEN_URL_NA = "https://api.amazon.com/auth/o2/token";

export const authSpRouter = Router();

function getUserId(req: any): string {
  return (
    (req.headers["x-user-id"] as string) ||
    (req.query.userId as string) ||
    "demo-user"
  );
}

authSpRouter.get("/init", (req, res) => {
  const client_id = process.env.AMZ_LWA_CLIENT_ID!;
  const redirect_uri = process.env.AMZ_SP_REDIRECT_URI!;
  const state = Buffer.from(
    JSON.stringify({ t: Date.now(), userId: getUserId(req) }),
  ).toString("base64url");

  const url = new URL(LWA_AUTH_URL_NA);
  url.searchParams.set("client_id", client_id);
  url.searchParams.set("response_type", "code");
  // IMPORTANT: no scope for SP-API to avoid "unknown scope"
  url.searchParams.set("redirect_uri", redirect_uri);
  url.searchParams.set("state", state);

  res.redirect(url.toString());
});

authSpRouter.get("/callback", async (req, res, next) => {
  try {
    const Params = z.object({ code: z.string(), state: z.string().optional() });
    const { code, state } = Params.parse(req.query);

    let userId = "demo-user";
    try {
      if (state) {
        const decoded = JSON.parse(
          Buffer.from(state, "base64url").toString("utf8"),
        );
        if (decoded?.userId) userId = String(decoded.userId);
      }
    } catch {}

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: process.env.AMZ_SP_REDIRECT_URI!,
      client_id: process.env.AMZ_LWA_CLIENT_ID!,
      client_secret: process.env.AMZ_LWA_CLIENT_SECRET!,
    });

    const r = await fetch(LWA_TOKEN_URL_NA, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!r.ok) {
      const text = await r.text();
      return res
        .status(400)
        .json({ error: "token_exchange_failed", details: text });
    }

    const tokens = (await r.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in: number;
    };

    // Save refresh token. We don’t know sellerId yet; set a placeholder.
    const existing = await prisma.sellerAccount.findFirst({
      where: { userId },
    });

    if (!existing) {
      await prisma.sellerAccount.create({
        data: {
          userId,
          marketplace: "NA",
          sellerId: "UNKNOWN",
          lwaRefreshTok: tokens.refresh_token,
          User: { connect: { id: userId } }, // remove if you don't have User rows
        } as any,
      });
    } else {
      await prisma.sellerAccount.update({
        where: { id: existing.id },
        data: { lwaRefreshTok: tokens.refresh_token },
      });
    }

    res.json({
      ok: true,
      savedRefreshToken: tokens.refresh_token?.slice(0, 8) + "…",
    });
  } catch (err) {
    next(err);
  }
});

export default authSpRouter;
