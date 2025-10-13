export default async function handler(_req: any, res: any) {
  res.setHeader("content-type", "application/json");
  res.status(200).send(JSON.stringify({ ok: true }));
}

export const config = { maxDuration: 5 };
