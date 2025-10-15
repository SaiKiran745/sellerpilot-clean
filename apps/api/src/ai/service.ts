import { ListingVariant } from "../types";
import { checkTitle } from "../lib/compliance";
import { createOpenAiProvider } from "./provider";

const provider = createOpenAiProvider();
if (process.env.NODE_ENV !== "test") {
  console.log("AI provider:", provider.isEnabled ? "openai" : "disabled");
}

// Reuse your Zod schema for validation
const AiVariantSchema = ListingVariant;

const LISTING_SYSTEM_PROMPT =
  "You are an assistant that writes Amazon listing copy. Return STRICT JSON only.";

const buildListingUserPrompt = (input: {
  attributes: Record<string, any>;
  category: string;
}) =>
  `Category: ${input.category}
Attributes: ${JSON.stringify(input.attributes)}
Return a SINGLE variant object with fields:
- title (string, <= 180 chars, no emojis)
- bullets (array of 5 short bullet strings, no emojis)
- description (string, concise, 400–800 chars, no emojis)
- search_terms (string; semicolon-separated)
- compliance_flags (array of strings: any potential policy flags detected)`;

/**
 * Generate 3 variants by asking the model 3 times with a small suffix.
 * Validates each with Zod and enforces compliance flags from title.
 */
export async function generateListingVariants(input: {
  attributes: Record<string, any>;
  category: string;
  existingText?: { title?: string; bullets?: string[]; description?: string };
}) {
  if (!provider.isEnabled) {
    throw new Error(
      "OPENAI_API_KEY not set (AI is disabled). Set it in env to use OpenAI."
    );
  }

  const system = LISTING_SYSTEM_PROMPT;
  const baseUser = buildListingUserPrompt(input);

  // JSON schema the model must follow (matches your ListingVariant)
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
      user: `${baseUser}\nVariant: ${suffix}`,
      schema: jsonSchema,
    });

    const parsed = AiVariantSchema.parse(json);
    const enforcedFlags = Array.from(
      new Set([...parsed.compliance_flags, ...checkTitle(parsed.title)])
    );
    return { ...parsed, compliance_flags: enforcedFlags };
  };

  const v1 = await makeOne("v1");
  const v2 = await makeOne("v2");
  const v3 = await makeOne("v3");
  return [v1, v2, v3];
}
