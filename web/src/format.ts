import type { PumpId } from "./api/types";

export const PUMPS: PumpId[] = ["ph_up", "ph_down", "nutrient_a", "nutrient_b"];

export const PUMP_LABEL: Record<PumpId, string> = {
  ph_up: "pH up",
  ph_down: "pH down",
  nutrient_a: "Nutrient A",
  nutrient_b: "Nutrient B",
};

export function formatPh(value: number): string {
  return value.toFixed(2);
}

export function formatEc(value: number): string {
  return value.toFixed(2);
}

export function formatTemp(value: number): string {
  return value.toFixed(1);
}

export function formatFlow(value: number): string {
  return value.toFixed(1);
}

export function formatMl(value: number): string {
  return value < 10 ? value.toFixed(2) : value.toFixed(1);
}

export function formatPpm(value: number): string {
  return String(Math.round(value));
}

export function formatClock(minute: number): string {
  const wrapped = ((Math.round(minute) % 1440) + 1440) % 1440;
  const hour = Math.floor(wrapped / 60);
  const min = wrapped % 60;
  return `${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hour = Math.floor(total / 60);
  const min = total % 60;
  if (hour <= 0) return `${min} min`;
  if (min === 0) return `${hour} h`;
  return `${hour} h ${min} min`;
}

export function formatWhen(unixSeconds: number): string {
  if (!unixSeconds) return "Time not synced";
  return new Date(unixSeconds * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatAgo(then: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 2) return "Updated just now";
  if (seconds < 60) return `Updated ${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  return `Updated ${minutes} min ago`;
}

export function formatRange(min: number, max: number, digits = 1): string {
  return `${min.toFixed(digits)}–${max.toFixed(digits)}`;
}
