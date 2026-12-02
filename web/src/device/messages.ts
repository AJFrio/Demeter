export function apiMessage(code: string): string {
  switch (code) {
    case "invalid_json":
      return "Request body must be a JSON object.";
    case "unauthorized":
      return "API token was missing or wrong.";
    case "not_found":
      return "No such API path.";
    case "method_not_allowed":
      return "That method is not allowed on this path.";
    case "invalid_mode":
      return "Mode must be auto or service.";
    case "invalid_pump":
      return "Pump must be ph_up, ph_down, nutrient_a, or nutrient_b.";
    case "invalid_amount":
      return "Volume, time, or setting is outside the allowed range.";
    case "invalid_calibration":
      return "Calibration value was rejected.";
    case "invalid_host":
      return "Host must be a hostname or IP with no scheme or spaces.";
    case "invalid_profile_name":
      return "Profile names use lowercase letters, digits, underscore, or hyphen.";
    case "unknown_profile":
      return "No saved profile with that name.";
    case "builtin_profile":
      return "Built-in profiles cannot be deleted.";
    case "profile_storage_full":
      return "The controller can store four custom profiles besides lettuce and basil.";
    case "not_builtin":
      return "Only lettuce and basil can be reset to the factory preset.";
    case "invalid_ph_range":
      return "pH minimum must be below the maximum, between 0 and 14.";
    case "invalid_ec_range":
      return "EC minimum must be below the maximum.";
    case "invalid_light_on":
      return "Light on time must be HH:MM.";
    case "invalid_photoperiod":
      return "Photoperiod must be from 0 to 24 hours.";
    case "ec_above_sensor_range":
      return "That EC target is above the TDS probe range of about 2.0 mS/cm.";
    case "service_mode_required":
      return "Manual actuator commands require service mode.";
    case "low_water":
      return "Reservoir water is low. Circulation and dosing are blocked.";
    case "pump_busy":
      return "Another dosing pump is already running.";
    case "daily_limit":
      return "A dosing pump has reached its daily volume limit.";
    case "pump_not_configured":
      return "That pump has no usable mL/sec rate.";
    case "circulation_unconfirmed":
      return "Circulation is not confirmed on, so dosing stays off.";
    default:
      return code;
  }
}

export function httpStatus(code: string): number {
  switch (code) {
    case "unauthorized":
      return 401;
    case "not_found":
    case "unknown_profile":
      return 404;
    case "method_not_allowed":
      return 405;
    case "service_mode_required":
    case "low_water":
    case "pump_busy":
    case "daily_limit":
    case "pump_not_configured":
    case "circulation_unconfirmed":
      return 409;
    default:
      return 400;
  }
}
