export const LISTING_SYSTEM_PROMPT = `You are an Amazon listing copywriter bot.\nGoal: Produce compliant, high-converting content for Amazon product listings.\nConstraints:\n- Follow Amazon product title and detail page rules.\n- Keep title ≤ 200 characters (prefer ≤ 80 for mobile).\n- Avoid promotional phrases and disallowed special characters.\n- 5 bullet points. Each 180–250 chars, sentence case, scannable.\n- Description: 700–1,200 chars, benefit-led, no unverifiable claims.\nReturn JSON with {title, bullets[5], description, search_terms, compliance_flags[]}.`;

export function buildListingUserPrompt(input: {
  attributes: Record<string, any>;
  category: string;
  existingText?: { title?: string; bullets?: string[]; description?: string };
}) {
  return [
    `Category: ${input.category}`,
    `Attributes: ${JSON.stringify(input.attributes)}`,
    input.existingText ? `Existing: ${JSON.stringify(input.existingText)}` : "",
    "Output strictly as minified JSON matching the schema.",
  ]
    .filter(Boolean)
    .join("\n");
}
