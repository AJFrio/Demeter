import { describe, expect, it } from "vitest";
import { loadPresets, phLabel, savePresets, STARTING_PRESETS } from "./presets";

describe("crop presets", () => {
  it("matches the ENG-77 starting bands", () => {
    const byName = Object.fromEntries(STARTING_PRESETS.map((preset) => [preset.name, preset]));
    expect(STARTING_PRESETS.map((preset) => preset.name)).toEqual([
      "lettuce",
      "basil",
      "spinach",
      "sage",
      "parsley",
      "strawberry",
      "tomato",
    ]);
    expect(byName.lettuce).toMatchObject({ ecMin: 1.2, ecMax: 1.8, phMin: 5.5, phMax: 6.5, lightHoursMin: 14, lightHoursMax: 16 });
    expect(byName.basil).toMatchObject({ ecMin: 1.0, ecMax: 1.6, phMin: 5.5, phMax: 6.0, lightHoursMin: 14, lightHoursMax: 16 });
    expect(byName.spinach).toMatchObject({ ecMin: 1.8, ecMax: 2.3, phMin: 6.0, phMax: 7.0, lightHoursMin: 14, lightHoursMax: 16 });
    expect(byName.sage).toMatchObject({ ecMin: 1.0, ecMax: 1.6, phMin: 5.5, phMax: 6.5, lightHoursMin: 14, lightHoursMax: 16 });
    expect(byName.parsley).toMatchObject({ ecMin: 1.8, ecMax: 2.2, phMin: 6.0, phMax: 6.5, lightHoursMin: 14, lightHoursMax: 16 });
    expect(byName.strawberry).toMatchObject({ ecMin: 1.8, ecMax: 2.2, phPublished: 6, lightHoursMin: 16, lightHoursMax: 18 });
    expect((byName.strawberry.phMin + byName.strawberry.phMax) / 2).toBeCloseTo(6);
    expect(byName.strawberry.phMax - byName.strawberry.phMin).toBeLessThanOrEqual(0.2);
    expect(byName.tomato).toMatchObject({ ecMin: 2.0, ecMax: 4.0, phMin: 6.0, phMax: 6.5, lightHoursMin: 16, lightHoursMax: 18 });
    expect(phLabel(byName.strawberry)).toContain("6.0");
  });

  it("remembers an edit and ignores a broken one", () => {
    const storage = new Map<string, string>();
    const memory = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
      clear: () => storage.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    const edited = STARTING_PRESETS.map((preset) => (preset.name === "basil" ? { ...preset, ecMax: 1.5 } : preset));
    savePresets(edited, memory);
    expect(loadPresets(memory).find((preset) => preset.name === "basil")?.ecMax).toBe(1.5);
    storage.set("demeter.presets.v1", JSON.stringify([{ name: "basil", ecMin: 2, ecMax: 1 }]));
    expect(loadPresets(memory).find((preset) => preset.name === "basil")?.ecMax).toBe(1.6);
  });
});
