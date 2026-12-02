import type { IncomingMessage, ServerResponse } from "node:http";
import type { Device } from "../src/device/model";
import { handleHttp } from "../src/device/http";
import { saveMockDevice } from "./persist";

export function handleNode(
  device: Device,
  file: string,
  req: IncomingMessage,
  res: ServerResponse,
  next?: () => void,
): void {
  const url = req.url ?? "/";
  const pathOnly = url.split("?")[0] ?? url;
  if (next && pathOnly !== "/setup/wifi" && !pathOnly.startsWith("/api/")) {
    next();
    return;
  }
  if (!next && (pathOnly === "/" || pathOnly === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(
      "<p>Demeter mock is running. Open <a href=\"/api/v1/status\">/api/v1/status</a>. The phone UI is <code>npm run dev</code> in <code>web/</code>.</p>",
    );
    return;
  }
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
  req.on("end", () => {
    const headers: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      headers[key] = Array.isArray(value) ? value.join(", ") : value;
    }
    const result = handleHttp(device, {
      method: req.method ?? "GET",
      url,
      headers,
      body: Buffer.concat(chunks).toString("utf8"),
    });
    if (req.method && !["GET", "HEAD", "OPTIONS"].includes(req.method) && result.status < 400) {
      saveMockDevice(file, device);
    }
    res.statusCode = result.status;
    for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
    res.end(result.body);
  });
}
