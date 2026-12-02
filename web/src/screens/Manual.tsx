import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { useDevice } from "../context";
import { PUMP_LABEL, PUMPS } from "../format";

export function Manual() {
  const device = useDevice();
  const service = device.status?.mode === "service";
  const [pump, setPump] = useState<(typeof PUMPS)[number]>("ph_up");
  const [ml, setMl] = useState("1");
  const [seconds, setSeconds] = useState("5");
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(id);
  }, [armed]);

  async function act(fn: () => Promise<void>, success: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      setMessage(success);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The controller rejected that.");
    } finally {
      setBusy(false);
    }
  }

  const circulationOn = device.status?.circulation.desired ?? false;
  const lightsOn = device.status?.lights.desired ?? false;
  const low = device.status?.readings.level === "low";

  return (
    <>
      <header className="page-head">
        <h1>Manual</h1>
        <p className="hint">Service mode pauses automatic dosing. Low water and the other interlocks still apply.</p>
      </header>
      {error ? <p className="alert alert-fault">{error}</p> : null}
      {message ? <p className="notice">{message}</p> : null}
      <section>
        <h2>Stop</h2>
        <p>Stops the dosing pump, turns circulation off, and enters service mode. Lights stay as they are.</p>
        <button
          type="button"
          className="btn btn-danger"
          disabled={!device.connected || busy}
          onClick={() => {
            if (!armed) {
              setArmed(true);
              return;
            }
            setArmed(false);
            void act(async () => {
              await device.run((client) => client.estop());
            }, "Circulation is off and dosing is stopped.");
          }}
        >
          {armed ? "Confirm stop" : "Stop dosing and circulation"}
        </button>
      </section>
      <section>
        <h2>Mode</h2>
        <div className="seg" role="group" aria-label="Controller mode">
          <button
            type="button"
            aria-pressed={device.status?.mode === "auto"}
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.setMode("auto"));
              }, "Automatic control is on.")
            }
          >
            Auto
          </button>
          <button
            type="button"
            aria-pressed={service}
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.setMode("service"));
              }, "Service mode is holding automation.")
            }
          >
            Service
          </button>
        </div>
      </section>
      <section>
        <h2>Plugs</h2>
        {!service ? <p className="hint">Switch to service mode to change the circulation pump or the lights.</p> : null}
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!service || busy || (low && !circulationOn)}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.setCirculation(!circulationOn));
              }, circulationOn ? "Circulation is off." : "Circulation is on.")
            }
          >
            {circulationOn ? "Turn circulation off" : "Turn circulation on"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!service || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.setLights(!lightsOn));
              }, lightsOn ? "Lights are off." : "Lights are on.")
            }
          >
            {lightsOn ? "Turn lights off" : "Turn lights on"}
          </button>
        </div>
        {low ? <p className="hint">The reservoir is low, so circulation cannot be turned on.</p> : null}
      </section>
      <section>
        <h2>Dose one pump</h2>
        {!service ? <p className="hint">Dosing and priming also wait for service mode.</p> : null}
        <label className="field">
          Pump
          <select value={pump} onChange={(event) => setPump(event.target.value as (typeof PUMPS)[number])} disabled={!service}>
            {PUMPS.map((id) => (
              <option key={id} value={id}>
                {PUMP_LABEL[id]}
              </option>
            ))}
          </select>
        </label>
        <div className="pair">
          <label className="field">
            Dose mL
            <input inputMode="decimal" value={ml} onChange={(event) => setMl(event.target.value)} disabled={!service} />
          </label>
          <label className="field">
            Prime seconds
            <input inputMode="numeric" value={seconds} onChange={(event) => setSeconds(event.target.value)} disabled={!service} />
          </label>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!service || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.dose(pump, Number(ml)));
              }, `Dosing ${PUMP_LABEL[pump]}.`)
            }
          >
            Dose
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            disabled={!service || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.prime(pump, Number(seconds)));
              }, `Priming ${PUMP_LABEL[pump]}.`)
            }
          >
            Prime
          </button>
        </div>
        {device.status?.dosing.running && device.status.dosing.pump ? (
          <p>
            {PUMP_LABEL[device.status.dosing.pump]} is running
            {device.status.dosing.ml ? ` (${device.status.dosing.ml.toFixed(2)} mL)` : ""}.
          </p>
        ) : null}
      </section>
    </>
  );
}
