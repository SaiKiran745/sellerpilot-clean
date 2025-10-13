import OpenAI from "openai";

export type AiProvider = {
  isEnabled: boolean;
  generateJson: (args: {
    system: string;
    user: string;
    schema: Record<string, any>;
  }) => Promise<any>;
};

export function createOpenAiProvider(): AiProvider {
  const key = process.env.OPENAI_API_KEY;
  const client = key ? new OpenAI({ apiKey: key }) : null;
  const model = process.env.AI_MODEL || "gpt-4o-mini";

  return {
    isEnabled: !!client,
    async generateJson({ system, user, schema }) {
      if (!client) throw new Error("OPENAI_API_KEY not set");
      const resp = await client.chat.completions.create({
        model,
        temperature: 0.3,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "listing_variant", schema },
        },
      } as any);
      const content = resp.choices?.[0]?.message?.content || "{}";
      try {
        return JSON.parse(content);
      } catch {
        return content;
      }
    },
  };
}
