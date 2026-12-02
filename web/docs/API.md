# Demeter HTTP API

The controller is an ESP32 on the local network. The canonical device contract, including serial commands, is [firmware/docs/API.md](../../firmware/docs/API.md). This page is the contract the web app and the mock server both implement. If they disagree, the firmware document wins and the mock should be updated.

Base URL: `http://demeter.local` (mDNS) or `http://<controller-ip>`. During development the Vite server answers the same routes on the page origin.

Every JSON response includes `"ok": true` or `"ok": false`. Errors also include `"error"` (a stable code) and `"message"`. CORS allows any origin, methods `GET, POST, PUT, DELETE, OPTIONS`, and headers `Content-Type`, `Authorization`, and `X-Api-Key`.

If an API token is set, send `Authorization: Bearer <token>` or `X-Api-Key: <token>`. An empty token leaves the HTTP API open on the LAN. `POST /setup/wifi` is the captive-portal form. On the real controller it is open only while the setup access point is up. The mock leaves that form open so a browser can rehearse first-time setup.

Units: pH is pH. EC is mS/cm. `ppm = mS/cm * ppmPerMs` with `ppmPerMs` default 500. The stock nutrient probe is a DFRobot SEN0244 (0–1000 ppm), so the default ceiling is 2.0 mS/cm. Targets above that return `ec_above_sensor_range`. Light times are local. `lightOn` is `HH:MM`. Pump volume is milliliters. Flow is liters per minute.

## Routes the UI calls

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/api/v1` |  | Discovery: `device`, `version`, `api`, `mdns` |
| GET | `/api/v1/status` |  | Dashboard document below |
| GET | `/api/v1/history` |  | `{ "history": [ samples ] }`, oldest first, up to 60 |
| GET | `/api/v1/doses` |  | `{ "doses": [ { "pump", "ml", "unix", "manual" } ] }` |
| GET | `/api/v1/calibration` |  | pH points, TDS scale, four pumps |
| POST | `/api/v1/calibration/ph` | `{ "ph": 7.0 }` | Uses the live voltage when `volts` is omitted |
| POST | `/api/v1/calibration/ph/clear` | `{}` | Clears pH points |
| POST | `/api/v1/calibration/tds` | `{ "ppm": 707 }` | One-point scale |
| POST | `/api/v1/calibration/tds/clear` | `{}` | Clears the TDS scale |
| POST | `/api/v1/calibration/pump` | `{ "pump": "ph_up", "mlPerSec": 1.25, "invert": false }` | Pump id is `ph_up`, `ph_down`, `nutrient_a`, or `nutrient_b` |
| GET | `/api/v1/profiles` |  | Built-ins plus up to four custom profiles |
| PUT | `/api/v1/profiles/{name}` | target fields | Saves an override or a custom profile |
| POST | `/api/v1/profiles/apply` | `{ "name": "basil" }` | Copies that profile into the active targets |
| POST | `/api/v1/profiles/{name}/reset` | `{}` | Restores factory lettuce or basil |
| DELETE | `/api/v1/profiles/{name}` |  | Deletes a custom profile. Built-ins return `builtin_profile` |
| GET | `/api/v1/targets` |  | Active targets |
| PUT | `/api/v1/targets` | any subset of the target fields | Saved on the controller. Omitting `profile` renames it to `custom` |
| POST | `/api/v1/mode` | `{ "mode": "service" }` | `auto` or `service` |
| POST | `/api/v1/actions/dose` | `{ "pump": "ph_up", "ml": 1 }` | Service mode required |
| POST | `/api/v1/actions/prime` | `{ "pump": "nutrient_a", "seconds": 10 }` | Service mode required |
| POST | `/api/v1/actions/circulation` | `{ "on": true }` | Service mode required. Refused while the reservoir is low |
| POST | `/api/v1/actions/lights` | `{ "on": false }` | Service mode required |
| POST | `/api/v1/actions/estop` | `{}` | Service mode, dosing stopped, circulation off. Lights stay |
| POST | `/api/v1/faults/ack` | `{}` | Clears a latched `no_flow` fault |
| GET | `/api/v1/config` |  | Settings. Passwords and the token are not returned |
| PUT | `/api/v1/config` | Shelly hosts, clock, `ppmPerMs`, limits, `apiToken` | See the firmware document for the full field list |
| POST | `/api/v1/wifi` | `{ "ssid": "grow", "password": "secret" }` | Stores credentials and reconnects |
| POST | `/api/v1/simulation` | `{ "enabled": true, "ph": 6.2, "level": "low" }` | Not saved. `level` is `ok` or `low` |
| GET | `/api/v1/schedules` |  | Shelly fallback timespecs |

`GET /api/v1/status` shape:

```json
{
  "ok": true,
  "device": "demeter",
  "version": "1.0.0",
  "mode": "auto",
  "simulation": false,
  "readings": {
    "ph": { "value": 6.2, "valid": true, "reason": "ok", "volts": 1.65, "ageMs": 40 },
    "ec": { "mS": 1.4, "uS": 1400, "ppm": 700, "valid": true, "saturated": false, "reason": "ok" },
    "waterTempC": { "value": 22.0, "valid": true },
    "flowLpm": { "value": 4.2, "valid": true },
    "level": "ok"
  },
  "nutrientSensor": { "model": "SEN0244", "maxPpm": 1000, "ppmPerMs": 500, "maxEc": 2 },
  "targets": {
    "profile": "lettuce",
    "phMin": 6.0,
    "phMax": 7.0,
    "ecMin": 1.2,
    "ecMax": 1.8,
    "lightOn": "06:00",
    "lightOnMinute": 360,
    "photoperiodHours": 16
  },
  "circulation": { "desired": true, "confirmed": true, "configured": true, "host": "192.168.1.40" },
  "lights": { "desired": true, "commanded": true, "confirmed": true, "onMinute": 360, "offMinute": 1320 },
  "dosing": { "running": false, "pump": null, "mixRemainingMs": 0, "block": "", "nextNutrient": "nutrient_a" },
  "faults": []
}
```

`readings.level` is `ok` or `low`. Fault codes include `low_water`, `no_flow`, `ph_invalid`, `ec_invalid`, `temp_invalid`, `ec_high`, `ec_saturated`, `daily_limit`, `shelly_pump_unconfigured`, `shelly_lights_unconfigured`, `shelly_pump_unreachable`, `shelly_lights_unreachable`, `time_unsynced`, `pump_uncalibrated`, `ph_uncalibrated`, `tds_uncalibrated`, `startup`, and `mixing`.

Manual routes that need service mode return HTTP 409 `service_mode_required`. `low_water`, `pump_busy`, and `daily_limit` are also 409. A bad body is 400. A missing path is 404. The wrong method on a known path is 405. A wrong token is 401.

Factory profiles on the controller are lettuce (pH 6.0–7.0, EC 1.2–1.8, 16 h from 06:00) and basil (pH 5.5–6.0, EC 1.0–1.6, 16 h from 06:00). The phone keeps a wider editable catalog (spinach, sage, parsley, strawberry, tomato, and the common lettuce pH band). Applying a crop writes it with `PUT /api/v1/profiles/{name}` and `POST /api/v1/profiles/apply`, which the controller stores in NVS and restores after reboot. The catalog itself, including growth stages, lives in the phone. A stage only changes the EC numbers that get sent.

The mock treats a configured Shelly host as reachable. It does not open a connection to a plug. It also persists history in `web/mock/state.json` so the chart survives a restart. The controller persists targets, profiles, calibration, doses, Wi-Fi, and config, not the history ring.
