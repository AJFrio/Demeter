export interface CropPreset {
  name: string;
  label: string;
  ecMin: number;
  ecMax: number;
  phMin: number;
  phMax: number;
  /** Published single pH when the source gives a point instead of a band. */
  phPublished?: number;
  lightHoursMin: number;
  lightHoursMax: number;
  photoperiodHours: number;
  lightOn: string;
  note?: string;
}

/**
 * Starting bands from ENG-77.
 * EC and pH follow the Oklahoma State University extension guide.
 * Photoperiods follow the neoKesan EC/pH/lighting guide.
 * Lettuce pH uses the common 5.5–6.5 band; OSU also lists 6.0–7.0.
 * Strawberry is published as pH 6.0. The controller needs a real range, so the
 * operating band is 5.9–6.1 around that point.
 */
export const STARTING_PRESETS: CropPreset[] = [
  {
    name: "lettuce",
    label: "Lettuce",
    ecMin: 1.2,
    ecMax: 1.8,
    phMin: 5.5,
    phMax: 6.5,
    lightHoursMin: 14,
    lightHoursMax: 16,
    photoperiodHours: 16,
    lightOn: "06:00",
    note: "OSU also lists pH 6.0–7.0. This preset uses the common 5.5–6.5 band.",
  },
  {
    name: "basil",
    label: "Basil",
    ecMin: 1.0,
    ecMax: 1.6,
    phMin: 5.5,
    phMax: 6.0,
    lightHoursMin: 14,
    lightHoursMax: 16,
    photoperiodHours: 16,
    lightOn: "06:00",
  },
  {
    name: "spinach",
    label: "Spinach",
    ecMin: 1.8,
    ecMax: 2.3,
    phMin: 6.0,
    phMax: 7.0,
    lightHoursMin: 14,
    lightHoursMax: 16,
    photoperiodHours: 16,
    lightOn: "06:00",
  },
  {
    name: "sage",
    label: "Sage",
    ecMin: 1.0,
    ecMax: 1.6,
    phMin: 5.5,
    phMax: 6.5,
    lightHoursMin: 14,
    lightHoursMax: 16,
    photoperiodHours: 16,
    lightOn: "06:00",
  },
  {
    name: "parsley",
    label: "Parsley",
    ecMin: 1.8,
    ecMax: 2.2,
    phMin: 6.0,
    phMax: 6.5,
    lightHoursMin: 14,
    lightHoursMax: 16,
    photoperiodHours: 16,
    lightOn: "06:00",
  },
  {
    name: "strawberry",
    label: "Strawberry",
    ecMin: 1.8,
    ecMax: 2.2,
    phMin: 5.9,
    phMax: 6.1,
    phPublished: 6.0,
    lightHoursMin: 16,
    lightHoursMax: 18,
    photoperiodHours: 18,
    lightOn: "06:00",
    note: "Published target is pH 6.0. The controller holds 5.9–6.1 around that point.",
  },
  {
    name: "tomato",
    label: "Tomato",
    ecMin: 2.0,
    ecMax: 4.0,
    phMin: 6.0,
    phMax: 6.5,
    lightHoursMin: 16,
    lightHoursMax: 18,
    photoperiodHours: 18,
    lightOn: "06:00",
  },
];

const PRESET_KEY = "demeter.presets.v1";

function cloneStarting(): CropPreset[] {
  return STARTING_PRESETS.map((preset) => ({ ...preset }));
}

function finite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function sanitize(base: CropPreset, edit: Partial<CropPreset>): CropPreset {
  const next: CropPreset = {
    ...base,
    ecMin: finite(edit.ecMin, base.ecMin),
    ecMax: finite(edit.ecMax, base.ecMax),
    phMin: finite(edit.phMin, base.phMin),
    phMax: finite(edit.phMax, base.phMax),
    lightHoursMin: finite(edit.lightHoursMin, base.lightHoursMin),
    lightHoursMax: finite(edit.lightHoursMax, base.lightHoursMax),
    photoperiodHours: finite(edit.photoperiodHours, base.photoperiodHours),
    lightOn: typeof edit.lightOn === "string" && edit.lightOn ? edit.lightOn : base.lightOn,
  };
  if (!(next.phMin < next.phMax) || !(next.ecMin < next.ecMax)) return { ...base };
  if (next.photoperiodHours < 0 || next.photoperiodHours > 24) return { ...base };
  return next;
}

export function loadPresets(storage: Storage | null = safeStorage()): CropPreset[] {
  const base = cloneStarting();
  if (!storage) return base;
  try {
    const raw = storage.getItem(PRESET_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return base;
    return base.map((preset) => {
      const edit = parsed.find((item) => isRecord(item) && item.name === preset.name);
      return edit ? sanitize(preset, edit as Partial<CropPreset>) : preset;
    });
  } catch {
    return base;
  }
}

export function savePresets(presets: CropPreset[], storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  const stored = STARTING_PRESETS.map((preset) => {
    const edited = presets.find((item) => item.name === preset.name);
    return edited ? sanitize(preset, edited) : preset;
  });
  storage.setItem(PRESET_KEY, JSON.stringify(stored));
}

export function startingPreset(name: string): CropPreset | undefined {
  const found = STARTING_PRESETS.find((preset) => preset.name === name);
  return found ? { ...found } : undefined;
}

export function phLabel(preset: CropPreset): string {
  if (preset.phPublished != null) {
    return `${preset.phPublished.toFixed(1)} (holds ${preset.phMin.toFixed(1)}–${preset.phMax.toFixed(1)})`;
  }
  return `${preset.phMin.toFixed(1)}–${preset.phMax.toFixed(1)}`;
}

export function presetProblems(preset: CropPreset): string | null {
  if (!(preset.phMin < preset.phMax) || preset.phMin < 0 || preset.phMax > 14) {
    return "pH minimum has to be below the maximum, between 0 and 14.";
  }
  if (!(preset.ecMin < preset.ecMax) || preset.ecMin < 0) {
    return "EC minimum has to be below the maximum.";
  }
  if (preset.photoperiodHours < 0 || preset.photoperiodHours > 24) {
    return "Light hours have to be from 0 to 24.";
  }
  if (!/^(\d{1,2}):(\d{2})$/.test(preset.lightOn)) {
    return "Light on time uses HH:MM.";
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
