import { Router } from "express";
import { prisma } from "../lib/prisma";

const r = Router();

/**
 * GET /api/ads/accounts
 * Lists stored SellerAccount rows (redacts refresh token).
 * Optional: ?limit=10
 */
r.get("/accounts", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 10), 50);

    const rows = await prisma.sellerAccount.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        userId: true,
        marketplace: true,
        sellerId: true,
        roleArn: true,
        createdAt: true,
        // fetch token to redact, but do NOT return it raw
        lwaRefreshTok: true,
      },
    });

    const safe = rows.map((r) => ({
      ...r,
      // Show only a short prefix so you can tell which row has a token
      lwaRefreshTok: r.lwaRefreshTok ? `${r.lwaRefreshTok.slice(0, 7)}…` : null,
    }));

    res.json({ ok: true, count: safe.length, accounts: safe });
  } catch (err) {
    next(err);
  }
});

export default r;
