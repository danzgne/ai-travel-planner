import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.ts";
import { datasetOf, rawPlace } from "../places/fixture.ts";

const data = datasetOf(
  [
    rawPlace("p2", {
      name_en: "Two",
      category: "park_nature",
      district: "Quận 3",
      indoor_outdoor: "outdoor",
      images: [{ file: "p2.jpg", author: "A", license: "CC0", page: "https://x.test/p2" }],
    }),
    rawPlace("p1", { opening_hours: null }),
  ],
  ["p2", "p1"],
);
const app = createApp(undefined, { data });

describe("GET /v2/places", () => {
  it("returns summaries sorted by id", async () => {
    const res = await request(app).get("/v2/places");

    expect(res.status).toBe(200);
    expect(res.type).toBe("application/json");
    expect(res.body.places.map((p: { id: string }) => p.id)).toEqual(["p1", "p2"]);
    expect(res.body.places[1]).toEqual({
      id: "p2",
      name: "Place p2",
      nameEn: "Two",
      category: "park_nature",
      district: "Quận 3",
      setting: "outdoor",
      priceLevel: 1,
      ticketPriceVnd: 0,
      lat: 10.77,
      lon: 106.7,
      image: {
        file: "p2.jpg",
        author: "A",
        license: "CC0",
        licenseUrl: null,
        page: "https://x.test/p2",
      },
      candidate: true,
    });
    expect(res.body.places[0].image).toBeNull();
    expect(res.body.places[0].candidate).toBe(false);
  });

  it("filters and ANDs the parameters", async () => {
    const res = await request(app)
      .get("/v2/places")
      .query({ district: "Quận 3", setting: "outdoor" });
    expect(res.body.places.map((p: { id: string }) => p.id)).toEqual(["p2"]);

    const none = await request(app).get("/v2/places").query({ district: "Quận 3", type: "cafe" });
    expect(none.status).toBe(200);
    expect(none.body).toEqual({ places: [] });
  });

  it("filters by day and time", async () => {
    const open = await request(app).get("/v2/places?day=mon&time=09:00");
    expect(open.body.places.map((p: { id: string }) => p.id)).toEqual(["p2"]);
    const closed = await request(app).get("/v2/places?day=mon&time=17:00");
    expect(closed.body.places).toEqual([]);
  });

  it.each([
    ["time=25:00&day=mon", "/query/time"],
    ["time=09:00", "/query/day"],
    ["priceLevel=7", "/query/priceLevel"],
    ["priceLevel=abc", "/query/priceLevel"],
    ["setting=underwater", "/query/setting"],
    ["day=funday", "/query/day"],
    ["type=a&type=b", "/query/type"],
  ])("400 validation for %s", async (qs, pointer) => {
    const res = await request(app).get(`/v2/places?${qs}`);

    expect(res.status).toBe(400);
    expect(res.type).toBe("application/problem+json");
    expect(res.body.type).toBe("https://ai-travel-planner.example/problems/validation");
    expect(res.body.errors.map((e: { pointer: string }) => e.pointer)).toContain(pointer);
  });

  it("lists every broken parameter", async () => {
    const res = await request(app).get("/v2/places?priceLevel=9&setting=x");
    expect(res.body.errors).toHaveLength(2);
  });
});

describe("GET /v2/places/{placeId}", () => {
  it("returns the full place with menu, hours and image credits", async () => {
    const res = await request(app).get("/v2/places/p2");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: "p2",
      categoryVi: "Bảo tàng",
      address: "1 Lê Lợi, Quận 1",
      typicalDurationMin: 60,
      interests: ["history"],
      hoursNote: null,
      candidate: true,
      menu: [{ id: "p2-m1", name: "Item p2-m1", kind: "ticket", priceVnd: 50000 }],
      images: [{ file: "p2.jpg", author: "A", license: "CC0", licenseUrl: null }],
    });
    expect(res.body.hours.mon).toEqual([["08:00", "17:00"]]);
    expect(res.body.hours.tue).toEqual([]);
  });

  it("returns hours null when unknown", async () => {
    const res = await request(app).get("/v2/places/p1");
    expect(res.body.hours).toBeNull();
  });

  it("404 not-found for an unknown id", async () => {
    const res = await request(app).get("/v2/places/p999");

    expect(res.status).toBe(404);
    expect(res.type).toBe("application/problem+json");
    expect(res.body.type).toBe("https://ai-travel-planner.example/problems/not-found");
  });
});
