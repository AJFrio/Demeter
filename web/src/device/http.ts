import type { Device } from "./model";

export interface HttpRequest {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  body: string;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key",
  "Cache-Control": "no-store",
};

export function handleHttp(device: Device, request: HttpRequest): HttpResponse {
  const method = request.method.toUpperCase();
  const path = pathOf(request.url);
  if (method === "OPTIONS") {
    return { status: 204, headers: { ...CORS }, body: "" };
  }
  if (path === "/setup/wifi" && method === "POST") {
    return setupWifi(device, request.body);
  }
  const result = device.handle(method, path, request.body, tokenOf(request.headers));
  return {
    status: result.status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(result.body),
  };
}

function setupWifi(device: Device, raw: string): HttpResponse {
  const params = new URLSearchParams(raw);
  const ssid = params.get("ssid") ?? "";
  const password = params.get("password") ?? "";
  const result = device.handle("POST", "/api/v1/wifi", JSON.stringify({ ssid, password }), "", true);
  if (result.status !== 200) {
    return {
      status: 400,
      headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" },
      body: "SSID is required.",
    };
  }
  return {
    status: 200,
    headers: { ...CORS, "Content-Type": "text/html; charset=utf-8" },
    body: "<p>Saved. The controller is joining that network.</p>",
  };
}

function tokenOf(headers: Record<string, string | undefined>): string {
  const apiKey = header(headers, "x-api-key");
  if (apiKey) return apiKey.trim();
  const auth = header(headers, "authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  return match ? match[1].trim() : "";
}

function header(headers: Record<string, string | undefined>, name: string): string | undefined {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1];
}

function pathOf(url: string): string {
  const query = url.indexOf("?");
  let path = query >= 0 ? url.slice(0, query) : url;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep the raw path */
  }
  return path || "/";
}
