import { describe, expect, it } from "vitest";
import type { Status } from "./api/types";
import { alertsFromStatus, splitAlerts } from "./alerts";
import { createDevice } from "./device/model";
import { nextLightChange } from "./light";

describe("alerts", () => {
  it("separates a low reservoir from setup that is still open", () => {
    const device = createDevice({ demo: true, now: () => Date.parse("2026-06-02T18:00:00Z") });
    const status = device.handle("GET", "/api/v1/status", "").body as Status;
    status.faults = ["low_water", "ph_uncalibrated"];
    status.readings.level = "low";
    status.readings.ph.value = 5;
    const alerts = alertsFromStatus(status);
    const split = splitAlerts(alerts);
    expect(split.blocking.map((alert) => alert.id)).toContain("low_water");
    expect(split.blocking.map((alert) => alert.id)).toContain("ph_out_of_range");
    expect(split.setup.map((alert) => alert.id)).toContain("ph_uncalibrated");
    expect(split.blocking.find((alert) => alert.id === "low_water")?.title).toMatch(/low/i);
  });
});

describe("light schedule", () => {
  it("names the next edge of a 16 hour day", () => {
    const on = nextLightChange(18 * 60, 6 * 60, 16);
    expect(on.state).toBe("on");
    expect(on.atMinute).toBe(22 * 60);
    const off = nextLightChange(23 * 60, 6 * 60, 16);
    expect(off.state).toBe("off");
    expect(off.atMinute).toBe(6 * 60);
    expect(nextLightChange(12 * 60, 6 * 60, 24).state).toBe("always-on");
  });
});
