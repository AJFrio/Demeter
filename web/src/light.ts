export function lightDurationMinutes(hours: number): number {
  let duration = Math.round(hours * 60);
  if (duration < 0) duration = 0;
  if (duration > 24 * 60) duration = 24 * 60;
  return duration;
}

export function lightOffMinute(onMinute: number, hours: number): number {
  return (onMinute + lightDurationMinutes(hours)) % 1440;
}

export function lightsShouldBeOn(minuteOfDay: number, onMinute: number, hours: number): boolean {
  if (minuteOfDay < 0 || minuteOfDay >= 1440) return false;
  const duration = lightDurationMinutes(hours);
  if (duration >= 1440) return true;
  if (duration <= 0) return false;
  const off = (onMinute + duration) % 1440;
  if (onMinute < off) return minuteOfDay >= onMinute && minuteOfDay < off;
  return minuteOfDay >= onMinute || minuteOfDay < off;
}

export function shellyTimespec(minuteOfDay: number): string {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  return `0 ${minute} ${hour} * *`;
}

export interface LightChange {
  state: "on" | "off" | "always-on" | "always-off";
  atMinute?: number;
  inMinutes?: number;
}

export function nextLightChange(minuteOfDay: number, onMinute: number, hours: number): LightChange {
  const duration = lightDurationMinutes(hours);
  if (duration >= 1440) return { state: "always-on" };
  if (duration <= 0) return { state: "always-off" };
  const on = lightsShouldBeOn(minuteOfDay, onMinute, hours);
  const atMinute = on ? lightOffMinute(onMinute, hours) : onMinute;
  let delta = atMinute - minuteOfDay;
  if (delta <= 0) delta += 1440;
  return { state: on ? "on" : "off", atMinute, inMinutes: delta };
}

export function parseClock(text: string): number | null {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(text.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}
