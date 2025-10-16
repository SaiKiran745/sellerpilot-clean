// apps/api/src/routes/feeds.ts
import { Router } from "express";
import { z } from "zod";
import Ajv from "ajv";

// ✅ Bundle the schema into the build (requires resolveJsonModule in tsconfig)
import ListingsFeedSchema from "../schemas/listings-feed-schema-v2.json";

const feedsRouter = Router();

// Compile once at startup
const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(ListingsFeedSchema as any);

/** Map your saved ListingVersion into a feed message */
function buildFeedMessageFromVersion(v: {
  productId: string;
  title: string;
  bullets: string[];
  description: string;
  searchTerms?: string;
  attributes?: Record<string, unknown>;
  messageId?: number; // optional input, default 1
}) {
  return {
    messageId: v.messageId ?? 1, // ✅ required by schema
    sku: v.productId,
    productType: "PRODUCT",
    operationType: "UPDATE", // UPDATE | DELETE | PATCH
    attributes: {
      item_name: [{ value: v.title.slice(0, 200) }],
      bullet_point: v.bullets.slice(0, 5).map((b) => ({ value: b.slice(0, 250) })),
      product_description: [{ value: v.description.slice(0, 2000) }],
      generic_keyword: (v.searchTerms ?? "")
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 50)
        .map((kw) => ({ value: kw })),
      ...(v.attributes || {}),
    },
  };
}

/** POST /api/feeds/export
 * body: { listingVersionId: string }
 * returns: { feed, schema_ok, schema_errors? }
 */
feedsRouter.post("/export", async (req, res, next) => {
  try {
    const Body = z.object({ listingVersionId: z.string().min(1) });
    const { listingVersionId } = Body.parse(req.body);

    // lazy-import prisma (pattern you already use)
    const { prisma } = await import("../lib/prisma");
    const v = await prisma.listingVersion.findUnique({ where: { id: listingVersionId } });
    if (!v) return res.status(404).json({ error: "ListingVersion not found" });

    const message = buildFeedMessageFromVersion({
      productId: v.productId,
      title: v.title,
      bullets: v.bullets,
      description: v.description,
      searchTerms: v.searchTerms ?? "",
    });

    const feed = {
      header: { version: "2.0", sellerId: "DEMO-SELLER" }, // replace sellerId later
      messages: [message],
    };

    const ok = validateSchema(feed) as boolean;
    res.json({ feed, schema_ok: ok, schema_errors: ok ? [] : validateSchema.errors });
  } catch (err) {
    next(err);
  }
});

/** Optional: download the feed JSON for manual SP-API upload/testing */
feedsRouter.get("/download/:id", async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    const { prisma } = await import("../lib/prisma");
    const v = await prisma.listingVersion.findUnique({ where: { id } });
    if (!v) return res.status(404).json({ error: "ListingVersion not found" });

    const feed = {
      header: { version: "2.0", sellerId: "DEMO-SELLER" },
      messages: [
        buildFeedMessageFromVersion({
          productId: v.productId,
          title: v.title,
          bullets: v.bullets,
          description: v.description,
          searchTerms: v.searchTerms ?? "",
          messageId: 1,
        }),
      ],
    };

    res.setHeader("Content-Disposition", `attachment; filename="amazon-listings-feed.json"`);
    res.type("application/json").send(JSON.stringify(feed, null, 2));
  } catch (e) {
    next(e);
  }
});

export default feedsRouter;
