import OpenAI from "openai";

export type AiProvider = {
  isEnabled: boolean;
  /**
   * Ask the model to return STRICT JSON conforming to the given JSON Schema.
   * Returns the parsed JSON object (not a string).
   */
  generateJson: (args: {
    system: string;
    user: string;
    schema: Record<string, any>;
  }) => Promise<any>;
};

export function createOpenAiProvider(): AiProvider {
  const key = process.env.OPENAI_API_KEY;
  const client = key ? new OpenAI({ apiKey: key }) : null;

  // NOTE: you were reading AI_MODEL here; keep that, but set it in env.
  // Example: AI_MODEL=gpt-4o-mini (good default)
  const model = process.env.AI_MODEL || "gpt-4o-mini";

  return {
    isEnabled: !!client,
    async generateJson({ system, user, schema }) {
      if (!client) throw new Error("OPENAI_API_KEY not set");

      // IMPORTANT: Do NOT set temperature/top_p — some models only allow defaults.
      // We also use response_format: json_schema for structured output.
      const resp = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "listing_variant", schema },
        },
        // temperature: 0.3,            // ❌ REMOVE
        // top_p: 1,                    // ❌ DON'T SEND
        // presence_penalty/frequency_penalty — also avoid unless needed
      } as any);

      const content = resp.choices?.[0]?.message?.content ?? "{}";

      try {
        return JSON.parse(content);
      } catch (e) {
        // Bubble up a useful error if the model returned non-JSON
        throw new Error(
          `OpenAI returned non-JSON. First 200 chars:\n${String(content).slice(0, 200)}`
        );
      }
    },
  };
}
