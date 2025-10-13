import request from "supertest";
import { createApp } from "../src/app";

describe("/api/listings/validate", () => {
  const app = createApp();

  it("flags an overlength title and short bullets", async () => {
    const res = await request(app)
      .post("/api/listings/validate")
      .send({
        title: "A".repeat(210),
        bullets: Array.from({ length: 5 }, () => "short bullet"),
        description: "ok",
      });
    expect(res.status).toBe(200);
    expect(res.body.is_compliant).toBe(false);
    expect(res.body.flags.join(" ")).toMatch(/Title exceeds 200|under 180/);
  }, 15000); // 15s just to be safe on slower machines
});
