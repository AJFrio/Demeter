export type PumpId = "ph_up" | "ph_down" | "nutrient_a" | "nutrient_b";
export type Mode = "auto" | "service";
export type Level = "ok" | "low";

export interface EcReading {
  mS: number;
  uS: number;
  ppm: number;
  valid: boolean;
  saturated: boolean;
  reason: string;
  volts: number;
  ageMs: number;
}

export interface Targets {
  profile: string;
  phMin: number;
  phMax: number;
  ecMin: number;
  ecMax: number;
  tdsMinPpm: number;
  tdsMaxPpm: number;
  lightOn: string;
  lightOnMinute: number;
  photoperiodHours: number;
  lightOffMinute: number;
}

export interface Status {
  ok: true;
  device: string;
  version: string;
  mode: Mode;
  uptimeMs: number;
  simulation: boolean;
  time: {
    synced: boolean;
    unix: number;
    minuteOfDay: number;
    yyyymmdd: number;
    tzOffsetMinutes: number;
    dstOffsetMinutes: number;
  };
  wifi: {
    ssid: string;
    connected: boolean;
    ip: string;
    rssi: number;
    mdns: string;
  };
  readings: {
    ph: { value: number; valid: boolean; reason: string; volts: number; ageMs: number };
    ec: EcReading;
    waterTempC: { value: number; valid: boolean; ageMs: number };
    flowLpm: { value: number; valid: boolean };
    level: Level;
  };
  nutrientSensor: {
    model: string;
    kind: string;
    maxPpm: number;
    ppmPerMs: number;
    maxEc: number;
    ecFromTds: string;
  };
  targets: Targets;
  circulation: {
    desired: boolean;
    confirmed: boolean;
    reachable: boolean;
    configured: boolean;
    host: string;
  };
  lights: {
    desired: boolean;
    commanded: boolean;
    confirmed: boolean;
    reachable: boolean;
    configured: boolean;
    host: string;
    onMinute: number;
    offMinute: number;
    photoperiodHours: number;
  };
  dosing: {
    running: boolean;
    pump: PumpId | null;
    ml?: number;
    manual?: boolean;
    stopAtMs?: number;
    id?: number;
    mixRemainingMs: number;
    block: string;
    nextNutrient: PumpId;
  };
  faults: string[];
}

export interface HistorySample {
  uptimeMs: number;
  unix: number;
  ph: number;
  ecMs: number;
  waterTempC: number;
  flowLpm: number;
  phValid: boolean;
  ecValid: boolean;
}

export interface DoseEvent {
  pump: PumpId;
  ml: number;
  unix: number;
  manual: boolean;
}

export interface Calibration {
  ok: true;
  ph: {
    calibrated: boolean;
    points: { ph: number; volts: number; tempC: number }[];
  };
  tds: { calibrated: boolean; scale: number; useFactory: boolean };
  pumps: {
    pump: PumpId;
    mlPerSec: number;
    calibrated: boolean;
    invert: boolean;
    dailyLimitMl: number;
    dosedTodayMl: number;
  }[];
}

export interface ProfileRecord extends Targets {
  name: string;
  builtin: boolean;
  overridden: boolean;
}

export interface Limits {
  maxDoseMl: number;
  minDoseMl: number;
  maxManualMl: number;
  phGainMlPerPh: number;
  ecGainMlPerMs: number;
  phDeadband: number;
  ecDeadband: number;
  nutrientBPerA: number;
  mixLockoutSec: number;
  sensorStaleSec: number;
  startupHoldSec: number;
  noFlowLpm: number;
  noFlowDelaySec: number;
  primeMaxSec: number;
}

export interface Config {
  ok: true;
  wifi: {
    ssid: string;
    passwordSet: boolean;
    connected: boolean;
    ip: string;
    rssi: number;
    mdns: string;
  };
  shelly: { pumpHost: string; lightsHost: string };
  tokenSet: boolean;
  tzOffsetMinutes: number;
  dstOffsetMinutes: number;
  floatActiveLow: boolean;
  flowPulsesPerLiter: number;
  ppmPerMs: number;
  useFactoryTds: boolean;
  sensorMaxEc: number;
  mode: Mode;
  limits: Limits;
}

export interface TargetInput {
  profile?: string;
  phMin?: number;
  phMax?: number;
  ecMin?: number;
  ecMax?: number;
  tdsMinPpm?: number;
  tdsMaxPpm?: number;
  lightOn?: string;
  lightOnMinute?: number;
  photoperiodHours?: number;
}

export interface Info {
  ok: true;
  device: string;
  version: string;
  api: string;
  mdns: string;
}
