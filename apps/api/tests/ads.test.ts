import request from "supertest";
import { createApp } from "../src/app";

describe("/api/ads/plan", () => {
  it("returns a mocked keyword plan", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/ads/plan")
      .send({
        attributes: { brand: "Acme", name: "Widget" },
        category: "Home & Kitchen",
        seeds: ["widget", "stainless widget"],
      });
    expect(res.status).toBe(200);
    expect(res.body.plan.length).toBeGreaterThan(0);
    expect(res.body.structure.adGroups.length).toBeGreaterThan(0);
  });
});
