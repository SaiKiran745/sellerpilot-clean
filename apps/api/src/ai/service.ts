// apps/api/src/ai/service.ts
import { ListingVariant } from "../types";
import { checkTitle } from "../lib/compliance";
import { createOpenAiProvider } from "./provider";

// Create provider FIRST, then log it
const provider = createOpenAiProvider();
if (process.env.NODE_ENV !== "test") {
  console.log("AI provider:", provider.isEnabled ? "openai" : "mock");
}

// If you prefer the alias, keep it here; otherwise use ListingVariant directly
const AiVariantSchema = ListingVariant;

// Simple prompts (replace with your richer prompts if you already have them)
const LISTING_SYSTEM_PROMPT =
  "You are an assistant that writes Amazon listing copy. Return STRICT JSON only.";
const buildListingUserPrompt = (input: {
  attributes: Record<string, any>;
  category: string;
}) => `Category: ${input.category}
Attributes: ${JSON.stringify(input.attributes)}
Return one variant with: title, 5 bullets, description, search_terms, compliance_flags[]`;

// -------- Real generator (uses OpenAI if key is set) --------
export async function generateListingVariants(input: {
  attributes: Record<string, any>;
  category: string;
  existingText?: { title?: string; bullets?: string[]; description?: string };
}) {
  // Fallback to mock if no OPENAI_API_KEY
  if (!provider.isEnabled) return generateListingVariantsMock(input);

  const system = LISTING_SYSTEM_PROMPT;
  const user = buildListingUserPrompt(input);

  // JSON schema the model must follow
  const jsonSchema = {
    type: "object",
    additionalProperties: false,
    properties: {
      title: { type: "string" },
      bullets: {
        type: "array",
        minItems: 5,
        maxItems: 5,
        items: { type: "string" },
      },
      description: { type: "string" },
      search_terms: { type: "string" },
      compliance_flags: { type: "array", items: { type: "string" } },
    },
    required: [
      "title",
      "bullets",
      "description",
      "search_terms",
      "compliance_flags",
    ],
  } as const;

  const makeOne = async (suffix: string) => {
    const json = await provider.generateJson({
      system,
      user: `${user}\nVariant: ${suffix}`,
      schema: jsonSchema,
    });

    const parsed = ListingVariant.parse(json);
    const enforcedFlags = Array.from(
      new Set([...parsed.compliance_flags, ...checkTitle(parsed.title)]),
    );
    return { ...parsed, compliance_flags: enforcedFlags };
  };

  const v1 = await makeOne("v1");
  const v2 = await makeOne("v2");
  const v3 = await makeOne("v3");
  return [v1, v2, v3];
}

// -------- Mock fallback (unchanged shape) --------
export async function generateListingVariantsMock(input: {
  attributes: Record<string, any>;
  category: string;
  existingText?: { title?: string; bullets?: string[]; description?: string };
}) {
  // Build prompts (kept for future real model call)
  const system = LISTING_SYSTEM_PROMPT;
  const user = buildListingUserPrompt(input);
  void system;
  void user;

  // Deterministic mock respecting the schema
  const baseTitle = `${input.attributes.brand ?? "Brand"} ${
    input.attributes.name ?? "Product"
  } for ${input.category}`.slice(0, 120);

  const bullets = [
    "Premium materials and precise fit deliver reliable performance for daily use at home, work, and travel with minimal maintenance and setup.",
    "Engineered for durability and ease of use; compatible with common accessories; clear instructions reduce returns and support tickets.",
    "Thoughtful design details improve comfort and convenience, addressing customer pain points identified in top reviews and competitor gaps.",
    "Quality-assured manufacturing with safety-tested components; packaging protects during transit to minimize damage and defects.",
    "Versatile for multiple scenarios and audiences; simple care guidelines extend product life and maintain appearance over time.",
  ];

  const description =
    "Benefit-led, compliant description placeholder. Replace with AI output later; ensure it stays within 700–1,200 chars when live.";
  const search = "seed one; seed two; seed three";

  const make = (suffix: string) =>
    AiVariantSchema.parse({
      title: `${baseTitle} ${suffix}`.slice(0, 120),
      bullets,
      description,
      search_terms: search,
      compliance_flags: checkTitle(`${baseTitle} ${suffix}`),
    });

  return [make("v1"), make("v2"), make("v3")];
}
