# Demeter

Hydroponic controller for an ESP32 Feather, two Shelly plugs, and a phone UI.

- [firmware/](firmware/README.md) is the Feather firmware, closed-loop dosing, and the HTTP API.
- [web/](web/README.md) is the monitoring and setup UI, plus a mock controller for development.

The UI talks to `http://demeter.local` on the same Wi-Fi as the controller. Crop presets, calibration, and manual controls go through that API and are stored on the device.
