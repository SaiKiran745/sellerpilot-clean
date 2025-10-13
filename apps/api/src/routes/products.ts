import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";

export const productsRouter = Router();

const CreateProductInput = z.object({
  userId: z.string().min(1).default("user_demo"),
  asin: z.string().optional(),
  sku: z.string().optional(),
  title: z.string().optional(),
  attributes: z.record(z.string(), z.unknown()).default({}),
});

// POST /api/products
productsRouter.post("/", async (req, res, next) => {
  try {
    const body = CreateProductInput.parse(req.body);
    const bodyWithJson = {
      ...body,
      attributes: (body.attributes ?? {}) as Prisma.InputJsonValue,
    };
    const product = await prisma.product.create({ data: bodyWithJson });

    res.status(201).json(product);
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:id/history
productsRouter.get("/:id/history", async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const versions = await prisma.listingVersion.findMany({
      where: { productId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        title: true,
        bullets: true,
        description: true,
        searchTerms: true,
        compliance: true,
        createdAt: true,
      },
    });
    res.json({ productId: id, versions });
  } catch (err) {
    next(err);
  }
});

export default productsRouter;
