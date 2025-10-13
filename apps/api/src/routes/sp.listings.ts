import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { putListingFromVersion } from "../integrations/amazon/listings";

export const spListingsRouter = Router();

/** POST /api/sp/listings/publish
 * body: { listingVersionId, sku, marketplaceId }
 * uses SellerAccount for userId/dev-user
 */
spListingsRouter.post("/publish", async (req, res, next) => {
  try {
    const Body = z.object({
      listingVersionId: z.string().min(1),
      sku: z.string().min(1),
      marketplaceId: z.string().min(5),
    });
    const input = Body.parse(req.body);

    // Grab the dev user’s SellerAccount (you can wire real auth later)
    const acct = await prisma.sellerAccount.findFirst({
      where: { userId: "dev-user" },
    });
    if (!acct)
      return res.status(404).json({ error: "SellerAccount not found" });
    if (!acct.lwaRefreshTok)
      return res
        .status(400)
        .json({ error: "No refresh token on SellerAccount (re-run consent)" });
    if (!acct.sellerId)
      return res
        .status(400)
        .json({ error: "No sellerId stored on SellerAccount" });

    const version = await prisma.listingVersion.findUnique({
      where: { id: input.listingVersionId },
    });
    if (!version)
      return res.status(404).json({ error: "ListingVersion not found" });

    const result = await putListingFromVersion({
      userId: "dev-user",
      sellerId: acct.sellerId,
      sku: input.sku,
      marketplaceId: input.marketplaceId,
      version: {
        title: version.title,
        bullets: version.bullets,
        description: version.description,
        searchTerms: version.searchTerms || "",
      },
    });

    res.json({ ok: true, result });
  } catch (e) {
    next(e);
  }
});

export default spListingsRouter;
