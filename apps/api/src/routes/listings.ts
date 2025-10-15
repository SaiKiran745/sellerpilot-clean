// apps/api/src/routes/listings.ts
import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";

import {
  GenerateListingInput,
  ValidateListingInput,
  ListingVariant as ListingVariantSchema,
} from "../types";

import { validateAll } from "../lib/compliance";
import { generateListingVariants } from "../ai/service";

export const listingsRouter = Router();

/* ------------------------------------------------
 * PURE endpoints (NO DB) — always work
 * ----------------------------------------------*/

listingsRouter.post("/generate", async (req, res, next) => {
  try {
    const input = GenerateListingInput.parse(req.body);
    console.log("[/generate] using", process.env.OPENAI_API_KEY ? "OPENAI" : "MOCK");
    const variants = await generateListingVariants(input);

    // Validate the result shape before returning
    const parsed = z.array(ListingVariantSchema).parse(variants);
    res.json({ variants: parsed });
  } catch (err) {
    next(err);
  }
});

listingsRouter.post("/validate", async (req, res, next) => {
  try {
    const input = ValidateListingInput.parse(req.body);
    const { is_compliant, flags } = validateAll({
      title: input.title ?? "",
      bullets: input.bullets ?? [],
      description: input.description ?? "",
    });
    res.json({ is_compliant, flags });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------
 * Helper: assert DB is reachable (friendly 503)
 * ----------------------------------------------*/
async function assertDbOnline(prisma: any) {
  try {
    // lightweight Postgres ping
    await prisma.$queryRaw`SELECT 1`;
  } catch (e: any) {
    const hint =
      "Database is not reachable. On Render, use Neon **pooled** URL with '?sslmode=require' OR use Render Postgres. " +
      "If schema exists, baseline or run migrations.";
    const msg = e?.message || String(e);
    const details = `${msg}\n${hint}`;
    const err: any = new Error(details);
    err.status = 503;
    throw err;
  }
}

/* ------------------------------------------------
 * DB endpoints — graceful errors if DB is down
 * ----------------------------------------------*/

const SaveListingVersionPayload = z.object({
  productId: z.string().min(1),
  status: z.enum(["draft", "published", "rejected"]),
  title: z.string().min(1),
  bullets: z.array(z.string()).length(5),
  description: z.string().min(1),
  search_terms: z.string().default(""),
  compliance: z.object({
    flags: z.array(z.string()).default([]),
  }),
  metrics: z.record(z.string(), z.unknown()).optional(),
});

listingsRouter.post("/save-version", async (req, res, next) => {
  try {
    const payload = SaveListingVersionPayload.parse(req.body);

    const { prisma } = await import("../lib/prisma"); // lazy import
    await assertDbOnline(prisma);

    const created = await prisma.listingVersion.create({
      data: {
        productId: payload.productId,
        status: payload.status,
        title: payload.title,
        bullets: payload.bullets,
        description: payload.description,
        searchTerms: payload.search_terms,
        compliance: payload.compliance,
        metrics: (payload.metrics ?? {}) as Prisma.InputJsonValue,
      },
      select: {
        id: true,
        productId: true,
        status: true,
        title: true,
        bullets: true,
        description: true,
        searchTerms: true,
        compliance: true,
        metrics: true,
        createdAt: true,
      },
    });

    res.status(201).json(created);
  } catch (err: any) {
    if (err?.status === 503) {
      return res.status(503).json({
        error: "DB unavailable",
        details: err.message,
      });
    }
    next(err);
  }
});

listingsRouter.get("/version/:id", async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    const { prisma } = await import("../lib/prisma");
    await assertDbOnline(prisma);

    const lv = await prisma.listingVersion.findUnique({ where: { id } });
    if (!lv) return res.status(404).json({ error: "Not Found" });
    res.json(lv);
  } catch (err: any) {
    if (err?.status === 503) {
      return res.status(503).json({ error: "DB unavailable", details: err.message });
    }
    next(err);
  }
});

listingsRouter.post("/publish", async (req, res, next) => {
  try {
    const PublishPayload = z.object({
      accountId: z.string().min(1),
      listingVersionId: z.string().min(1),
      region: z.enum(["NA", "EU", "FE"]).default("NA"),
    });
    const input = PublishPayload.parse(req.body);

    const { prisma } = await import("../lib/prisma");
    await assertDbOnline(prisma);

    const [account, version] = await Promise.all([
      prisma.sellerAccount.findUnique({ where: { id: input.accountId } }),
      prisma.listingVersion.findUnique({ where: { id: input.listingVersionId } }),
    ]);
    if (!account) return res.status(404).json({ error: "SellerAccount not found" });
    if (!version) return res.status(404).json({ error: "ListingVersion not found" });

    const { addPublishJob } = await import("../queue");
    const job = await addPublishJob({
      accountId: input.accountId,
      listingVersionId: input.listingVersionId,
      region: input.region,
    });

    res.json({ enqueued: true, jobId: String(job.id) });
  } catch (err: any) {
    if (err?.status === 503) {
      return res.status(503).json({ error: "DB unavailable", details: err.message });
    }
    next(err);
  }
});

export default listingsRouter;
