import { describe, expect, it } from "vitest";
import { loadConnection, normalizeBase, saveConnection } from "./connection";

describe("connection", () => {
  it("normalizes a host to an origin", () => {
    expect(normalizeBase("")).toBe("");
    expect(normalizeBase("demeter.local")).toBe("http://demeter.local");
    expect(normalizeBase("http://192.168.1.50:8080/api")).toBe("http://192.168.1.50:8080");
    expect(() => normalizeBase("://")).toThrow(/host/i);
  });

  it("stores the host and token", () => {
    const storage = new Map<string, string>();
    const memory = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
      clear: () => storage.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    saveConnection({ base: "http://demeter.local", token: "token-1234" }, memory);
    expect(loadConnection(memory)).toEqual({ base: "http://demeter.local", token: "token-1234" });
  });
});
