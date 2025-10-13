// apps/api/src/types.ts
import { z } from "zod";

export const GenerateListingInput = z.object({
  // v4-safe: either z.record(z.string(), z.unknown()) or z.record(z.unknown())
  attributes: z.record(z.string(), z.unknown()),
  category: z.string(),
  existingText: z
    .object({
      title: z.string().optional(),
      bullets: z.array(z.string()).optional(),
      description: z.string().optional(),
    })
    .optional(),
});
export type GenerateListingInput = z.infer<typeof GenerateListingInput>;

export const ListingVariant = z.object({
  title: z.string(),
  // v4-safe: enforce exactly 5 with min/max
  bullets: z.array(z.string()).min(5).max(5),
  description: z.string(),
  search_terms: z.string(),
  compliance_flags: z.array(z.string()),
});
export type ListingVariant = z.infer<typeof ListingVariant>;

export const ValidateListingInput = z.object({
  title: z.string().optional(),
  bullets: z.array(z.string()).optional(),
  description: z.string().optional(),
});
export type ValidateListingInput = z.infer<typeof ValidateListingInput>;
