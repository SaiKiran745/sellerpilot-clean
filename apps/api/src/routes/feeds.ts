// apps/api/src/routes/feeds.ts
import { Router } from "express";
import { z } from "zod";
import fs from "fs";
import path from "path";
import Ajv, { type ValidateFunction } from "ajv";

const feedsRouter = Router();

/** Load the Listings Feed v2 JSON schema we copied into the repo */
const schemaPath = path.resolve(
  __dirname,
  "../schemas/listings-feed-schema-v2.json",
);
console.log("[feeds] schemaPath:", schemaPath);

let validate: ValidateFunction | null = null;

function loadSchemaOnce() {
  if (validate) return validate;
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found at ${schemaPath}`);
  }
  const raw = fs.readFileSync(schemaPath, "utf8");
  const schema = JSON.parse(raw);
  const ajv = new Ajv({ allErrors: true, strict: false });
  validate = ajv.compile(schema);
  return validate!;
}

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
    messageId: v.messageId ?? 1, // ✅ REQUIRED by schema
    sku: v.productId,
    productType: "PRODUCT", // generic; adjust per category later if needed
    operationType: "UPDATE", // ✅ schema expects UPDATE|DELETE|PATCH
    // ❌ requirements: "LISTING",          // remove; not allowed for UPDATE branch
    attributes: {
      item_name: [{ value: v.title.slice(0, 200) }],
      bullet_point: v.bullets
        .slice(0, 5)
        .map((b) => ({ value: b.slice(0, 250) })),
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
    const Body = z.object({
      listingVersionId: z.string().min(1),
    });
    const { listingVersionId } = Body.parse(req.body);

    // lazy-import prisma (matches your pattern elsewhere)
    const { prisma } = await import("../lib/prisma");
    const v = await prisma.listingVersion.findUnique({
      where: { id: listingVersionId },
    });
    if (!v) return res.status(404).json({ error: "ListingVersion not found" });

    const message = buildFeedMessageFromVersion({
      productId: v.productId,
      title: v.title,
      bullets: v.bullets,
      description: v.description,
      searchTerms: v.searchTerms ?? "",
    });

    const feed = {
      header: {
        version: "2.0",
        sellerId: "DEMO-SELLER", // placeholder; real sellers replace this on upload
      },
      messages: [message],
    };

    const doValidate = loadSchemaOnce();
    const valid = doValidate(feed) as boolean;
    const errors = valid ? undefined : doValidate.errors;

    res.json({ feed, schema_ok: valid, schema_errors: errors });
  } catch (err) {
    next(err);
  }
});

/** Optional: quick health/debug endpoints */
feedsRouter.get("/schema-check", (_req, res) => {
  const exists = fs.existsSync(schemaPath);
  res.json({ exists, schemaPath });
});

feedsRouter.get("/download/:id", async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    const { prisma } = await import("../lib/prisma");
    const v = await prisma.listingVersion.findUnique({ where: { id } });
    if (!v) return res.status(404).json({ error: "ListingVersion not found" });

    const message = buildFeedMessageFromVersion({
      productId: v.productId,
      title: v.title,
      bullets: v.bullets,
      description: v.description,
      searchTerms: v.searchTerms ?? "",
      messageId: 1,
    });

    const feed = {
      header: { version: "2.0", sellerId: "DEMO-SELLER" },
      messages: [message],
    };

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="amazon-listings-feed.json"`,
    );
    res.type("application/json").send(JSON.stringify(feed, null, 2));
  } catch (e) {
    next(e);
  }
});

export default feedsRouter;
