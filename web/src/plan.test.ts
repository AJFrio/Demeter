import { describe, expect, it } from "vitest";
import { planEc } from "./plan";
import { STARTING_PRESETS } from "./presets";
import { stageBand } from "./stages";

const preset = (name: string) => STARTING_PRESETS.find((item) => item.name === name)!;

describe("sending a crop to the probe", () => {
  it("keeps lettuce and clamps spinach at 2.0 mS/cm", () => {
    const lettuce = planEc(preset("lettuce").ecMin, preset("lettuce").ecMax, 2);
    expect(lettuce.ok && lettuce.clamped).toBe(false);
    const spinach = planEc(preset("spinach").ecMin, preset("spinach").ecMax, 2);
    expect(spinach.ok).toBe(true);
    if (spinach.ok) {
      expect(spinach.clamped).toBe(true);
      expect(spinach.ecMax).toBe(2);
      expect(spinach.ecMin).toBe(1.8);
    }
  });

  it("refuses tomato on the stock TDS ceiling and allows a lowered band", () => {
    const tomato = planEc(preset("tomato").ecMin, preset("tomato").ecMax, 2);
    expect(tomato.ok).toBe(false);
    const lowered = planEc(1.4, 1.9, 2);
    expect(lowered.ok).toBe(true);
  });
});

describe("growth stages", () => {
  it("steps EC up from seedling to fruiting", () => {
    const crop = preset("basil");
    const seedling = stageBand(crop.ecMin, crop.ecMax, "seedling");
    const vegetative = stageBand(crop.ecMin, crop.ecMax, "vegetative");
    const fruiting = stageBand(crop.ecMin, crop.ecMax, "fruiting");
    expect(seedling.ecMin).toBe(crop.ecMin);
    expect(vegetative).toEqual({ ecMin: crop.ecMin, ecMax: crop.ecMax });
    expect(fruiting.ecMax).toBe(crop.ecMax);
    expect(fruiting.ecMin).toBeGreaterThan(seedling.ecMax);
  });
});
