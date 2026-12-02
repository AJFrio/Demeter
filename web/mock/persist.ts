import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDevice, type Device } from "../src/device/model";

const here = path.dirname(fileURLToPath(import.meta.url));

export function statePath(): string {
  return path.join(here, "state.json");
}

export function openMockDevice(file = statePath()): Device {
  if (existsSync(file)) {
    try {
      const device = createDevice();
      if (device.importState(JSON.parse(readFileSync(file, "utf8")) as unknown)) return device;
    } catch {
      /* start a fresh demo below */
    }
  }
  const device = createDevice({ demo: true });
  saveMockDevice(file, device);
  return device;
}

export function saveMockDevice(file: string, device: Device): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(device.exportState()));
}
