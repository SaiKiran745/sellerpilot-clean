import request from "supertest";
import { createApp } from "../src/app";

describe("/api/products/:id/history", () => {
  it("returns empty list for now", async () => {
    const app = createApp();
    const res = await request(app).get("/api/products/demo/history");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ productId: "demo", versions: [] });
  });
});
