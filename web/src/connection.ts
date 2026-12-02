const HOST_KEY = "demeter.host";
const TOKEN_KEY = "demeter.token";

export interface SavedConnection {
  base: string;
  token: string;
}

export function normalizeBase(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error("Enter a host like demeter.local or 192.168.1.50.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Enter a host like demeter.local or 192.168.1.50.");
  }
  return url.origin;
}

export function hostLabel(base: string): string {
  if (!base) {
    if (typeof location === "undefined") return "this page";
    return location.host || "this page";
  }
  return base.replace(/^https?:\/\//, "");
}

export function loadConnection(storage: Storage | null = safeStorage()): SavedConnection {
  if (!storage) return { base: "", token: "" };
  return {
    base: storage.getItem(HOST_KEY) ?? "",
    token: storage.getItem(TOKEN_KEY) ?? "",
  };
}

export function saveConnection(connection: SavedConnection, storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  if (connection.base) storage.setItem(HOST_KEY, connection.base);
  else storage.removeItem(HOST_KEY);
  if (connection.token) storage.setItem(TOKEN_KEY, connection.token);
  else storage.removeItem(TOKEN_KEY);
}

export function clearConnection(storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  storage.removeItem(HOST_KEY);
  storage.removeItem(TOKEN_KEY);
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
