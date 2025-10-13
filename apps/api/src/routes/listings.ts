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
import { generateListingVariants } from "../ai/service"; // <-- REAL generator

export const listingsRouter = Router();

/* ---------------- PURE endpoints (no DB) ---------------- */

listingsRouter.post("/generate", async (req, res, next) => {
  try {
    const input = GenerateListingInput.parse(req.body);

    console.log(
      "[/generate] using",
      process.env.OPENAI_API_KEY ? "OPENAI" : "MOCK",
    );
    const variants = await generateListingVariants(input);

    // Validate the result shape one last time before returning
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

/* ---------------- DB endpoints (lazy-load Prisma) ---------------- */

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

    const { prisma } = await import("../lib/prisma"); // lazy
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
  } catch (err) {
    next(err);
  }
});

listingsRouter.get("/version/:id", async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    const { prisma } = await import("../lib/prisma"); // lazy
    const lv = await prisma.listingVersion.findUnique({ where: { id } });
    if (!lv) return res.status(404).json({ error: "Not Found" });
    res.json(lv);
  } catch (err) {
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

    const { prisma } = await import("../lib/prisma"); // lazy
    const [account, version] = await Promise.all([
      prisma.sellerAccount.findUnique({ where: { id: input.accountId } }),
      prisma.listingVersion.findUnique({
        where: { id: input.listingVersionId },
      }),
    ]);
    if (!account)
      return res.status(404).json({ error: "SellerAccount not found" });
    if (!version)
      return res.status(404).json({ error: "ListingVersion not found" });

    // If you don't have a queue yet, you can later replace this with a direct SP-API call.
    const { addPublishJob } = await import("../queue"); // lazy
    const job = await addPublishJob({
      accountId: input.accountId,
      listingVersionId: input.listingVersionId,
      region: input.region,
    });

    res.json({ enqueued: true, jobId: String(job.id) });
  } catch (err) {
    next(err);
  }
});
export default listingsRouter;
