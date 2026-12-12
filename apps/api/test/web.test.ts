import { fileURLToPath } from "node:url";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";

const webRoot = fileURLToPath(new URL("./fixtures/web", import.meta.url));

describe("the web app", () => {
  const app = createApp(undefined, { webRoot });

  it("serves index.html at /", async () => {
    const res = await request(app).get("/");

    expect(res.status).toBe(200);
    expect(res.type).toBe("text/html");
    expect(res.text).toContain("<title>AI Travel Planner</title>");
  });

  it("serves the built assets", async () => {
    const res = await request(app).get("/assets/app.js");

    expect(res.status).toBe(200);
    expect(res.type).toBe("text/javascript");
  });

  it("serves index.html for the app's own routes, so the browser router can show them", async () => {
    const res = await request(app).get("/groups/9a8b7c6d/plans");

    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>AI Travel Planner</title>");
  });

  it.each(["/v1/nothing-here", "/v2/nothing-here", "/v2"])(
    "leaves %s to the API, which answers with a problem",
    async (path) => {
      const res = await request(app).get(path);

      expect(res.status).toBe(404);
      expect(res.type).toBe("application/problem+json");
    },
  );

  it("serves no page when no web app is built", async () => {
    const res = await request(createApp()).get("/");

    expect(res.status).toBe(404);
  });
});
