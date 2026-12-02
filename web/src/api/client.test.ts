import { afterEach, describe, expect, it } from "vitest";
import { createDevice, type Device } from "../device/model";
import { handleHttp } from "../device/http";
import { ApiError, DemeterClient } from "./client";

function install(device: Device) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://127.0.0.1");
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const result = handleHttp(device, {
      method: init?.method ?? "GET",
      url: url.pathname,
      headers,
      body: typeof init?.body === "string" ? init.body : "",
    });
    return new Response(result.body, { status: result.status, headers: result.headers });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

describe("DemeterClient", () => {
  let restore = () => {};
  afterEach(() => restore());

  it("reads status and surfaces controller errors", async () => {
    const device = createDevice();
    restore = install(device);
    const client = new DemeterClient("http://127.0.0.1");
    const status = await client.getStatus();
    expect(status.wifi.mdns).toBe("demeter.local");
    await expect(client.putTargets({ ecMin: 3, ecMax: 4 })).rejects.toMatchObject({
      status: 400,
      code: "ec_above_sensor_range",
    } satisfies Partial<ApiError>);
  });

  it("sends the bearer token after one is set", async () => {
    const device = createDevice();
    restore = install(device);
    const open = new DemeterClient("http://127.0.0.1");
    await open.putConfig({ apiToken: "token-1234" });
    const locked = new DemeterClient("http://127.0.0.1");
    await expect(locked.getStatus()).rejects.toMatchObject({ code: "unauthorized", status: 401 });
    const authed = new DemeterClient("http://127.0.0.1", "token-1234");
    expect((await authed.getStatus()).ok).toBe(true);
  });
});
