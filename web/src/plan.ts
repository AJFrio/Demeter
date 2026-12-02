export interface EcPlanOk {
  ok: true;
  ecMin: number;
  ecMax: number;
  clamped: boolean;
  detail: string;
}

export interface EcPlanReject {
  ok: false;
  detail: string;
}

export function planEc(ecMin: number, ecMax: number, sensorMaxEc: number): EcPlanOk | EcPlanReject {
  if (!(ecMin < ecMax) || ecMin < 0) {
    return { ok: false, detail: "EC minimum has to be below the maximum." };
  }
  const ceiling = round2(sensorMaxEc);
  if (ecMax <= sensorMaxEc + 0.001) {
    return { ok: true, ecMin, ecMax, clamped: false, detail: "" };
  }
  if (!(ecMin < ceiling - 0.099)) {
    return {
      ok: false,
      detail: `This EC band sits at or above the probe ceiling of ${ceiling.toFixed(2)} mS/cm. Lower the band, or raise the ppm scale if the chemistry supports it, before sending it.`,
    };
  }
  return {
    ok: true,
    ecMin,
    ecMax: ceiling,
    clamped: true,
    detail: `The published high end is ${ecMax.toFixed(2)} mS/cm. This probe reads to ${ceiling.toFixed(2)}, so the controller would hold ${ecMin.toFixed(2)}–${ceiling.toFixed(2)}.`,
  };
}

export function rangeProblems(input: {
  phMin: number;
  phMax: number;
  ecMin: number;
  ecMax: number;
  lightOn: string;
  photoperiodHours: number;
}): string | null {
  if (!(input.phMin < input.phMax) || input.phMin < 0 || input.phMax > 14) {
    return "pH minimum has to be below the maximum, between 0 and 14.";
  }
  if (!(input.ecMin < input.ecMax) || input.ecMin < 0) {
    return "EC minimum has to be below the maximum.";
  }
  if (!/^(\d{1,2}):(\d{2})$/.test(input.lightOn.trim())) {
    return "Light on time uses HH:MM.";
  }
  if (input.photoperiodHours < 0 || input.photoperiodHours > 24) {
    return "Photoperiod has to be from 0 to 24 hours.";
  }
  return null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
