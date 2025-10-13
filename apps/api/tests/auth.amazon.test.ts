import request from "supertest";
import { createApp } from "../src/app";

describe("Amazon LWA (mocked)", () => {
  const app = createApp();

  it("builds an auth URL", async () => {
    const res = await request(app).post("/api/auth/amazon/init").send({
      userId: "user_demo",
      marketplaceId: "ATVPDKIKX0DER", // US
    });
    expect(res.status).toBe(200);
    expect(res.body.url).toContain("https://www.amazon.com/ap/oa?");
  });

  it("handles callback and stores refresh token (mock)", async () => {
    const res = await request(app).get("/api/auth/amazon/callback").query({
      code: "demoCode",
      userId: "user_demo",
      marketplaceId: "ATVPDKIKX0DER",
      sellerId: "A1SELLERID",
    });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.accountId).toBeTruthy();
  });
});
