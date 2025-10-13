# SellerPilot (MVP)

## Quickstart

1. Install pnpm: `npm i -g pnpm`
2. API deps: `cd apps/api && pnpm i`
3. Create DB (Docker): `docker run --name spg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16`
4. Create `.env` from `.env.example` and set `DATABASE_URL` if needed.
5. Prisma: `pnpm prisma:generate && pnpm prisma:migrate`
6. Dev server: `pnpm dev` (listens on :4000)
7. Health: `curl http://localhost:4000/health`
8. Mock generate: `curl -X POST http://localhost:4000/api/listings/generate -H 'Content-Type: application/json' -d '{"attributes":{"brand":"Acme","name":"Widget"},"category":"Home & Kitchen"}'`
