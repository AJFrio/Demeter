import { createServer } from "node:http";
import { handleNode } from "./bridge";
import { openMockDevice, statePath } from "./persist";

const file = statePath();
const device = openMockDevice(file);
const port = Number(process.env.PORT ?? 8080);

createServer((req, res) => {
  handleNode(device, file, req, res);
}).listen(port, "0.0.0.0", () => {
  console.log(`Demeter mock listening on http://127.0.0.1:${port}`);
});
