import { withSpApiFromUser } from "./spapi";

// Minimal attribute mapping from your ListingVersion -> SP-API Listings Items.
// Note: Attributes vary by productType/locale. This is a pragmatic starter that
// works in many NA cases. We’ll refine per marketplace after first call.
function buildAttributesFromVersion(v: {
  title: string;
  bullets: string[];
  description: string;
  searchTerms?: string;
}) {
  // SP-API expects arrays for bullets/keywords, strings for item_name/description.
  return {
    item_name: [{ value: v.title.slice(0, 200) }],
    bullet_point: v.bullets
      .slice(0, 5)
      .map((b) => ({ value: b.slice(0, 250) })),
    generic_keyword: (v.searchTerms || "")
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 50)
      .map((kw) => ({ value: kw })),
    product_description: [{ value: v.description.slice(0, 2000) }],
  };
}

/**
 * Upsert a listing for a SKU via listingsItems_2021-08-01.putListingsItem
 * @param userId "dev-user" in your local setup
 * @param sellerId from Seller Central (we store it on SellerAccount)
 * @param sku your SKU (e.g., "SKU-123")
 * @param marketplaceId e.g., "ATVPDKIKX0DER" (US)
 * @param version the saved ListingVersion row
 */
export async function putListingFromVersion(args: {
  userId: string;
  sellerId: string;
  sku: string;
  marketplaceId: string;
  version: {
    title: string;
    bullets: string[];
    description: string;
    searchTerms?: string;
  };
}) {
  const { userId, sellerId, sku, marketplaceId, version } = args;
  const attributes = buildAttributesFromVersion(version);

  // Minimal body; productType is required. "PRODUCT" is generic & acceptable in many cases.
  const body = {
    productType: "PRODUCT",
    requirements: "LISTING", // or "LISTING_OFFER_ONLY" if you only send offer
    attributes,
  };

  return withSpApiFromUser(userId, async (sp: any) => {
    const res = await sp.callAPI({
      endpoint: "listingsItems_2021-08-01",
      operation: "putListingsItem",
      path: { sellerId, sku },
      query: { marketplaceIds: [marketplaceId] },
      body,
    });
    return res;
  });
}
