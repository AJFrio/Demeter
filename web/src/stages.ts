export type Stage = "seedling" | "vegetative" | "fruiting";

export const STAGES: { id: Stage; label: string }[] = [
  { id: "seedling", label: "Seedling" },
  { id: "vegetative", label: "Vegetative" },
  { id: "fruiting", label: "Fruiting" },
];

export function stageBand(ecMin: number, ecMax: number, stage: Stage): { ecMin: number; ecMax: number } {
  const span = ecMax - ecMin;
  if (!(span > 0.06)) return { ecMin: round2(ecMin), ecMax: round2(ecMax) };
  const third = span / 3;
  if (stage === "seedling") return { ecMin: round2(ecMin), ecMax: round2(ecMin + third) };
  if (stage === "fruiting") return { ecMin: round2(ecMax - third), ecMax: round2(ecMax) };
  return { ecMin: round2(ecMin), ecMax: round2(ecMax) };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
