import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DoseEvent, HistorySample, Status } from "../api/types";
import { createDevice } from "../device/model";
import { Dashboard } from "./Dashboard";

afterEach(() => cleanup());

describe("dashboard", () => {
  it("shows the live reservoir and a low-water alert", () => {
    const now = Date.parse("2026-06-02T18:00:00Z");
    const device = createDevice({ demo: true, now: () => now });
    const status = device.handle("GET", "/api/v1/status", "").body as Status;
    const history = (device.handle("GET", "/api/v1/history", "").body as { history: HistorySample[] }).history;
    const doses = (device.handle("GET", "/api/v1/doses", "").body as { doses: DoseEvent[] }).doses;
    render(<Dashboard status={status} history={history} doses={doses} updatedAt={now} now={now} onAck={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Reservoir" })).toBeTruthy();
    expect(screen.getAllByText("In range").length).toBeGreaterThan(0);
    expect(screen.getByText(/Circulation is running/)).toBeTruthy();
    expect(screen.getByText(/Lights are on until 22:00/)).toBeTruthy();
    expect(screen.getByText("Nutrient A")).toBeTruthy();

    status.faults = ["low_water"];
    status.readings.level = "low";
    render(<Dashboard status={status} history={[]} doses={[]} updatedAt={now} now={now} onAck={() => undefined} />);
    expect(screen.getByText("Reservoir water is low")).toBeTruthy();
  });
});
