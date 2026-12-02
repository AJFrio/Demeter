import type {
  Calibration,
  Config,
  DoseEvent,
  HistorySample,
  Info,
  ProfileRecord,
  Status,
  TargetInput,
  Targets,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

interface HistoryBody {
  ok: true;
  history: HistorySample[];
}

interface DoseBody {
  ok: true;
  doses: DoseEvent[];
}

interface ProfileBody {
  ok: true;
  profiles: ProfileRecord[];
}

interface FaultBody {
  ok: true;
  faults: string[];
}

export class DemeterClient {
  constructor(
    private readonly base: string,
    private readonly token = "",
  ) {}

  getInfo(timeoutMs = 4000): Promise<Info> {
    return this.request("GET", "/api/v1", undefined, timeoutMs);
  }

  getStatus(): Promise<Status> {
    return this.request("GET", "/api/v1/status");
  }

  getHistory(): Promise<HistoryBody> {
    return this.request("GET", "/api/v1/history");
  }

  getDoses(): Promise<DoseBody> {
    return this.request("GET", "/api/v1/doses");
  }

  getCalibration(): Promise<Calibration> {
    return this.request("GET", "/api/v1/calibration");
  }

  getProfiles(): Promise<ProfileBody> {
    return this.request("GET", "/api/v1/profiles");
  }

  getConfig(): Promise<Config> {
    return this.request("GET", "/api/v1/config");
  }

  putTargets(body: TargetInput): Promise<Targets & { ok: true }> {
    return this.request("PUT", "/api/v1/targets", body);
  }

  putProfile(name: string, body: TargetInput): Promise<Targets & { ok: true; name: string }> {
    return this.request("PUT", `/api/v1/profiles/${encodeURIComponent(name)}`, body);
  }

  applyProfile(name: string): Promise<Targets & { ok: true }> {
    return this.request("POST", "/api/v1/profiles/apply", { name });
  }

  resetProfile(name: string): Promise<Status> {
    return this.request("POST", `/api/v1/profiles/${encodeURIComponent(name)}/reset`, {});
  }

  deleteProfile(name: string): Promise<{ ok: true; deleted: string }> {
    return this.request("DELETE", `/api/v1/profiles/${encodeURIComponent(name)}`);
  }

  setMode(mode: "auto" | "service"): Promise<Status> {
    return this.request("POST", "/api/v1/mode", { mode });
  }

  dose(pump: string, ml: number): Promise<Status> {
    return this.request("POST", "/api/v1/actions/dose", { pump, ml });
  }

  prime(pump: string, seconds: number): Promise<Status> {
    return this.request("POST", "/api/v1/actions/prime", { pump, seconds });
  }

  setCirculation(on: boolean): Promise<Status> {
    return this.request("POST", "/api/v1/actions/circulation", { on });
  }

  setLights(on: boolean): Promise<Status> {
    return this.request("POST", "/api/v1/actions/lights", { on });
  }

  estop(): Promise<Status> {
    return this.request("POST", "/api/v1/actions/estop", {});
  }

  ackFaults(): Promise<FaultBody> {
    return this.request("POST", "/api/v1/faults/ack", {});
  }

  calibratePh(ph: number): Promise<Calibration> {
    return this.request("POST", "/api/v1/calibration/ph", { ph });
  }

  clearPh(): Promise<Calibration> {
    return this.request("POST", "/api/v1/calibration/ph/clear", {});
  }

  calibrateTds(ppm: number): Promise<Calibration> {
    return this.request("POST", "/api/v1/calibration/tds", { ppm });
  }

  clearTds(): Promise<Calibration> {
    return this.request("POST", "/api/v1/calibration/tds/clear", {});
  }

  calibratePump(pump: string, mlPerSec: number, invert: boolean): Promise<Calibration> {
    return this.request("POST", "/api/v1/calibration/pump", { pump, mlPerSec, invert });
  }

  putConfig(body: Record<string, unknown>): Promise<Config> {
    return this.request("PUT", "/api/v1/config", body);
  }

  setWifi(ssid: string, password: string): Promise<{ ok: true; ssid: string; applyRequested: boolean }> {
    return this.request("POST", "/api/v1/wifi", { ssid, password });
  }

  private async request<T>(method: string, path: string, body?: unknown, timeoutMs = 4000): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let response: Response;
    try {
      response = await fetch(this.url(path), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: timeoutSignal(timeoutMs),
      });
    } catch {
      throw new ApiError(0, "unreachable", "Cannot reach the controller. Check Wi-Fi and the host.");
    }
    const text = await response.text();
    let data: { ok?: boolean; error?: string; message?: string } = {};
    if (text) {
      try {
        data = JSON.parse(text) as typeof data;
      } catch {
        throw new ApiError(response.status, "invalid_json", "The controller returned something that was not JSON.");
      }
    }
    if (!response.ok || data.ok === false) {
      throw new ApiError(response.status, data.error || "request_failed", data.message || "The controller rejected that request.");
    }
    return data as T;
  }

  private url(path: string): string {
    return `${this.base}${path}`;
  }
}

function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
