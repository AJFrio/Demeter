# Demeter web

Phone UI for the Demeter controller. It speaks the controller's local HTTP API at `demeter.local` and is laid out for iPhone Safari: large type, 44 px controls, and no hover-only actions.

## Run

```bash
cd web
npm ci
npm test
npm run dev
```

Open the page on a computer, or on a phone that can reach the computer, at `http://<computer-ip>:5173`. The dev server includes a mock controller, so the dashboard works before the Feather is on the network.

To point the UI at a real controller, open Setup and enter `demeter.local` or the Feather's IP. The phone and the controller have to be on the same Wi-Fi. Use `http://`, not `https`: the controller does not serve TLS, and Safari will block a secure page from calling it.

`npm run mock` starts only the mock API on port 8080 and writes `mock/state.json`. Targets, profiles, and calibration in that file survive a restart. `npm run build` typechecks and writes `dist/`.

## What it does

- Live reservoir: pH, EC with ppm, water temperature, flow, level, circulation, lights, faults, history, and dose log.
- Grow targets: pH band, EC band, light-on time, photoperiod, and seedling / vegetative / fruiting EC steps.
- Editable crop presets for lettuce, basil, spinach, sage, parsley, strawberry, and tomato. Apply writes them to the controller.
- Calibration for the pH probe, the TDS scale, and each dosing pump.
- Service mode, manual dose and prime, plug toggles, and stop.
- First-time Wi-Fi setup against the `Demeter-Setup` access point (`demeter-setup`, then `http://192.168.4.1`).

The SEN0244 on this build reads about 0–2.0 mS/cm. Spinach, parsley, and strawberry can be applied up to that ceiling. Tomato's published 2.0–4.0 band cannot, until the ppm scale or the probe can cover it. The screen says so before sending.

## API

[docs/API.md](docs/API.md) is the contract this UI and the mock implement. The firmware copy is [../firmware/docs/API.md](../firmware/docs/API.md).
