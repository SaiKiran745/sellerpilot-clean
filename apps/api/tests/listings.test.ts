import request from "supertest";
import { createApp } from "../src/app";

describe("/api/listings/generate", () => {
  it("returns 3 mock variants", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/listings/generate")
      .send({
        attributes: { brand: "Acme", name: "Widget" },
        category: "Home & Kitchen",
      });
    expect(res.status).toBe(200);
    expect(res.body.variants).toHaveLength(3);
    expect(res.body.variants[0].bullets).toHaveLength(5);
  });
});
