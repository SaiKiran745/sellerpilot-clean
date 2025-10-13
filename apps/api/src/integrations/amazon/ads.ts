// apps/api/src/integrations/amazon/ads.ts
// Node 20+ has global fetch available.

export type AdsAccess = {
  accessToken: string; // from LWA
  profileId?: string; // set after listing profiles
  region: "NA" | "EU" | "FE";
};

// Mocked keyword ideas (keeps schema stable for MVP)
export async function adsKeywordIdeasMock(input: {
  attributes: Record<string, any>;
  category: string;
  seeds?: string[];
}) {
  const clusters = [
    {
      cluster: "core",
      keywords: ["brand widget", "widget"],
      suggested_bid: 0.6,
      rationale: "branded + head",
    },
    {
      cluster: "use case",
      keywords: ["home widget", "kitchen widget"],
      suggested_bid: 0.4,
      rationale: "contextual",
    },
    {
      cluster: "long tail",
      keywords: ["stainless widget 24oz", "bpa free widget"],
      suggested_bid: 0.3,
      rationale: "intent long-tail",
    },
  ];
  const negatives: string[] = ["free", "discount", "coupon"];
  return { clusters, negatives };
}

// Discover Ads profiles (mock when MOCK_LWA=1)
export async function listAdsProfiles(
  accessToken: string,
  region: "NA" | "EU" | "FE" = "NA",
) {
  if (process.env.MOCK_LWA === "1") {
    return [
      {
        profileId: "mock-profile",
        countryCode: "US",
        marketplaceStringId: "ATVPDKIKX0DER",
      },
    ];
  }
  const endpoints = {
    NA: "https://advertising-api.amazon.com",
    EU: "https://advertising-api-eu.amazon.com",
    FE: "https://advertising-api-fe.amazon.com",
  };
  const res = await fetch(`${endpoints[region]}/v2/profiles`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Amazon-Advertising-API-ClientId": process.env.ADSAPI_CLIENT_ID as string,
    },
  });
  if (!res.ok) throw new Error(`Ads profiles failed: ${res.status}`);
  return res.json() as Promise<
    Array<{
      profileId: string;
      countryCode: string;
      marketplaceStringId: string;
    }>
  >;
}
