import type { Status } from "./api/types";

export type AlertTone = "fault" | "warn";
export type AlertKind = "blocking" | "setup";

export interface Alert {
  id: string;
  title: string;
  detail: string;
  tone: AlertTone;
  kind: AlertKind;
  ack?: boolean;
}

const FAULTS: Record<string, Omit<Alert, "id">> = {
  low_water: {
    title: "Reservoir water is low",
    detail: "Circulation and dosing are held off until the float says the water is back.",
    tone: "fault",
    kind: "blocking",
  },
  no_flow: {
    title: "No flow",
    detail: "The circulation plug is on, but flow stayed under the threshold. Clear the latch after you check the pump and plumbing.",
    tone: "fault",
    kind: "blocking",
    ack: true,
  },
  ph_invalid: {
    title: "pH reading is not usable",
    detail: "The sample is missing, stale, or outside the sanity range. Dosing that depends on pH is paused.",
    tone: "fault",
    kind: "blocking",
  },
  ec_invalid: {
    title: "EC reading is not usable",
    detail: "The sample is missing, stale, or outside the sanity range. Nutrient dosing is paused.",
    tone: "fault",
    kind: "blocking",
  },
  temp_invalid: {
    title: "Water temperature is not usable",
    detail: "pH and EC compensation needs a fresh temperature sample.",
    tone: "fault",
    kind: "blocking",
  },
  ec_high: {
    title: "EC is above the target",
    detail: "The controller cannot dilute. Nutrient dosing stays off until EC falls back into the band.",
    tone: "fault",
    kind: "blocking",
  },
  ec_saturated: {
    title: "TDS probe is saturated",
    detail: "The reading is at the top of the 0–1000 ppm scale. Nutrient dosing stays off.",
    tone: "fault",
    kind: "blocking",
  },
  daily_limit: {
    title: "A pump hit its daily limit",
    detail: "That pump will not dose again until local midnight.",
    tone: "warn",
    kind: "blocking",
  },
  shelly_pump_unreachable: {
    title: "Circulation plug is not answering",
    detail: "The host is set, but the Shelly is not responding on the local network.",
    tone: "fault",
    kind: "blocking",
  },
  shelly_lights_unreachable: {
    title: "Light plug is not answering",
    detail: "The host is set, but the Shelly is not responding on the local network.",
    tone: "fault",
    kind: "blocking",
  },
  shelly_pump_unconfigured: {
    title: "Circulation plug has no host",
    detail: "Set the Shelly host under Setup so the controller can switch the pump.",
    tone: "warn",
    kind: "setup",
  },
  shelly_lights_unconfigured: {
    title: "Light plug has no host",
    detail: "Set the Shelly host under Setup so the controller can switch the lights.",
    tone: "warn",
    kind: "setup",
  },
  time_unsynced: {
    title: "Clock is not synced",
    detail: "Auto mode will not overwrite the light schedule until NTP succeeds.",
    tone: "warn",
    kind: "setup",
  },
  pump_uncalibrated: {
    title: "A dosing pump needs calibration",
    detail: "Automatic dosing is waiting for an mL/sec measurement on the pump it wants to run.",
    tone: "warn",
    kind: "setup",
  },
  ph_uncalibrated: {
    title: "pH probe needs calibration",
    detail: "Capture two or three buffer points before automatic pH dosing.",
    tone: "warn",
    kind: "setup",
  },
  tds_uncalibrated: {
    title: "TDS probe needs calibration",
    detail: "Capture a one-point scale, or turn on the factory TDS curve if you accept it.",
    tone: "warn",
    kind: "setup",
  },
  loop_stall: {
    title: "Control loop was late",
    detail: "A pass ran very late. The dose timer still cuts the pump off.",
    tone: "fault",
    kind: "blocking",
  },
  startup: {
    title: "Startup hold",
    detail: "The first samples are settling. Automatic dosing waits this out.",
    tone: "warn",
    kind: "setup",
  },
  mixing: {
    title: "Mixing",
    detail: "The reservoir is mixing after a dose. The next dose waits for that lockout.",
    tone: "warn",
    kind: "setup",
  },
};

export function alertsFromStatus(status: Status): Alert[] {
  const alerts: Alert[] = [];
  const seen = new Set<string>();
  for (const code of status.faults) {
    alerts.push(alertFor(code));
    seen.add(code);
  }
  const ph = status.readings.ph;
  const ec = status.readings.ec;
  const targets = status.targets;
  if (ph.valid && (ph.value < targets.phMin || ph.value > targets.phMax)) {
    const direction = ph.value < targets.phMin ? "below" : "above";
    alerts.push({
      id: "ph_out_of_range",
      title: `pH is ${direction} the target`,
      detail: `The reading is ${ph.value.toFixed(2)}. The grow band is ${targets.phMin.toFixed(2)}–${targets.phMax.toFixed(2)}.`,
      tone: "warn",
      kind: "blocking",
    });
  }
  if (ec.valid && ec.mS < targets.ecMin) {
    alerts.push({
      id: "ec_below_target",
      title: "EC is below the target",
      detail: "Nutrient dosing should run if the probe is calibrated and the interlocks are clear.",
      tone: "warn",
      kind: "blocking",
    });
  } else if (ec.valid && ec.mS > targets.ecMax && !seen.has("ec_high")) {
    alerts.push({
      id: "ec_above_target",
      title: "EC is above the target",
      detail: "The controller cannot dilute. Nutrient dosing stays off until EC falls back into the band.",
      tone: "fault",
      kind: "blocking",
    });
  }
  if (status.dosing.block && !seen.has(status.dosing.block)) {
    alerts.push(alertFor(status.dosing.block));
  }
  return alerts;
}

export function splitAlerts(alerts: Alert[]): { blocking: Alert[]; setup: Alert[] } {
  return {
    blocking: alerts.filter((alert) => alert.kind === "blocking"),
    setup: alerts.filter((alert) => alert.kind === "setup"),
  };
}

function alertFor(code: string): Alert {
  const known = FAULTS[code];
  if (known) return { id: code, ...known };
  return {
    id: code,
    title: code,
    detail: "The controller reported this condition.",
    tone: "warn",
    kind: "blocking",
  };
}
