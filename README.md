# SellerPilot

SellerPilot is a full-stack platform that automates Amazon catalog and advertising work for sellers. It generates listing content with an LLM, checks it against Amazon's listing rules and feed schema before anything is submitted, and connects to a seller's Amazon accounts through Login with Amazon.

Live site: [sellerpilot.in](https://www.sellerpilot.in/)

## What it does

- **AI listing generation.** Turns product attributes into a title, bullets and description using OpenAI structured outputs (`response_format: json_schema`), so the model returns predictable fields instead of free text (`apps/api/src/ai/`).
- **Compliance checks.** Flags titles and bullets that break common Amazon rules: length limits, promotional phrases, disallowed characters, and contact details (`apps/api/src/lib/compliance.ts`).
- **Feed validation.** Validates listing feeds against a JSON Schema with AJV before submission, so malformed feeds are caught early (`apps/api/src/routes/feeds.ts`, `apps/api/src/schemas/`).
- **Amazon account connection.** Login with Amazon (OAuth 2.0) for the Selling Partner API and the Amazon Ads API, with token refresh and persistence (`apps/api/src/integrations/amazon/`, `apps/api/src/routes/auth_amazon.ts`).
- **Ads.** Lists a seller's Ads profiles and campaigns after they connect (`apps/api/src/routes/ads.*.ts`).
- **Data model.** PostgreSQL through Prisma for users, seller accounts, products, listing versions, ad ideas and subscriptions (`apps/api/prisma/schema.prisma`).

## Stack

| Layer | Tech |
|---|---|
| API | Node.js 20, TypeScript, Express, Prisma, PostgreSQL, BullMQ + Redis |
| AI | OpenAI API (structured outputs, JSON Schema) |
| Amazon | Selling Partner API, Amazon Ads API, Login with Amazon (OAuth 2.0) |
| Validation | AJV, JSON Schema, Zod |
| Front end | Next.js 14, React 18, Tailwind CSS (`apps/demo`) |
| Tests | Jest, Supertest (`apps/api/tests`) |

## Repository layout

```
apps/
  api/      Express API: routes, Amazon integrations, AI service, Prisma schema, tests
  demo/     Next.js front end
```

## Run locally

Requires Node 20, pnpm and Docker.

```bash
npm i -g pnpm
cd apps/api && pnpm i
docker run --name spg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
cp .env.example .env        # then set DATABASE_URL and the API keys you need
pnpm generate && pnpm db:push
pnpm dev                    # API on http://localhost:4000
curl http://localhost:4000/health
```

Run the tests from `apps/api` with `pnpm test`.

Amazon and OpenAI features need your own credentials in `.env`. See `apps/api/.env.example` for the variable names.
