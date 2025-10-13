import request from "supertest";
import { createApp } from "../src/app";

describe("persistence", () => {
  const app = createApp();
  let productId = "";

  it("creates a product", async () => {
    const res = await request(app)
      .post("/api/products")
      .send({
        userId: "user_demo",
        title: "Demo Product",
        attributes: { brand: "Acme", name: "Widget" },
      });
    expect(res.status).toBe(201);
    productId = res.body.id;
    expect(productId).toBeTruthy();
  });

  it("saves a listing version and shows in history", async () => {
    const save = await request(app)
      .post("/api/listings/save-version")
      .send({
        productId,
        status: "draft",
        title: "Acme Widget v1",
        bullets: [
          "b1 xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
          "b2 xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
          "b3 xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
          "b4 xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
          "b5 xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        ],
        description: "desc",
        search_terms: "seed one; seed two",
        compliance: { flags: [] },
      });
    expect(save.status).toBe(201);

    const hist = await request(app).get(`/api/products/${productId}/history`);
    expect(hist.status).toBe(200);
    expect(hist.body.versions.length).toBeGreaterThan(0);
    expect(hist.body.versions[0].title).toBe("Acme Widget v1");
  });
});
