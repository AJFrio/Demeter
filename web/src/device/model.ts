import type {
  Calibration,
  Config,
  DoseEvent,
  HistorySample,
  Limits,
  Mode,
  ProfileRecord,
  PumpId,
  Status,
  Targets,
} from "../api/types";
import { formatClock } from "../format";
import { lightOffMinute, lightsShouldBeOn, parseClock, shellyTimespec } from "../light";
import { apiMessage, httpStatus } from "./messages";

const PUMPS: PumpId[] = ["ph_up", "ph_down", "nutrient_a", "nutrient_b"];
const SENSOR_MAX_PPM = 1000;
const CUSTOM_SLOTS = 4;
const DOSE_LOG = 16;
const HISTORY_CAP = 60;

interface InternalTargets {
  profile: string;
  phMin: number;
  phMax: number;
  ecMin: number;
  ecMax: number;
  lightOnMinute: number;
  photoperiodHours: number;
}

interface PumpState {
  mlPerSec: number;
  calibrated: boolean;
  invert: boolean;
  dailyLimitMl: number;
  dosedTodayMl: number;
}

interface PhPoint {
  ph: number;
  volts: number;
  tempC: number;
}

interface ActiveDose {
  pump: PumpId;
  ml: number;
  manual: boolean;
  stopAt: number;
  id: number;
}

interface Simulation {
  enabled: boolean;
  ph: number;
  ecMs: number;
  waterTempC: number;
  flowLpm: number;
  waterLow: boolean;
}

export interface ApiResult {
  status: number;
  body: unknown;
}

interface PersistedState {
  version: 1;
  demo: boolean;
  mode: Mode;
  targets: InternalTargets;
  lettuce: InternalTargets | null;
  basil: InternalTargets | null;
  custom: { name: string; targets: InternalTargets }[];
  phPoints: PhPoint[];
  tdsCalibrated: boolean;
  tdsScale: number;
  pumps: PumpState[];
  limits: Limits;
  wifiSsid: string;
  wifiPassword: string;
  wifiConnected: boolean;
  ipAddress: string;
  wifiRssi: number;
  apiToken: string;
  ppmPerMs: number;
  useFactoryTds: boolean;
  floatActiveLow: boolean;
  flowPulsesPerLiter: number;
  tzOffsetMinutes: number;
  dstOffsetMinutes: number;
  shellyPumpHost: string;
  shellyLightsHost: string;
  doses: DoseEvent[];
  history: HistorySample[];
  noFlow: boolean;
  nextNutrientIsB: boolean;
  serviceCirculation: boolean;
  serviceLights: boolean;
  doseSeq: number;
  phVolts: number;
  tdsVolts: number;
}

function defaultLimits(): Limits {
  return {
    maxDoseMl: 2,
    minDoseMl: 0.3,
    maxManualMl: 20,
    phGainMlPerPh: 4,
    ecGainMlPerMs: 8,
    phDeadband: 0.02,
    ecDeadband: 0.03,
    nutrientBPerA: 1,
    mixLockoutSec: 120,
    sensorStaleSec: 10,
    startupHoldSec: 15,
    noFlowLpm: 0.5,
    noFlowDelaySec: 15,
    primeMaxSec: 30,
  };
}

function lettucePreset(): InternalTargets {
  return {
    profile: "lettuce",
    phMin: 6,
    phMax: 7,
    ecMin: 1.2,
    ecMax: 1.8,
    lightOnMinute: 6 * 60,
    photoperiodHours: 16,
  };
}

function basilPreset(): InternalTargets {
  return {
    profile: "basil",
    phMin: 5.5,
    phMax: 6,
    ecMin: 1,
    ecMax: 1.6,
    lightOnMinute: 6 * 60,
    photoperiodHours: 16,
  };
}

function defaultPump(): PumpState {
  return { mlPerSec: 1, calibrated: false, invert: false, dailyLimitMl: 50, dosedTodayMl: 0 };
}

function isPump(value: string): value is PumpId {
  return value === "ph_up" || value === "ph_down" || value === "nutrient_a" || value === "nutrient_b";
}

function pumpFromName(name: string): PumpId | null {
  if (name === "ph_up" || name === "phup") return "ph_up";
  if (name === "ph_down" || name === "phdown") return "ph_down";
  if (name === "nutrient_a" || name === "a") return "nutrient_a";
  if (name === "nutrient_b" || name === "b") return "nutrient_b";
  return null;
}

export function tdsPpmFromVoltage(volts: number, tempC: number): number {
  const coef = 1 + 0.02 * (tempC - 25);
  if (coef < 0.2) return 0;
  const v = volts / coef;
  const ppm = (133.42 * v * v * v - 255.86 * v * v + 857.39 * v) * 0.5;
  return ppm < 0 ? 0 : ppm;
}

function nameOk(name: string): boolean {
  return /^[a-z0-9_-]{1,23}$/.test(name);
}

function hostOk(host: string): boolean {
  if (host.length > 62) return false;
  for (const ch of host) {
    const code = ch.charCodeAt(0);
    if (code <= 32 || ch === "/" || ch === '"' || ch === "\\") return false;
  }
  return true;
}

function tokenOk(token: string): boolean {
  return /^[A-Za-z0-9._-]{8,48}$/.test(token);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(body: Record<string, unknown>, key: string): number | undefined {
  const value = body[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function str(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  return typeof value === "string" ? value : undefined;
}

function bool(body: Record<string, unknown>, key: string): boolean | undefined {
  const value = body[key];
  return typeof value === "boolean" ? value : undefined;
}

export interface DeviceOptions {
  demo?: boolean;
  now?: () => number;
}

export function createDevice(options: DeviceOptions = {}): Device {
  return new Device(options.demo ?? false, options.now ?? Date.now);
}

export class Device {
  private mode: Mode = "auto";
  private targets: InternalTargets = lettucePreset();
  private lettuce: InternalTargets | null = null;
  private basil: InternalTargets | null = null;
  private custom: { name: string; targets: InternalTargets }[] = [];
  private phPoints: PhPoint[] = [];
  private tdsCalibrated = false;
  private tdsScale = 1;
  private pumps: PumpState[] = PUMPS.map(() => defaultPump());
  private extraLimits = {
    ppmPerMs: 500,
    useFactoryTds: false,
    floatActiveLow: true,
    flowPulsesPerLiter: 450,
    tzOffsetMinutes: 0,
    dstOffsetMinutes: 0,
  };
  private limits: Limits = defaultLimits();
  private wifiSsid = "";
  private wifiPassword = "";
  private wifiConnected = false;
  private ipAddress = "";
  private wifiRssi = 0;
  private apiToken = "";
  private shellyPumpHost = "";
  private shellyLightsHost = "";
  private doses: DoseEvent[] = [];
  private history: HistorySample[] = [];
  private noFlow = false;
  private nextNutrientIsB = false;
  private serviceCirculation = false;
  private serviceLights = false;
  private active: ActiveDose | null = null;
  private mixUntil = 0;
  private doseSeq = 0;
  private phVolts = 0;
  private tdsVolts = 0;
  private simulation: Simulation = {
    enabled: false,
    ph: 6.2,
    ecMs: 1.4,
    waterTempC: 22,
    flowLpm: 4,
    waterLow: false,
  };
  private readonly constructedAt: number;

  constructor(
    private demo: boolean,
    private readonly now: () => number,
  ) {
    this.constructedAt = now();
    if (demo) this.seedDemo();
  }

  handle(method: string, path: string, rawBody: string | undefined, token = "", bypassAuth = false): ApiResult {
    const verb = method.toUpperCase();
    if (!bypassAuth && this.apiToken && token !== this.apiToken) return this.fail("unauthorized");
    let body: Record<string, unknown> = {};
    if (rawBody && rawBody.trim()) {
      try {
        const parsed = JSON.parse(rawBody) as unknown;
        if (!isRecord(parsed)) return this.fail("invalid_json");
        body = parsed;
      } catch {
        return this.fail("invalid_json");
      }
    }
    this.settle();
    const result = this.route(verb, path, body);
    this.settle();
    return result;
  }

  exportState(): PersistedState {
    return {
      version: 1,
      demo: this.demo,
      mode: this.mode,
      targets: { ...this.targets },
      lettuce: this.lettuce ? { ...this.lettuce } : null,
      basil: this.basil ? { ...this.basil } : null,
      custom: this.custom.map((slot) => ({ name: slot.name, targets: { ...slot.targets } })),
      phPoints: this.phPoints.map((point) => ({ ...point })),
      tdsCalibrated: this.tdsCalibrated,
      tdsScale: this.tdsScale,
      pumps: this.pumps.map((pump) => ({ ...pump })),
      limits: { ...this.limits },
      wifiSsid: this.wifiSsid,
      wifiPassword: this.wifiPassword,
      wifiConnected: this.wifiConnected,
      ipAddress: this.ipAddress,
      wifiRssi: this.wifiRssi,
      apiToken: this.apiToken,
      ppmPerMs: this.extraLimits.ppmPerMs,
      useFactoryTds: this.extraLimits.useFactoryTds,
      floatActiveLow: this.extraLimits.floatActiveLow,
      flowPulsesPerLiter: this.extraLimits.flowPulsesPerLiter,
      tzOffsetMinutes: this.extraLimits.tzOffsetMinutes,
      dstOffsetMinutes: this.extraLimits.dstOffsetMinutes,
      shellyPumpHost: this.shellyPumpHost,
      shellyLightsHost: this.shellyLightsHost,
      doses: this.doses.map((dose) => ({ ...dose })),
      history: this.history.map((sample) => ({ ...sample })),
      noFlow: this.noFlow,
      nextNutrientIsB: this.nextNutrientIsB,
      serviceCirculation: this.serviceCirculation,
      serviceLights: this.serviceLights,
      doseSeq: this.doseSeq,
      phVolts: this.phVolts,
      tdsVolts: this.tdsVolts,
    };
  }

  importState(value: unknown): boolean {
    if (!isRecord(value) || value.version !== 1) return false;
    const targets = value.targets;
    if (!isRecord(targets)) return false;
    const next = this.readInternal(targets);
    if ("error" in next) return false;
    if (this.targetsOk(next)) return false;
    this.demo = value.demo === true;
    this.mode = value.mode === "service" ? "service" : "auto";
    this.targets = next;
    this.lettuce = isRecord(value.lettuce) ? this.readStored(value.lettuce) : null;
    this.basil = isRecord(value.basil) ? this.readStored(value.basil) : null;
    this.custom = [];
    if (Array.isArray(value.custom)) {
      for (const slot of value.custom) {
        if (!isRecord(slot) || typeof slot.name !== "string" || !isRecord(slot.targets)) continue;
        const stored = this.readStored(slot.targets);
        if (stored && nameOk(slot.name)) this.custom.push({ name: slot.name, targets: stored });
      }
    }
    this.phPoints = [];
    if (Array.isArray(value.phPoints)) {
      for (const point of value.phPoints) {
        if (!isRecord(point)) continue;
        const ph = num(point, "ph");
        const volts = num(point, "volts");
        const tempC = num(point, "tempC");
        if (ph == null || volts == null || tempC == null) continue;
        this.phPoints.push({ ph, volts, tempC });
      }
    }
    this.tdsCalibrated = value.tdsCalibrated === true;
    this.tdsScale = typeof value.tdsScale === "number" ? value.tdsScale : 1;
    if (Array.isArray(value.pumps)) {
      this.pumps = PUMPS.map((_, index) => {
        const pump = value.pumps;
        const item = Array.isArray(pump) ? pump[index] : undefined;
        if (!isRecord(item)) return defaultPump();
        return {
          mlPerSec: num(item, "mlPerSec") ?? 1,
          calibrated: item.calibrated === true,
          invert: item.invert === true,
          dailyLimitMl: num(item, "dailyLimitMl") ?? 50,
          dosedTodayMl: num(item, "dosedTodayMl") ?? 0,
        };
      });
    }
    if (isRecord(value.limits)) {
      this.limits = { ...defaultLimits(), ...this.pickLimits(value.limits) };
    }
    this.wifiSsid = typeof value.wifiSsid === "string" ? value.wifiSsid : "";
    this.wifiPassword = typeof value.wifiPassword === "string" ? value.wifiPassword : "";
    this.wifiConnected = value.wifiConnected === true;
    this.ipAddress = typeof value.ipAddress === "string" ? value.ipAddress : "";
    this.wifiRssi = typeof value.wifiRssi === "number" ? value.wifiRssi : 0;
    this.apiToken = typeof value.apiToken === "string" ? value.apiToken : "";
    if (typeof value.ppmPerMs === "number") this.extraLimits.ppmPerMs = value.ppmPerMs;
    if (typeof value.useFactoryTds === "boolean") this.extraLimits.useFactoryTds = value.useFactoryTds;
    if (typeof value.floatActiveLow === "boolean") this.extraLimits.floatActiveLow = value.floatActiveLow;
    if (typeof value.flowPulsesPerLiter === "number") this.extraLimits.flowPulsesPerLiter = value.flowPulsesPerLiter;
    if (typeof value.tzOffsetMinutes === "number") this.extraLimits.tzOffsetMinutes = value.tzOffsetMinutes;
    if (typeof value.dstOffsetMinutes === "number") this.extraLimits.dstOffsetMinutes = value.dstOffsetMinutes;
    this.shellyPumpHost = typeof value.shellyPumpHost === "string" ? value.shellyPumpHost : "";
    this.shellyLightsHost = typeof value.shellyLightsHost === "string" ? value.shellyLightsHost : "";
    this.doses = Array.isArray(value.doses) ? value.doses.filter(isDose) : [];
    this.history = Array.isArray(value.history) ? value.history.filter(isHistory).slice(-HISTORY_CAP) : [];
    this.noFlow = value.noFlow === true;
    this.nextNutrientIsB = value.nextNutrientIsB === true;
    this.serviceCirculation = value.serviceCirculation === true;
    this.serviceLights = value.serviceLights === true;
    this.doseSeq = typeof value.doseSeq === "number" ? value.doseSeq : 0;
    this.phVolts = typeof value.phVolts === "number" ? value.phVolts : 0;
    this.tdsVolts = typeof value.tdsVolts === "number" ? value.tdsVolts : 0;
    if (this.demo && this.phVolts < 0.05) this.phVolts = 1.65;
    if (this.demo && this.tdsVolts < 0.05) this.tdsVolts = 1.1;
    this.active = null;
    this.simulation.enabled = false;
    return true;
  }

  private seedDemo(): void {
    this.wifiSsid = "grow";
    this.wifiPassword = "stored-secret";
    this.wifiConnected = true;
    this.ipAddress = "192.168.1.50";
    this.wifiRssi = -48;
    this.shellyPumpHost = "192.168.1.40";
    this.shellyLightsHost = "192.168.1.41";
    this.phVolts = 1.65;
    this.tdsVolts = 1.1;
    this.phPoints = [
      { ph: 7, volts: 1.5, tempC: 22 },
      { ph: 4, volts: 2.0, tempC: 22 },
    ];
    this.tdsCalibrated = true;
    this.tdsScale = 1;
    this.pumps = PUMPS.map(() => ({ ...defaultPump(), calibrated: true, mlPerSec: 1.25 }));
    const now = this.now();
    for (let i = 40; i >= 1; i -= 1) {
      const wave = Math.sin(i / 6);
      this.history.push({
        uptimeMs: Math.max(0, this.uptimeMs() - i * 60_000),
        unix: Math.floor(now / 1000) - i * 60,
        ph: 6.25 + wave * 0.08,
        ecMs: 1.45 + Math.sin(i / 8) * 0.06,
        waterTempC: 21.6 + Math.sin(i / 10) * 0.3,
        flowLpm: 4.15,
        phValid: true,
        ecValid: true,
      });
    }
    this.doses = [
      { pump: "ph_down", ml: 0.8, unix: Math.floor(now / 1000) - 5400, manual: false },
      { pump: "nutrient_a", ml: 1.2, unix: Math.floor(now / 1000) - 3600, manual: false },
      { pump: "nutrient_b", ml: 1.2, unix: Math.floor(now / 1000) - 1800, manual: false },
    ];
  }

  private route(method: string, path: string, body: Record<string, unknown>): ApiResult {
    if (path === "/api/v1" && method === "GET") {
      return this.ok({
        device: "demeter",
        version: "1.0.0",
        api: "/api/v1",
        mdns: "demeter.local",
        docs: "See firmware/docs/API.md",
      });
    }
    if (path === "/api/v1/help" && method === "GET") {
      return this.ok({
        help: "Commands: help, status, readings, targets, faults, doses, history, config, profiles, schedules, mode, estop, ack, apply, dose, prime, cal, wifi, sim.",
      });
    }
    if (path === "/api/v1/status" && method === "GET") return this.ok(this.statusBody());
    if (path === "/api/v1/readings" && method === "GET") {
      const status = this.statusBody();
      return this.ok({ readings: status.readings, nutrientSensor: status.nutrientSensor });
    }
    if (path === "/api/v1/targets" && method === "GET") return this.ok(this.publicTargets(this.targets));
    if (path === "/api/v1/targets" && (method === "PUT" || method === "POST")) {
      const next = this.readTargets(this.targets, body, true);
      if ("error" in next) return this.fail(next.error);
      const error = this.targetsOk(next);
      if (error) return this.fail(error);
      this.targets = next;
      return this.ok(this.publicTargets(this.targets));
    }
    if (path === "/api/v1/profiles" && method === "GET") {
      const profiles: ProfileRecord[] = [];
      this.addProfile(profiles, "lettuce");
      this.addProfile(profiles, "basil");
      for (const slot of this.custom) this.addProfile(profiles, slot.name);
      return this.ok({ profiles });
    }
    if (path === "/api/v1/profiles/apply" && method === "POST") {
      const name = str(body, "name") ?? "";
      const found = this.findProfile(name);
      if (!found) return this.fail("unknown_profile");
      const next = { ...found.targets, profile: name };
      const error = this.targetsOk(next);
      if (error) return this.fail(error);
      this.targets = next;
      return this.ok(this.publicTargets(this.targets));
    }
    if (path.startsWith("/api/v1/profiles/")) {
      return this.routeProfile(method, path.slice("/api/v1/profiles/".length), body);
    }
    if (path === "/api/v1/calibration" && method === "GET") return this.ok(this.calibrationBody());
    if (path === "/api/v1/calibration/ph" && method === "POST") return this.calPh(body);
    if (path === "/api/v1/calibration/ph/clear" && method === "POST") {
      this.phPoints = [];
      return this.ok(this.calibrationBody());
    }
    if (path === "/api/v1/calibration/tds" && method === "POST") return this.calTds(body);
    if (path === "/api/v1/calibration/tds/clear" && method === "POST") {
      this.tdsCalibrated = false;
      this.tdsScale = 1;
      return this.ok(this.calibrationBody());
    }
    if (path === "/api/v1/calibration/pump" && method === "POST") return this.calPump(body);
    if (path === "/api/v1/faults" && method === "GET") {
      return this.ok({ faults: this.faultCodes(), block: this.blockReason() });
    }
    if (path === "/api/v1/faults/ack" && method === "POST") {
      this.noFlow = false;
      return this.ok({ faults: this.faultCodes() });
    }
    if (path === "/api/v1/mode" && method === "POST") {
      const mode = str(body, "mode");
      if (mode !== "auto" && mode !== "service") return this.fail("invalid_mode");
      if (mode === "service" && this.mode !== "service") {
        const plugs = this.plugState();
        this.serviceCirculation = plugs.circulation;
        this.serviceLights = plugs.lights;
      }
      this.mode = mode;
      return this.ok(this.statusBody());
    }
    if (path === "/api/v1/actions/dose" && method === "POST") return this.dose(body, false);
    if (path === "/api/v1/actions/prime" && method === "POST") return this.prime(body);
    if (path === "/api/v1/actions/circulation" && method === "POST") {
      const on = bool(body, "on");
      if (on == null) return this.fail("invalid_json");
      if (this.mode !== "service") return this.fail("service_mode_required");
      if (on && this.waterLow()) return this.fail("low_water");
      this.serviceCirculation = on;
      return this.ok(this.statusBody());
    }
    if (path === "/api/v1/actions/lights" && method === "POST") {
      const on = bool(body, "on");
      if (on == null) return this.fail("invalid_json");
      if (this.mode !== "service") return this.fail("service_mode_required");
      this.serviceLights = on;
      return this.ok(this.statusBody());
    }
    if (path === "/api/v1/actions/estop" && method === "POST") {
      this.mode = "service";
      this.active = null;
      this.mixUntil = this.now();
      this.serviceCirculation = false;
      return this.ok(this.statusBody());
    }
    if (path === "/api/v1/doses" && method === "GET") return this.ok({ doses: this.doses });
    if (path === "/api/v1/history" && method === "GET") return this.ok({ history: this.history });
    if (path === "/api/v1/schedules" && method === "GET") return this.ok(this.schedules());
    if (path === "/api/v1/config" && method === "GET") return this.ok(this.configBody());
    if (path === "/api/v1/config" && (method === "PUT" || method === "POST")) return this.applyConfig(body);
    if (path === "/api/v1/wifi" && method === "POST") return this.applyWifi(body);
    if (path === "/api/v1/simulation" && method === "POST") return this.applySimulation(body);

    if (this.known(path)) return this.fail("method_not_allowed");
    return this.fail("not_found");
  }

  private routeProfile(method: string, rest: string, body: Record<string, unknown>): ApiResult {
    let reset = false;
    let name = rest;
    const slash = rest.indexOf("/");
    if (slash >= 0) {
      if (rest.slice(slash) !== "/reset") return this.fail("not_found");
      reset = true;
      name = rest.slice(0, slash);
    }
    if (!name) return this.fail("not_found");
    if (reset && method === "POST") {
      if (name === "lettuce") this.lettuce = null;
      else if (name === "basil") this.basil = null;
      else return this.fail("not_builtin");
      return this.ok(this.statusBody());
    }
    if (!reset && method === "PUT") {
      if (!nameOk(name)) return this.fail("invalid_profile_name");
      const existing = this.findProfile(name);
      const base = existing ? existing.targets : { ...this.targets, profile: name };
      const next = this.readTargets(base, body, false);
      if ("error" in next) return this.fail(next.error);
      next.profile = name;
      const error = this.targetsOk(next);
      if (error) return this.fail(error);
      const stored = this.storeProfile(name, next);
      if (stored) return stored;
      return this.ok({ ...this.publicTargets(next), name });
    }
    if (!reset && method === "DELETE") {
      if (name === "lettuce" || name === "basil") return this.fail("builtin_profile");
      const index = this.custom.findIndex((slot) => slot.name === name);
      if (index < 0) return this.fail("unknown_profile");
      this.custom.splice(index, 1);
      return this.ok({ deleted: name });
    }
    return this.fail("method_not_allowed");
  }

  private storeProfile(name: string, targets: InternalTargets): ApiResult | null {
    if (name === "lettuce") {
      this.lettuce = targets;
      return null;
    }
    if (name === "basil") {
      this.basil = targets;
      return null;
    }
    const existing = this.custom.find((slot) => slot.name === name);
    if (existing) {
      existing.targets = targets;
      return null;
    }
    if (this.custom.length >= CUSTOM_SLOTS) return this.fail("profile_storage_full");
    this.custom.push({ name, targets });
    return null;
  }

  private calPh(body: Record<string, unknown>): ApiResult {
    const ph = num(body, "ph");
    if (ph == null) return this.fail("invalid_calibration");
    const live = this.sample();
    const volts = num(body, "volts") ?? live.phVolts;
    const tempC = num(body, "tempC") ?? live.temp;
    if (ph < 0 || ph > 14 || volts < 0.05 || volts > 3.1) return this.fail("invalid_calibration");
    const near = this.phPoints.findIndex((point) => Math.abs(point.ph - ph) < 0.25);
    const point = { ph, volts, tempC };
    if (near >= 0) this.phPoints[near] = point;
    else if (this.phPoints.length < 3) this.phPoints.push(point);
    else {
      let slot = 0;
      let farthest = -1;
      this.phPoints.forEach((item, index) => {
        const distance = Math.abs(item.ph - ph);
        if (distance > farthest) {
          farthest = distance;
          slot = index;
        }
      });
      this.phPoints[slot] = point;
    }
    this.phVolts = volts;
    return this.ok(this.calibrationBody());
  }

  private calTds(body: Record<string, unknown>): ApiResult {
    const ppm = num(body, "ppm");
    if (ppm == null) return this.fail("invalid_calibration");
    const live = this.sample();
    const volts = num(body, "volts") ?? live.tdsVolts;
    const tempC = num(body, "tempC") ?? live.temp;
    if (ppm < 20 || ppm > SENSOR_MAX_PPM) return this.fail("invalid_calibration");
    const factory = tdsPpmFromVoltage(volts, tempC);
    if (factory < 10) return this.fail("invalid_calibration");
    const scale = ppm / factory;
    if (scale < 0.25 || scale > 4) return this.fail("invalid_calibration");
    this.tdsScale = scale;
    this.tdsCalibrated = true;
    this.tdsVolts = volts;
    return this.ok(this.calibrationBody());
  }

  private calPump(body: Record<string, unknown>): ApiResult {
    const pump = pumpFromName(str(body, "pump") ?? "");
    const mlPerSec = num(body, "mlPerSec");
    if (!pump || mlPerSec == null) return this.fail(str(body, "pump") == null ? "invalid_pump" : "invalid_calibration");
    if (mlPerSec < 0.05 || mlPerSec > 20) return this.fail("invalid_calibration");
    const index = PUMPS.indexOf(pump);
    const invert = bool(body, "invert") ?? this.pumps[index].invert;
    this.pumps[index] = { ...this.pumps[index], mlPerSec, invert, calibrated: true };
    return this.ok(this.calibrationBody());
  }

  private dose(body: Record<string, unknown>, prime: boolean): ApiResult {
    const pump = pumpFromName(str(body, "pump") ?? "");
    if (!pump) return this.fail("invalid_pump");
    const ml = num(body, "ml") ?? 0;
    const index = PUMPS.indexOf(pump);
    const state = this.pumps[index];
    if (this.mode !== "service") return this.fail("service_mode_required");
    if (this.waterLow()) return this.fail("low_water");
    if (this.active) return this.fail("pump_busy");
    if (state.mlPerSec < 0.05) return this.fail("pump_not_configured");
    const maxMl = prime ? this.limits.primeMaxSec * 20 : this.limits.maxManualMl;
    if (!(ml > 0) || ml > maxMl) return this.fail("invalid_amount");
    if (ml > state.dailyLimitMl - state.dosedTodayMl + 0.001) return this.fail("daily_limit");
    this.startDose(pump, ml, true);
    return this.ok(this.statusBody());
  }

  private prime(body: Record<string, unknown>): ApiResult {
    const seconds = num(body, "seconds") ?? 0;
    if (seconds <= 0 || seconds > this.limits.primeMaxSec) return this.fail("invalid_amount");
    const pump = pumpFromName(str(body, "pump") ?? "");
    if (!pump) return this.fail("invalid_pump");
    const ml = this.pumps[PUMPS.indexOf(pump)].mlPerSec * seconds;
    return this.dose({ ...body, ml }, true);
  }

  private startDose(pump: PumpId, ml: number, manual: boolean): void {
    const state = this.pumps[PUMPS.indexOf(pump)];
    const duration = Math.max(200, (ml / state.mlPerSec) * 1000);
    const actual = state.mlPerSec * (duration / 1000);
    state.dosedTodayMl += actual;
    this.doseSeq += 1;
    this.active = { pump, ml: actual, manual, stopAt: this.now() + duration, id: this.doseSeq };
    if (pump === "nutrient_a") this.nextNutrientIsB = true;
    if (pump === "nutrient_b") this.nextNutrientIsB = false;
    this.doses.push({ pump, ml: actual, unix: Math.floor(this.now() / 1000), manual });
    if (this.doses.length > DOSE_LOG) this.doses.shift();
  }

  private applyConfig(body: Record<string, unknown>): ApiResult {
    if ("shellyPumpHost" in body) {
      const host = str(body, "shellyPumpHost") ?? "";
      if (!hostOk(host)) return this.fail("invalid_host");
      this.shellyPumpHost = host;
    }
    if ("shellyLightsHost" in body) {
      const host = str(body, "shellyLightsHost") ?? "";
      if (!hostOk(host)) return this.fail("invalid_host");
      this.shellyLightsHost = host;
    }
    const tz = num(body, "tzOffsetMinutes");
    if (tz != null) {
      if (tz < -12 * 60 || tz > 14 * 60) return this.fail("invalid_amount");
      this.extraLimits.tzOffsetMinutes = tz;
    }
    const dst = num(body, "dstOffsetMinutes");
    if (dst != null) {
      if (dst < 0 || dst > 120) return this.fail("invalid_amount");
      this.extraLimits.dstOffsetMinutes = dst;
    }
    const activeLow = bool(body, "floatActiveLow");
    if (activeLow != null) this.extraLimits.floatActiveLow = activeLow;
    const factory = bool(body, "useFactoryTds");
    if (factory != null) this.extraLimits.useFactoryTds = factory;
    const pulses = num(body, "flowPulsesPerLiter");
    if (pulses != null) {
      if (pulses < 1 || pulses > 5000) return this.fail("invalid_amount");
      this.extraLimits.flowPulsesPerLiter = pulses;
    }
    const ppm = num(body, "ppmPerMs");
    if (ppm != null) {
      if (ppm < 300 || ppm > 800) return this.fail("invalid_amount");
      if (this.targets.ecMax > SENSOR_MAX_PPM / ppm + 0.001) return this.fail("ec_above_sensor_range");
      this.extraLimits.ppmPerMs = ppm;
    }
    const doseKeys = ["maxDoseMl", "minDoseMl", "phGainMlPerPh", "ecGainMlPerMs", "dailyLimitMl"] as const;
    if (doseKeys.some((key) => num(body, key) != null)) {
      const maxDose = num(body, "maxDoseMl") ?? this.limits.maxDoseMl;
      const minDose = num(body, "minDoseMl") ?? this.limits.minDoseMl;
      const phGain = num(body, "phGainMlPerPh") ?? this.limits.phGainMlPerPh;
      const ecGain = num(body, "ecGainMlPerMs") ?? this.limits.ecGainMlPerMs;
      const daily = num(body, "dailyLimitMl") ?? this.pumps[0].dailyLimitMl;
      if (
        maxDose < 0.2 ||
        maxDose > 20 ||
        minDose < 0.05 ||
        minDose > maxDose ||
        phGain <= 0 ||
        phGain > 50 ||
        ecGain <= 0 ||
        ecGain > 100 ||
        daily < 1 ||
        daily > 500
      ) {
        return this.fail("invalid_amount");
      }
      this.limits.maxDoseMl = maxDose;
      this.limits.minDoseMl = minDose;
      this.limits.phGainMlPerPh = phGain;
      this.limits.ecGainMlPerMs = ecGain;
      this.pumps = this.pumps.map((pump) => ({ ...pump, dailyLimitMl: daily }));
    }
    const mix = num(body, "mixLockoutSec");
    if (mix != null) {
      if (mix < 5 || mix > 3600) return this.fail("invalid_amount");
      this.limits.mixLockoutSec = mix;
    }
    const noFlow = num(body, "noFlowLpm");
    if (noFlow != null) {
      if (noFlow < 0 || noFlow > 30) return this.fail("invalid_amount");
      this.limits.noFlowLpm = noFlow;
    }
    const delay = num(body, "noFlowDelaySec");
    if (delay != null) {
      if (delay < 3 || delay > 300) return this.fail("invalid_amount");
      this.limits.noFlowDelaySec = delay;
    }
    if (bool(body, "clearApiToken") === true) this.apiToken = "";
    else if ("apiToken" in body) {
      const token = str(body, "apiToken") ?? "";
      if (!token) this.apiToken = "";
      else if (!tokenOk(token)) return this.fail("invalid_amount");
      else this.apiToken = token;
    }
    return this.ok(this.configBody());
  }

  private applyWifi(body: Record<string, unknown>): ApiResult {
    const ssid = str(body, "ssid") ?? "";
    const password = str(body, "password") ?? "";
    if (!ssid || ssid.length > 32 || password.length > 64) return this.fail("invalid_amount");
    this.wifiSsid = ssid;
    this.wifiPassword = password;
    this.wifiConnected = true;
    if (!this.ipAddress) this.ipAddress = "192.168.1.50";
    return this.ok({ ssid, applyRequested: true });
  }

  private applySimulation(body: Record<string, unknown>): ApiResult {
    const enabled = bool(body, "enabled");
    if (enabled != null) this.simulation.enabled = enabled;
    const ph = num(body, "ph");
    if (ph != null) this.simulation.ph = ph;
    const ec = num(body, "ecMs");
    if (ec != null) this.simulation.ecMs = ec;
    const temp = num(body, "waterTempC");
    if (temp != null) this.simulation.waterTempC = temp;
    const flow = num(body, "flowLpm");
    if (flow != null) this.simulation.flowLpm = flow;
    if ("level" in body) {
      const level = str(body, "level");
      if (level === "low") this.simulation.waterLow = true;
      else if (level === "ok") this.simulation.waterLow = false;
      else return this.fail("invalid_amount");
    }
    if (this.phVolts < 0.05) this.phVolts = 1.65;
    if (this.tdsVolts < 0.05) this.tdsVolts = 1.1;
    return this.ok({
      enabled: this.simulation.enabled,
      ph: this.simulation.ph,
      ecMs: this.simulation.ecMs,
      waterTempC: this.simulation.waterTempC,
      flowLpm: this.simulation.flowLpm,
      level: this.simulation.waterLow ? "low" : "ok",
      persisted: false,
    });
  }

  private statusBody(): Status {
    const sample = this.sample();
    this.noteFlow(sample);
    const clock = this.clock();
    const plugs = this.plugState();
    const sensorMax = this.sensorMaxEc();
    const targets = this.publicTargets(this.targets);
    const ppm = sample.ec * this.extraLimits.ppmPerMs;
    return {
      ok: true,
      device: "demeter",
      version: "1.0.0",
      mode: this.mode,
      uptimeMs: this.uptimeMs(),
      simulation: this.simulation.enabled,
      time: clock,
      wifi: {
        ssid: this.wifiSsid,
        connected: this.wifiConnected,
        ip: this.ipAddress,
        rssi: this.wifiRssi,
        mdns: "demeter.local",
      },
      readings: {
        ph: {
          value: round(sample.ph),
          valid: sample.phValid,
          reason: sample.phValid ? "ok" : "no_sample",
          volts: round(sample.phVolts),
          ageMs: sample.phValid ? 40 : 0,
        },
        ec: {
          mS: round(sample.ec),
          uS: round(sample.ec * 1000),
          ppm: round(ppm),
          valid: sample.ecValid,
          saturated: sample.ecValid && (ppm >= SENSOR_MAX_PPM || sample.ec >= sensorMax - 0.001),
          reason: sample.ecValid ? "ok" : "no_sample",
          volts: round(sample.tdsVolts),
          ageMs: sample.ecValid ? 40 : 0,
        },
        waterTempC: { value: round(sample.temp), valid: sample.tempValid, ageMs: sample.tempValid ? 800 : 0 },
        flowLpm: { value: round(sample.flow), valid: sample.flowValid },
        level: sample.waterLow ? "low" : "ok",
      },
      nutrientSensor: {
        model: "SEN0244",
        kind: "tds",
        maxPpm: SENSOR_MAX_PPM,
        ppmPerMs: this.extraLimits.ppmPerMs,
        maxEc: round(sensorMax),
        ecFromTds: "mS/cm = ppm / ppmPerMs",
      },
      targets,
      circulation: {
        desired: plugs.circulation,
        confirmed: plugs.circulation && this.shellyPumpHost.length > 0,
        reachable: this.shellyPumpHost.length > 0,
        configured: this.shellyPumpHost.length > 0,
        host: this.shellyPumpHost,
      },
      lights: {
        desired: plugs.lights,
        commanded: plugs.commandLights,
        confirmed: plugs.commandLights && plugs.lights && this.shellyLightsHost.length > 0,
        reachable: this.shellyLightsHost.length > 0,
        configured: this.shellyLightsHost.length > 0,
        host: this.shellyLightsHost,
        onMinute: this.targets.lightOnMinute,
        offMinute: lightOffMinute(this.targets.lightOnMinute, this.targets.photoperiodHours),
        photoperiodHours: this.targets.photoperiodHours,
      },
      dosing: this.active
        ? {
            running: true,
            pump: this.active.pump,
            ml: round(this.active.ml),
            manual: this.active.manual,
            stopAtMs: this.active.stopAt,
            id: this.active.id,
            mixRemainingMs: this.mixLeft(),
            block: this.blockReason(),
            nextNutrient: this.nextNutrientIsB ? "nutrient_b" : "nutrient_a",
          }
        : {
            running: false,
            pump: null,
            mixRemainingMs: this.mixLeft(),
            block: this.blockReason(),
            nextNutrient: this.nextNutrientIsB ? "nutrient_b" : "nutrient_a",
          },
      faults: this.faultCodes(),
    };
  }

  private calibrationBody(): Calibration {
    return {
      ok: true,
      ph: {
        calibrated: this.phPoints.length >= 2,
        points: this.phPoints.map((point) => ({ ...point })),
      },
      tds: {
        calibrated: this.tdsCalibrated,
        scale: this.tdsScale,
        useFactory: this.extraLimits.useFactoryTds,
      },
      pumps: PUMPS.map((pump, index) => ({
        pump,
        mlPerSec: this.pumps[index].mlPerSec,
        calibrated: this.pumps[index].calibrated,
        invert: this.pumps[index].invert,
        dailyLimitMl: this.pumps[index].dailyLimitMl,
        dosedTodayMl: round(this.pumps[index].dosedTodayMl),
      })),
    };
  }

  private configBody(): Config {
    return {
      ok: true,
      wifi: {
        ssid: this.wifiSsid,
        passwordSet: this.wifiPassword.length > 0,
        connected: this.wifiConnected,
        ip: this.ipAddress,
        rssi: this.wifiRssi,
        mdns: "demeter.local",
      },
      shelly: { pumpHost: this.shellyPumpHost, lightsHost: this.shellyLightsHost },
      tokenSet: this.apiToken.length > 0,
      tzOffsetMinutes: this.extraLimits.tzOffsetMinutes,
      dstOffsetMinutes: this.extraLimits.dstOffsetMinutes,
      floatActiveLow: this.extraLimits.floatActiveLow,
      flowPulsesPerLiter: this.extraLimits.flowPulsesPerLiter,
      ppmPerMs: this.extraLimits.ppmPerMs,
      useFactoryTds: this.extraLimits.useFactoryTds,
      sensorMaxEc: round(this.sensorMaxEc()),
      mode: this.mode,
      limits: { ...this.limits },
    };
  }

  private schedules(): Record<string, unknown> {
    const on = this.targets.lightOnMinute;
    const hours = this.targets.photoperiodHours;
    const duration = Math.round(hours * 60);
    let lights: { timespec: string; on: boolean; method: string }[];
    if (duration >= 1440) {
      lights = [{ timespec: shellyTimespec(on), on: true, method: "Switch.Set" }];
    } else if (duration <= 0) {
      lights = [{ timespec: shellyTimespec(0), on: false, method: "Switch.Set" }];
    } else {
      lights = [
        { timespec: shellyTimespec(on), on: true, method: "Switch.Set" },
        { timespec: shellyTimespec(lightOffMinute(on, hours)), on: false, method: "Switch.Set" },
      ];
    }
    return {
      lights,
      circulation: [{ timespec: "0 0 * * *", on: true, method: "Switch.Set" }],
      note: "Fallback schedules live on the Shelly plugs and keep running if the controller goes offline. Low-water shutdown of the circulation pump requires the controller to stay online.",
    };
  }

  private publicTargets(targets: InternalTargets): Targets {
    const ppm = this.extraLimits.ppmPerMs;
    return {
      profile: targets.profile,
      phMin: targets.phMin,
      phMax: targets.phMax,
      ecMin: targets.ecMin,
      ecMax: targets.ecMax,
      tdsMinPpm: targets.ecMin * ppm,
      tdsMaxPpm: targets.ecMax * ppm,
      lightOn: formatClock(targets.lightOnMinute),
      lightOnMinute: targets.lightOnMinute,
      photoperiodHours: targets.photoperiodHours,
      lightOffMinute: lightOffMinute(targets.lightOnMinute, targets.photoperiodHours),
    };
  }

  private readTargets(
    current: InternalTargets,
    body: Record<string, unknown>,
    markCustom: boolean,
  ): InternalTargets | { error: string } {
    const next = { ...current };
    const numeric = ["phMin", "phMax", "ecMin", "ecMax", "tdsMinPpm", "tdsMaxPpm", "lightOn", "lightOnMinute", "photoperiodHours"].some(
      (key) => body[key] != null,
    );
    const phMin = num(body, "phMin");
    const phMax = num(body, "phMax");
    const ecMin = num(body, "ecMin");
    const ecMax = num(body, "ecMax");
    if (phMin != null) next.phMin = phMin;
    if (phMax != null) next.phMax = phMax;
    if (ecMin != null) next.ecMin = ecMin;
    if (ecMax != null) next.ecMax = ecMax;
    if (ecMin == null && ecMax == null && num(body, "tdsMinPpm") != null && num(body, "tdsMaxPpm") != null) {
      next.ecMin = (num(body, "tdsMinPpm") as number) / this.extraLimits.ppmPerMs;
      next.ecMax = (num(body, "tdsMaxPpm") as number) / this.extraLimits.ppmPerMs;
    }
    const minute = num(body, "lightOnMinute");
    if (minute != null) next.lightOnMinute = minute;
    if (typeof body.lightOn === "string") {
      const parsed = parseClock(body.lightOn);
      if (parsed == null) return { error: "invalid_light_on" };
      next.lightOnMinute = parsed;
    }
    const hours = num(body, "photoperiodHours");
    if (hours != null) next.photoperiodHours = hours;
    if (typeof body.profile === "string") next.profile = body.profile.slice(0, 23) || "custom";
    else if (markCustom && numeric) next.profile = "custom";
    return next;
  }

  private readInternal(body: Record<string, unknown>): InternalTargets | { error: string } {
    return this.readTargets(lettucePreset(), body, false);
  }

  private readStored(body: Record<string, unknown>): InternalTargets | null {
    const next = this.readTargets(lettucePreset(), body, false);
    if ("error" in next || this.targetsOk(next)) return null;
    return next;
  }

  private targetsOk(targets: InternalTargets): string | null {
    if (!(targets.phMin < targets.phMax) || targets.phMin < 0 || targets.phMax > 14) return "invalid_ph_range";
    if (!(targets.ecMin < targets.ecMax) || targets.ecMin < 0) return "invalid_ec_range";
    if (targets.ecMax > this.sensorMaxEc() + 0.001) return "ec_above_sensor_range";
    if (targets.lightOnMinute < 0 || targets.lightOnMinute >= 1440) return "invalid_light_on";
    if (targets.photoperiodHours < 0 || targets.photoperiodHours > 24) return "invalid_photoperiod";
    return null;
  }

  private findProfile(name: string): { targets: InternalTargets; builtin: boolean; overridden: boolean } | null {
    if (name === "lettuce") {
      return { targets: this.lettuce ? { ...this.lettuce } : lettucePreset(), builtin: true, overridden: this.lettuce != null };
    }
    if (name === "basil") {
      return { targets: this.basil ? { ...this.basil } : basilPreset(), builtin: true, overridden: this.basil != null };
    }
    const slot = this.custom.find((item) => item.name === name);
    if (!slot) return null;
    return { targets: { ...slot.targets }, builtin: false, overridden: false };
  }

  private addProfile(out: ProfileRecord[], name: string): void {
    const found = this.findProfile(name);
    if (!found) return;
    out.push({
      ...this.publicTargets(found.targets),
      name,
      builtin: found.builtin,
      overridden: found.overridden,
    });
  }

  private sample(): Sample {
    if (this.simulation.enabled) {
      return {
        ph: this.simulation.ph,
        ec: this.simulation.ecMs,
        temp: this.simulation.waterTempC,
        flow: this.simulation.flowLpm,
        waterLow: this.simulation.waterLow,
        phValid: true,
        ecValid: true,
        tempValid: true,
        flowValid: true,
        phVolts: this.phVolts || 1.65,
        tdsVolts: this.tdsVolts || 1.1,
      };
    }
    if (this.demo) {
      const t = this.now() / 1000;
      const plugs = this.plugIntent();
      return {
        ph: 6.25 + Math.sin(t / 15) * 0.08,
        ec: 1.45 + Math.sin(t / 20) * 0.06,
        temp: 21.6 + Math.sin(t / 30) * 0.3,
        flow: plugs.circulation ? 4.1 + Math.sin(t / 10) * 0.15 : 0,
        waterLow: false,
        phValid: true,
        ecValid: true,
        tempValid: true,
        flowValid: true,
        phVolts: this.phVolts < 0.05 ? 1.65 : this.phVolts,
        tdsVolts: this.tdsVolts < 0.05 ? 1.1 : this.tdsVolts,
      };
    }
    return {
      ph: 0,
      ec: 0,
      temp: 0,
      flow: 0,
      waterLow: false,
      phValid: false,
      ecValid: false,
      tempValid: false,
      flowValid: false,
      phVolts: this.phVolts,
      tdsVolts: this.tdsVolts,
    };
  }

  private noteFlow(sample: Sample): void {
    const plugs = this.plugIntent();
    const confirmed = plugs.circulation && this.shellyPumpHost.length > 0;
    if (confirmed && sample.flowValid && sample.flow < this.limits.noFlowLpm) this.noFlow = true;
    else if (sample.flowValid && sample.flow >= this.limits.noFlowLpm) this.noFlow = false;
  }

  private plugIntent(): { circulation: boolean; lights: boolean; commandLights: boolean } {
    const waterLow = this.waterLow();
    let circulation = false;
    if (waterLow) circulation = false;
    else if (this.mode === "service") circulation = this.serviceCirculation;
    else if (this.noFlow) circulation = false;
    else circulation = true;
    const clock = this.clock();
    if (this.mode === "service") {
      return { circulation, lights: this.serviceLights, commandLights: true };
    }
    if (!clock.synced) return { circulation, lights: false, commandLights: false };
    return {
      circulation,
      lights: lightsShouldBeOn(clock.minuteOfDay, this.targets.lightOnMinute, this.targets.photoperiodHours),
      commandLights: true,
    };
  }

  private plugState(): { circulation: boolean; lights: boolean; commandLights: boolean } {
    return this.plugIntent();
  }

  private waterLow(): boolean {
    return this.simulation.enabled && this.simulation.waterLow;
  }

  private faultCodes(): string[] {
    const sample = this.sample();
    const codes: string[] = [];
    const push = (on: boolean, code: string) => {
      if (on) codes.push(code);
    };
    push(sample.waterLow, "low_water");
    push(this.noFlow, "no_flow");
    push(!sample.phValid, "ph_invalid");
    push(!sample.ecValid, "ec_invalid");
    push(!sample.tempValid, "temp_invalid");
    push(sample.ecValid && sample.ec > this.targets.ecMax + this.limits.ecDeadband, "ec_high");
    push(sample.ecValid && sample.ec * this.extraLimits.ppmPerMs >= SENSOR_MAX_PPM, "ec_saturated");
    push(this.pumps.some((pump) => pump.dosedTodayMl >= pump.dailyLimitMl - 0.001), "daily_limit");
    push(!this.shellyPumpHost, "shelly_pump_unconfigured");
    push(!this.shellyLightsHost, "shelly_lights_unconfigured");
    push(!this.clock().synced, "time_unsynced");
    push(this.blockReason() === "pump_uncalibrated", "pump_uncalibrated");
    push(this.phPoints.length < 2, "ph_uncalibrated");
    push(!this.tdsCalibrated && !this.extraLimits.useFactoryTds, "tds_uncalibrated");
    push(this.uptimeMs() < this.limits.startupHoldSec * 1000, "startup");
    push(this.active != null || this.now() < this.mixUntil, "mixing");
    return codes;
  }

  private blockReason(): string {
    if (this.mode !== "auto") return "";
    if (this.uptimeMs() < this.limits.startupHoldSec * 1000) return "startup";
    if (this.active || this.now() < this.mixUntil) return "mixing";
    const sample = this.sample();
    if (sample.waterLow) return "low_water";
    if (!sample.ecValid) return "ec_invalid";
    if (!this.tdsCalibrated && !this.extraLimits.useFactoryTds) return "tds_uncalibrated";
    if (sample.ec > this.targets.ecMax + this.limits.ecDeadband) return "ec_high";
    if (sample.ecValid && sample.ec < this.targets.ecMin - this.limits.ecDeadband) {
      const pump = this.nextNutrientIsB ? "nutrient_b" : "nutrient_a";
      if (!this.pumps[PUMPS.indexOf(pump)].calibrated) return "pump_uncalibrated";
    }
    if (sample.phValid && this.phPoints.length < 2 && (sample.ph < this.targets.phMin || sample.ph > this.targets.phMax)) {
      return "ph_uncalibrated";
    }
    return "";
  }

  private clock(): Status["time"] {
    const unixMs = this.now();
    const offset = this.extraLimits.tzOffsetMinutes + this.extraLimits.dstOffsetMinutes;
    const local = new Date(unixMs + offset * 60_000);
    const synced = this.demo || this.simulation.enabled || this.wifiConnected;
    return {
      synced,
      unix: Math.floor(unixMs / 1000),
      minuteOfDay: local.getUTCHours() * 60 + local.getUTCMinutes(),
      yyyymmdd: local.getUTCFullYear() * 10000 + (local.getUTCMonth() + 1) * 100 + local.getUTCDate(),
      tzOffsetMinutes: this.extraLimits.tzOffsetMinutes,
      dstOffsetMinutes: this.extraLimits.dstOffsetMinutes,
    };
  }

  private settle(): void {
    if (!this.active) return;
    if (this.waterLow() || this.now() >= this.active.stopAt) {
      this.mixUntil = this.now() + (this.waterLow() ? 0 : this.limits.mixLockoutSec * 1000);
      this.active = null;
    }
  }

  private mixLeft(): number {
    return Math.max(0, this.mixUntil - this.now());
  }

  private uptimeMs(): number {
    const elapsed = Math.max(0, this.now() - this.constructedAt);
    return (this.demo ? 120_000 : 0) + elapsed;
  }

  private sensorMaxEc(): number {
    return SENSOR_MAX_PPM / this.extraLimits.ppmPerMs;
  }

  private pickLimits(body: Record<string, unknown>): Partial<Limits> {
    const out: Partial<Limits> = {};
    (Object.keys(defaultLimits()) as (keyof Limits)[]).forEach((key) => {
      const value = num(body, key);
      if (value != null) out[key] = value;
    });
    return out;
  }

  private known(path: string): boolean {
    return (
      path === "/api/v1" ||
      path === "/api/v1/help" ||
      path === "/api/v1/status" ||
      path === "/api/v1/readings" ||
      path === "/api/v1/targets" ||
      path === "/api/v1/profiles" ||
      path === "/api/v1/calibration" ||
      path === "/api/v1/faults" ||
      path === "/api/v1/doses" ||
      path === "/api/v1/history" ||
      path === "/api/v1/config" ||
      path === "/api/v1/schedules"
    );
  }

  private ok(body: unknown): ApiResult {
    if (isRecord(body) && body.ok == null) body.ok = true;
    return { status: 200, body };
  }

  private fail(error: string): ApiResult {
    return { status: httpStatus(error), body: { ok: false, error, message: apiMessage(error) } };
  }
}

interface Sample {
  ph: number;
  ec: number;
  temp: number;
  flow: number;
  waterLow: boolean;
  phValid: boolean;
  ecValid: boolean;
  tempValid: boolean;
  flowValid: boolean;
  phVolts: number;
  tdsVolts: number;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function isDose(value: unknown): value is DoseEvent {
  return isRecord(value) && typeof value.pump === "string" && isPump(value.pump) && typeof value.ml === "number";
}

function isHistory(value: unknown): value is HistorySample {
  return isRecord(value) && typeof value.ph === "number" && typeof value.ecMs === "number";
}
