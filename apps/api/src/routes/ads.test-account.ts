import { Router } from "express";
import { z } from "zod";
import fetch from "node-fetch";

const router = Router();

const regionSchema = z.enum(["NA", "EU", "FE"]);
const ADS_AUTH_PAGES: Record<"NA" | "EU" | "FE", string> = {
  NA: "https://www.amazon.com/ap/oa",
  EU: "https://eu.account.amazon.com/ap/oa",
  FE: "https://apac.account.amazon.com/ap/oa",
};

/**
 * GET /api/ads/test-account/create?region=NA
 * - Validates your env and scope
 * - Returns a handy instruction payload + a pre-built URL to re-consent
 *   (so you can ensure the extra scope `advertising::test:create_account` is granted)
 *
 * Then, use the **Amazon Ads Postman collection** to actually create the Test Account.
 */
router.get("/ads/test-account/create", async (req, res) => {
  try {
    const region = regionSchema.parse(req.query.region ?? "NA");
    const clientId = process.env.ADSAPI_CLIENT_ID;
    const redirectUri = process.env.AMZ_ADS_REDIRECT_URI;

    if (!clientId || !redirectUri) {
      return res.status(400).json({
        error: "Missing env",
        missing: {
          ADSAPI_CLIENT_ID: !clientId,
          AMZ_ADS_REDIRECT_URI: !redirectUri,
        },
      });
    }

    // Build an auth URL that includes the test account scope
    // (User should visit this to ensure the new scope is granted.)
    const url = new URL(ADS_AUTH_PAGES[region]);
    url.searchParams.set("client_id", clientId);
    url.searchParams.set(
      "scope",
      "advertising::campaign_management advertising::test:create_account",
    );
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirectUri);

    return res.json({
      ok: true,
      message:
        "Use the URL below to re-consent with the additional test-account scope, then use the Amazon Ads Postman collection to create a Test Account. After that, /api/ads/profiles will return one or more profileIds.",
      auth_grant_url: url.toString(),
      next_steps: [
        "1) Open auth_grant_url, sign in, click Allow.",
        "2) In the Amazon Ads Postman collection, run the 'Create Test Account' request for your region.",
        "3) Call /api/ads/profiles?region=NA to see your new profileId(s).",
      ],
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ error: "Internal error", details: String(err?.message || err) });
  }
});

export default router;
