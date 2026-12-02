import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, DemeterClient } from "./api/client";
import type { DoseEvent, HistorySample, Status } from "./api/types";
import { clearConnection, hostLabel, loadConnection, normalizeBase, saveConnection, type SavedConnection } from "./connection";

interface DeviceContextValue {
  connection: SavedConnection;
  client: DemeterClient;
  status: Status | null;
  history: HistorySample[];
  doses: DoseEvent[];
  connected: boolean;
  phase: "probing" | "ready";
  connectionError: string | null;
  updatedAt: number | null;
  connect: (host: string, token: string) => Promise<void>;
  forget: () => void;
  run: <T>(fn: (client: DemeterClient) => Promise<T>) => Promise<T>;
}

const DeviceContext = createContext<DeviceContextValue | null>(null);

export function DeviceProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<SavedConnection>({ base: "", token: "" });
  const [status, setStatus] = useState<Status | null>(null);
  const [history, setHistory] = useState<HistorySample[]>([]);
  const [doses, setDoses] = useState<DoseEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [phase, setPhase] = useState<"probing" | "ready">("probing");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const client = useMemo(() => new DemeterClient(connection.base, connection.token), [connection.base, connection.token]);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await client.getStatus();
      setStatus(next);
      setConnected(true);
      setUpdatedAt(Date.now());
      setConnectionError(null);
    } catch (error) {
      setConnected(false);
      setConnectionError(error instanceof ApiError ? error.message : "Cannot reach the controller.");
    }
  }, [client]);

  const refreshSlow = useCallback(async () => {
    try {
      const [nextHistory, nextDoses] = await Promise.all([client.getHistory(), client.getDoses()]);
      setHistory(nextHistory.history);
      setDoses(nextDoses.doses);
    } catch {
      /* The status poll reports the outage. */
    }
  }, [client]);

  useEffect(() => {
    let cancel = false;
    async function boot() {
      const saved = loadConnection();
      if (saved.base || saved.token) {
        const ok = await probe(saved.base, saved.token);
        if (cancel) return;
        setConnection(saved);
        if (!ok) setConnectionError(`Cannot reach ${hostLabel(saved.base)}. Check that this phone is on the same Wi-Fi.`);
        setPhase("ready");
        return;
      }
      if (await probe("", "")) {
        if (!cancel) setPhase("ready");
        return;
      }
      if (await probe("http://demeter.local", "")) {
        if (cancel) return;
        const next = { base: "http://demeter.local", token: "" };
        saveConnection(next);
        setConnection(next);
        setPhase("ready");
        return;
      }
      if (cancel) return;
      setConnectionError("No controller answered on this page or at demeter.local.");
      setPhase("ready");
    }
    void boot();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== "ready") return;
    let stop = false;
    let ticks = 0;
    async function tick() {
      if (stop || document.hidden) return;
      await refreshStatus();
      ticks += 1;
      if (ticks === 1 || ticks % 5 === 0) await refreshSlow();
    }
    void tick();
    const id = window.setInterval(() => void tick(), 2000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [phase, refreshStatus, refreshSlow]);

  async function connect(host: string, token: string) {
    const base = normalizeBase(host);
    const next = { base, token: token.trim() };
    await new DemeterClient(base, next.token).getInfo(2500);
    saveConnection(next);
    setConnection(next);
    setConnectionError(null);
    setPhase("ready");
  }

  function forget() {
    clearConnection();
    window.location.reload();
  }

  async function run<T>(fn: (client: DemeterClient) => Promise<T>): Promise<T> {
    const value = await fn(client);
    await refreshStatus();
    await refreshSlow();
    return value;
  }

  const value: DeviceContextValue = {
    connection,
    client,
    status,
    history,
    doses,
    connected,
    phase,
    connectionError,
    updatedAt,
    connect,
    forget,
    run,
  };
  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevice(): DeviceContextValue {
  const value = useContext(DeviceContext);
  if (!value) throw new Error("DeviceProvider is missing");
  return value;
}

async function probe(base: string, token: string): Promise<boolean> {
  try {
    await new DemeterClient(base, token).getInfo(2500);
    return true;
  } catch {
    return false;
  }
}
