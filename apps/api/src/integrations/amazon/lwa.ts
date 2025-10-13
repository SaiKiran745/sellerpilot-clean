// apps/api/src/integrations/amazon/lwa.ts
export async function exchangeAuthCodeForRefreshToken(code: string) {
  const client_id = process.env.AMZ_LWA_CLIENT_ID!;
  const client_secret = process.env.AMZ_LWA_CLIENT_SECRET!;
  const redirect_uri = process.env.AMZ_LWA_REDIRECT_URI!;

  const resp = await fetch("https://api.amazon.com/auth/o2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri,
      client_id,
      client_secret,
    }),
  });

  if (!resp.ok)
    throw new Error(`LWA exchange failed: ${resp.status} ${await resp.text()}`);
  return resp.json() as Promise<
    { refresh_token: string } & Record<string, any>
  >;
}
export async function exchangeAuthCodeForTokens(_: {
  code: string;
  redirect_uri: string;
  client_id: string;
  client_secret: string;
}) {
  throw new Error("Ads LWA not implemented yet");
}
export async function refreshAccessToken() {
  throw new Error("Not implemented");
}
