import SellingPartnerAPI from "selling-partner-api";
import prisma from "../../lib/prisma";

function makeConfig(refresh_token: string) {
  return {
    region: process.env.SPAPI_REGION || "us-east-1",
    endpoint:
      process.env.SPAPI_ENDPOINT || "https://sellingpartnerapi-na.amazon.com",
    refresh_token,
    credentials: {
      SELLING_PARTNER_APP_CLIENT_ID: process.env.AMZ_LWA_CLIENT_ID!,
      SELLING_PARTNER_APP_CLIENT_SECRET: process.env.AMZ_LWA_CLIENT_SECRET!,
      AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID!,
      AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY!,
      AWS_SELLING_PARTNER_ROLE:
        process.env.AWS_SELLING_PARTNER_ROLE || undefined,
    },
  };
}

export async function withSpApiFromUser<T>(
  userId: string,
  fn: (sp: any) => Promise<T>,
): Promise<T> {
  const seller = await prisma.sellerAccount.findFirst({ where: { userId } });
  const token = (seller as any)?.lwaRefreshTok;
  if (!token) throw new Error("Missing LWA refresh token for user");
  const sp = new (SellingPartnerAPI as any)(makeConfig(token));
  return fn(sp);
}

export async function getMarketplaceParticipations(userId: string) {
  return withSpApiFromUser(userId, async (sp) => {
    const res = await sp.callAPI({
      operation: "getMarketplaceParticipations",
      endpoint: "sellers",
    });
    return res;
  });
}
