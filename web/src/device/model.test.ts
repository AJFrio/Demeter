import { describe, expect, it } from "vitest";
import type { Status } from "../api/types";
import { createDevice, type Device } from "./model";

function call(device: Device, method: string, path: string, body?: unknown, token = "") {
  return device.handle(method, path, body === undefined ? undefined : JSON.stringify(body), token);
}

function body<T>(device: Device, method: string, path: string, payload?: unknown, token = ""): T {
  return call(device, method, path, payload, token).body as T;
}

describe("controller contract", () => {
  it("describes itself and the lettuce defaults", () => {
    const device = createDevice();
    const info = body<{ device: string; mdns: string; ok: boolean }>(device, "GET", "/api/v1");
    expect(info.ok).toBe(true);
    expect(info.device).toBe("demeter");
    expect(info.mdns).toBe("demeter.local");

    const status = body<Status>(device, "GET", "/api/v1/status");
    expect(status.mode).toBe("auto");
    expect(status.targets.profile).toBe("lettuce");
    expect(status.targets.phMin).toBe(6);
    expect(status.targets.ecMin).toBe(1.2);
    expect(status.targets.photoperiodHours).toBe(16);
    expect(status.targets.lightOn).toBe("06:00");
    expect(status.nutrientSensor.model).toBe("SEN0244");
    expect(status.nutrientSensor.maxEc).toBe(2);
    expect(status.faults).toContain("ph_uncalibrated");
    expect(status.faults).toContain("shelly_pump_unconfigured");
    expect(status.faults).toContain("startup");
  });

  it("applies basil and rejects EC above the probe", () => {
    const device = createDevice();
    const applied = body<{ profile: string; ecMin: number; phMin: number }>(device, "POST", "/api/v1/profiles/apply", {
      name: "basil",
    });
    expect(applied.profile).toBe("basil");
    expect(applied.ecMin).toBe(1);
    expect(applied.phMin).toBe(5.5);

    const rejected = call(device, "PUT", "/api/v1/targets", { ecMin: 3, ecMax: 4 });
    expect(rejected.status).toBe(400);
    expect((rejected.body as { error: string }).error).toBe("ec_above_sensor_range");

    const fromTds = body<{ ecMin: number; ecMax: number; profile: string }>(device, "PUT", "/api/v1/targets", {
      tdsMinPpm: 500,
      tdsMaxPpm: 800,
    });
    expect(fromTds.ecMin).toBeCloseTo(1);
    expect(fromTds.ecMax).toBeCloseTo(1.6);
    expect(fromTds.profile).toBe("custom");
  });

  it("stores a lettuce override and keeps it across export", () => {
    const device = createDevice();
    const saved = call(device, "PUT", "/api/v1/profiles/lettuce", {
      phMin: 5.5,
      phMax: 6.5,
      ecMin: 1.2,
      ecMax: 1.8,
      lightOn: "06:00",
      photoperiodHours: 16,
    });
    expect(saved.status).toBe(200);
    const applied = body<{ phMin: number; phMax: number; profile: string }>(device, "POST", "/api/v1/profiles/apply", {
      name: "lettuce",
    });
    expect(applied.phMin).toBe(5.5);
    expect(applied.phMax).toBe(6.5);

    const copy = createDevice();
    expect(copy.importState(device.exportState())).toBe(true);
    const restored = body<Status>(copy, "GET", "/api/v1/status");
    expect(restored.targets.phMin).toBe(5.5);
    expect(restored.targets.profile).toBe("lettuce");
    expect(JSON.stringify(copy.exportState())).not.toContain("simulation");
  });

  it("caps custom profiles at four and protects builtins", () => {
    const device = createDevice();
    for (const name of ["mint", "thyme", "dill", "kale"]) {
      const saved = call(device, "PUT", `/api/v1/profiles/${name}`, { ecMin: 1, ecMax: 1.4, phMin: 5.8, phMax: 6.2 });
      expect(saved.status).toBe(200);
    }
    const full = call(device, "PUT", "/api/v1/profiles/chive", { ecMin: 1, ecMax: 1.4, phMin: 5.8, phMax: 6.2 });
    expect(full.status).toBe(400);
    expect((full.body as { error: string }).error).toBe("profile_storage_full");
    const removed = call(device, "DELETE", "/api/v1/profiles/lettuce");
    expect(removed.status).toBe(400);
    expect((removed.body as { error: string }).error).toBe("builtin_profile");
  });

  it("requires service mode and still enforces interlocks", () => {
    let now = 1_000_000;
    const device = createDevice({ now: () => now });
    const denied = call(device, "POST", "/api/v1/actions/dose", { pump: "ph_up", ml: 1 });
    expect(denied.status).toBe(409);
    expect((denied.body as { error: string }).error).toBe("service_mode_required");

    call(device, "POST", "/api/v1/mode", { mode: "service" });
    const running = body<Status>(device, "POST", "/api/v1/actions/dose", { pump: "ph_up", ml: 1 });
    expect(running.mode).toBe("service");
    expect(running.dosing.running).toBe(true);

    now += 5_000;
    call(device, "POST", "/api/v1/simulation", { enabled: true, level: "low", flowLpm: 0, ph: 6, ecMs: 1.2, waterTempC: 21 });
    const blocked = call(device, "POST", "/api/v1/actions/circulation", { on: true });
    expect(blocked.status).toBe(409);

    const stopped = body<Status>(device, "POST", "/api/v1/actions/estop", {});
    expect(stopped.mode).toBe("service");
    expect(stopped.circulation.desired).toBe(false);
    expect(stopped.dosing.running).toBe(false);
  });

  it("latches no-flow until acknowledged", () => {
    const device = createDevice();
    call(device, "PUT", "/api/v1/config", { shellyPumpHost: "192.168.1.40" });
    call(device, "POST", "/api/v1/simulation", { enabled: true, flowLpm: 0, ph: 6.2, ecMs: 1.4, waterTempC: 22, level: "ok" });
    const latched = body<Status>(device, "GET", "/api/v1/status");
    expect(latched.faults).toContain("no_flow");
    const cleared = body<{ faults: string[] }>(device, "POST", "/api/v1/faults/ack", {});
    expect(cleared.faults).not.toContain("no_flow");
    const again = body<Status>(device, "GET", "/api/v1/status");
    expect(again.faults).toContain("no_flow");
  });

  it("calibrates pH, TDS, and pumps", () => {
    const device = createDevice();
    expect(call(device, "POST", "/api/v1/calibration/ph", { ph: 7 }).status).toBe(400);
    expect(call(device, "POST", "/api/v1/calibration/ph", { ph: 7, volts: 1.5, tempC: 25 }).status).toBe(200);
    const ready = body<{ ph: { calibrated: boolean } }>(device, "POST", "/api/v1/calibration/ph", {
      ph: 4,
      volts: 2,
      tempC: 25,
    });
    expect(ready.ph.calibrated).toBe(true);
    const tds = body<{ tds: { calibrated: boolean } }>(device, "POST", "/api/v1/calibration/tds", {
      ppm: 707,
      volts: 1.1,
      tempC: 25,
    });
    expect(tds.tds.calibrated).toBe(true);
    const pumps = body<{ pumps: { pump: string; calibrated: boolean; mlPerSec: number }[] }>(
      device,
      "POST",
      "/api/v1/calibration/pump",
      { pump: "nutrient_a", mlPerSec: 1.25, invert: true },
    );
    const nutrient = pumps.pumps.find((pump) => pump.pump === "nutrient_a");
    expect(nutrient?.calibrated).toBe(true);
    expect(nutrient?.mlPerSec).toBe(1.25);
  });

  it("keeps a usable probe voltage on the demo device", () => {
    const device = createDevice({ demo: true });
    const live = body<Status>(device, "GET", "/api/v1/status");
    expect(live.readings.ph.volts).toBeGreaterThan(0.05);
    const captured = body<{ ph: { points: { ph: number }[] } }>(device, "POST", "/api/v1/calibration/ph", { ph: 7 });
    expect(captured.ph.points.some((point) => point.ph === 7)).toBe(true);

    const saved = device.exportState();
    const copy = createDevice();
    expect(copy.importState({ ...saved, phVolts: 0, tdsVolts: 0 })).toBe(true);
    const restored = body<Status>(copy, "GET", "/api/v1/status");
    expect(restored.readings.ph.volts).toBeGreaterThan(0.05);
    expect(restored.readings.ec.volts).toBeGreaterThan(0.05);
  });

  it("hides secrets and writes light schedules", () => {
    const device = createDevice();
    call(device, "POST", "/api/v1/wifi", { ssid: "grow", password: "secret-pass" });
    call(device, "PUT", "/api/v1/config", { apiToken: "token-1234", shellyLightsHost: "192.168.1.41" });
    const config = JSON.stringify(call(device, "GET", "/api/v1/config", undefined, "token-1234").body);
    expect(config).not.toContain("secret-pass");
    expect(config).not.toContain("token-1234");
    expect(config).toContain("passwordSet");
    expect(call(device, "GET", "/api/v1/status").status).toBe(401);
    expect(call(device, "GET", "/api/v1/status", undefined, "token-1234").status).toBe(200);

    const open = createDevice();
    const schedules = body<{ lights: { timespec: string; on: boolean }[]; circulation: { timespec: string }[] }>(
      open,
      "GET",
      "/api/v1/schedules",
    );
    expect(schedules.lights[0]).toEqual({ timespec: "0 0 6 * *", on: true, method: "Switch.Set" });
    expect(schedules.lights[1].timespec).toBe("0 0 22 * *");
    expect(schedules.circulation[0].timespec).toBe("0 0 * * *");
    expect(call(open, "GET", "/api/v1/missing").status).toBe(404);
    expect(call(open, "PUT", "/api/v1/targets", "{").status).toBe(400);
    expect(call(open, "DELETE", "/api/v1/status").status).toBe(405);
  });
});
