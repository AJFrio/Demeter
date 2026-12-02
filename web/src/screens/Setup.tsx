import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import type { Config } from "../api/types";
import { ConnectForm } from "../components/ConnectForm";
import { useDevice } from "../context";

export function Setup() {
  const device = useDevice();
  const [config, setConfig] = useState<Config | null>(null);
  const [ssid, setSsid] = useState("");
  const [password, setPassword] = useState("");
  const [pumpHost, setPumpHost] = useState("");
  const [lightsHost, setLightsHost] = useState("");
  const [tz, setTz] = useState("0");
  const [dst, setDst] = useState("0");
  const [ppm, setPpm] = useState("500");
  const [factory, setFactory] = useState(false);
  const [token, setToken] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [daily, setDaily] = useState("50");
  const [mix, setMix] = useState("120");
  const [noFlow, setNoFlow] = useState("0.5");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!device.connected) return;
    let cancel = false;
    Promise.all([device.client.getConfig(), device.client.getCalibration()])
      .then(([body, calibration]) => {
        if (cancel) return;
        setConfig(body);
        setSsid(body.wifi.ssid);
        setPumpHost(body.shelly.pumpHost);
        setLightsHost(body.shelly.lightsHost);
        setTz(String(body.tzOffsetMinutes));
        setDst(String(body.dstOffsetMinutes));
        setPpm(String(body.ppmPerMs));
        setFactory(body.useFactoryTds);
        setMix(String(body.limits.mixLockoutSec));
        setNoFlow(String(body.limits.noFlowLpm));
        setDaily(String(calibration.pumps[0]?.dailyLimitMl ?? 50));
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [device.client, device.connected]);

  async function saveWifi(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      await device.run((client) => client.setWifi(ssid.trim(), password));
      setPassword("");
    }, "Wi-Fi saved. The controller is joining that network.");
  }

  async function saveController(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const body: Record<string, unknown> = {
        shellyPumpHost: pumpHost.trim(),
        shellyLightsHost: lightsHost.trim(),
        tzOffsetMinutes: Number(tz),
        dstOffsetMinutes: Number(dst),
        ppmPerMs: Number(ppm),
        useFactoryTds: factory,
        dailyLimitMl: Number(daily),
        mixLockoutSec: Number(mix),
        noFlowLpm: Number(noFlow),
      };
      if (clearToken) body.clearApiToken = true;
      else if (token.trim()) body.apiToken = token.trim();
      const next = await device.run((client) => client.putConfig(body));
      setConfig(next);
      setToken("");
      setClearToken(false);
    }, "Controller settings saved.");
  }

  async function run(fn: () => Promise<void>, success: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      setMessage(success);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <h1>Setup</h1>
        <p className="hint">Find the controller, give it Wi-Fi, and point it at the two Shelly plugs.</p>
      </header>
      {error ? <p className="alert alert-fault">{error}</p> : null}
      {message ? <p className="notice">{message}</p> : null}
      <section>
        <h2>Connection</h2>
        <ConnectForm />
        {device.connected ? (
          <button type="button" className="btn btn-quiet" onClick={device.forget}>
            Forget this controller
          </button>
        ) : null}
      </section>
      {device.connected ? (
        <>
          <section>
            <h2>Controller Wi-Fi</h2>
            <form onSubmit={(event) => void saveWifi(event)}>
              <label className="field">
                Network name
                <input value={ssid} onChange={(event) => setSsid(event.target.value)} autoCapitalize="none" autoCorrect="off" />
              </label>
              <label className="field">
                Password
                <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="off" />
                <span className="hint">{config?.wifi.passwordSet ? "A password is already stored. It is not shown." : "No password stored yet."}</span>
              </label>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Save Wi-Fi
              </button>
            </form>
          </section>
          <section>
            <h2>Plugs, clock, and probe scale</h2>
            <form onSubmit={(event) => void saveController(event)}>
              <label className="field">
                Circulation Shelly host
                <input value={pumpHost} onChange={(event) => setPumpHost(event.target.value)} autoCapitalize="none" placeholder="192.168.1.40" />
              </label>
              <label className="field">
                Lights Shelly host
                <input value={lightsHost} onChange={(event) => setLightsHost(event.target.value)} autoCapitalize="none" placeholder="192.168.1.41" />
                <span className="hint">Hostname or IP, with no http:// and no spaces.</span>
              </label>
              <div className="pair">
                <label className="field">
                  UTC offset, minutes
                  <input inputMode="numeric" value={tz} onChange={(event) => setTz(event.target.value)} />
                  <span className="hint">−480 is US Pacific standard.</span>
                </label>
                <label className="field">
                  Daylight, minutes
                  <input inputMode="numeric" value={dst} onChange={(event) => setDst(event.target.value)} />
                </label>
              </div>
              <label className="field">
                ppm per mS/cm
                <input inputMode="decimal" value={ppm} onChange={(event) => setPpm(event.target.value)} />
                <span className="hint">
                  500 is the SEN0244 NaCl scale, so the ceiling is about {(1000 / (Number(ppm) || 500)).toFixed(2)} mS/cm. Tomato’s published band goes to 4.0 and will not fit at 500.
                </span>
              </label>
              <label className="check">
                <input type="checkbox" checked={factory} onChange={(event) => setFactory(event.target.checked)} />
                Allow nutrient dosing on the factory TDS curve
              </label>
              <details>
                <summary>Dose and flow limits</summary>
                <label className="field">
                  Daily limit per pump, mL
                  <input inputMode="decimal" value={daily} onChange={(event) => setDaily(event.target.value)} />
                </label>
                <label className="field">
                  Mix lockout, seconds
                  <input inputMode="numeric" value={mix} onChange={(event) => setMix(event.target.value)} />
                </label>
                <label className="field">
                  No-flow threshold, L/min
                  <input inputMode="decimal" value={noFlow} onChange={(event) => setNoFlow(event.target.value)} />
                </label>
              </details>
              <label className="field">
                New API token
                <input value={token} onChange={(event) => setToken(event.target.value)} type="password" autoComplete="off" />
                <span className="hint">{config?.tokenSet ? "A token is set. Enter a new one, or clear it." : "Optional. 8–48 letters, digits, dot, underscore, or hyphen."}</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={clearToken} onChange={(event) => setClearToken(event.target.checked)} />
                Clear the API token
              </label>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Save controller settings
              </button>
            </form>
          </section>
        </>
      ) : null}
    </>
  );
}
