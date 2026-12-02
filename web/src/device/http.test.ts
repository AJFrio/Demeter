import { describe, expect, it } from "vitest";
import { createDevice } from "./model";
import { handleHttp } from "./http";

describe("HTTP adapter", () => {
  it("adds CORS and accepts a bearer token", () => {
    const device = createDevice();
    device.handle("PUT", "/api/v1/config", JSON.stringify({ apiToken: "token-1234" }));
    const denied = handleHttp(device, { method: "GET", url: "/api/v1/status", headers: {}, body: "" });
    expect(denied.status).toBe(401);
    expect(denied.headers["Access-Control-Allow-Origin"]).toBe("*");
    const allowed = handleHttp(device, {
      method: "GET",
      url: "/api/v1/status/",
      headers: { Authorization: "Bearer token-1234" },
      body: "",
    });
    expect(allowed.status).toBe(200);
    expect(JSON.parse(allowed.body).ok).toBe(true);
  });

  it("accepts the setup form without repeating the password", () => {
    const device = createDevice();
    const saved = handleHttp(device, {
      method: "POST",
      url: "/setup/wifi",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "ssid=grow&password=secret-pass",
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toContain("Saved");
    expect(saved.body).not.toContain("secret-pass");
    const config = device.handle("GET", "/api/v1/config", "");
    expect(JSON.stringify(config.body)).not.toContain("secret-pass");
    expect(JSON.stringify(config.body)).toContain("grow");
  });
});
