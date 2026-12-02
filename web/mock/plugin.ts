import type { Connect, Plugin } from "vite";
import { handleNode } from "./bridge";
import { openMockDevice, statePath } from "./persist";

export function demeterMock(): Plugin {
  return {
    name: "demeter-mock",
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

function attach(middlewares: Connect.Server): void {
  const file = statePath();
  const device = openMockDevice(file);
  middlewares.use((req, res, next) => {
    handleNode(device, file, req, res, next);
  });
}
