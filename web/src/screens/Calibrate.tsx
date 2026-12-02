import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import type { Calibration } from "../api/types";
import { useDevice } from "../context";
import { PUMP_LABEL, PUMPS } from "../format";

const BUFFERS = [
  { ph: 7, label: "7.00 buffer", hint: "Start here. Rinse the probe, then let it sit in fresh 7.00 buffer." },
  { ph: 4, label: "4.00 buffer", hint: "Rinse again, then sit the probe in 4.00 buffer." },
  { ph: 10, label: "10.01 buffer", hint: "Optional third point. Skip it if you only have two buffers." },
];

export function Calibrate() {
  const device = useDevice();
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [step, setStep] = useState(0);
  const [ppm, setPpm] = useState("707");
  const [pump, setPump] = useState<(typeof PUMPS)[number]>("ph_up");
  const [seconds, setSeconds] = useState("10");
  const [measured, setMeasured] = useState("");
  const [invert, setInvert] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!device.connected) return;
    let cancel = false;
    device.client
      .getCalibration()
      .then((body) => {
        if (!cancel) setCalibration(body);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [device.client, device.connected, device.status?.mode]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That calibration was rejected.");
    } finally {
      setBusy(false);
    }
  }

  const volts = device.status?.readings.ph.volts;
  const selected = calibration?.pumps.find((item) => item.pump === pump);
  const mlPerSec = Number(measured) / Number(seconds);

  return (
    <>
      <header className="page-head">
        <h1>Calibration</h1>
        <p className="hint">pH buffers, a TDS reference, and one mL per second for each pump.</p>
      </header>
      {device.status?.mode !== "service" ? (
        <div className="notice">
          <p>Put the controller in service mode so it does not dose while the probe is in a buffer.</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.setMode("service"));
                setMessage("Service mode is on.");
              })
            }
          >
            Enter service mode
          </button>
        </div>
      ) : null}
      {error ? <p className="alert alert-fault">{error}</p> : null}
      {message ? <p className="notice">{message}</p> : null}

      <section>
        <h2>pH probe</h2>
        <p>
          {calibration?.ph.calibrated
            ? `${calibration.ph.points.length} points saved. Automatic pH dosing can run.`
            : "Two points are required before automatic pH dosing."}
        </p>
        {calibration && calibration.ph.points.length > 0 ? (
          <ul className="log">
            {calibration.ph.points.map((point) => (
              <li key={point.ph}>
                <span>pH {point.ph.toFixed(2)}</span>
                <span>{point.volts.toFixed(3)} V</span>
                <span className="hint">{point.tempC.toFixed(1)} °C</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="hint">
          Live probe voltage: {volts == null ? "—" : `${volts.toFixed(3)} V`}. A reading near 0 V will be rejected.
        </p>
        <h3>{BUFFERS[step].label}</h3>
        <p>{BUFFERS[step].hint}</p>
        <div className="actions">
          <button type="button" className="btn btn-quiet" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>
            Back
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                const next = await device.run((client) => client.calibratePh(BUFFERS[step].ph));
                setCalibration(next);
                setMessage(`Captured pH ${BUFFERS[step].ph.toFixed(2)}.`);
                if (step < BUFFERS.length - 1) setStep(step + 1);
              })
            }
          >
            Capture this buffer
          </button>
          <button type="button" className="btn btn-quiet" disabled={step === BUFFERS.length - 1} onClick={() => setStep((value) => value + 1)}>
            Next
          </button>
        </div>
        <button
          type="button"
          className="btn btn-quiet"
          disabled={!device.connected || busy}
          onClick={() =>
            void act(async () => {
              const next = await device.run((client) => client.clearPh());
              setCalibration(next);
              setStep(0);
              setMessage("pH calibration cleared.");
            })
          }
        >
          Clear pH points
        </button>
      </section>

      <section>
        <h2>TDS scale</h2>
        <p className="hint">
          {calibration?.tds.calibrated
            ? `Saved. Scale is ${calibration.tds.scale.toFixed(3)}.`
            : "Nutrient dosing stays off until this one-point scale is saved, or you accept the factory curve in Setup."}
        </p>
        <label className="field">
          Reference solution, ppm
          <input inputMode="decimal" value={ppm} onChange={(event) => setPpm(event.target.value)} />
        </label>
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                const next = await device.run((client) => client.calibrateTds(Number(ppm)));
                setCalibration(next);
                setMessage(`TDS scale saved against ${ppm} ppm.`);
              })
            }
          >
            Capture TDS
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                const next = await device.run((client) => client.clearTds());
                setCalibration(next);
                setMessage("TDS calibration cleared.");
              })
            }
          >
            Clear TDS
          </button>
        </div>
      </section>

      <section>
        <h2>Dosing pumps</h2>
        <ol className="steps">
          <li>Stay in service mode. Put the pump outlet in the graduated cylinder.</li>
          <li>Prime for a known number of seconds.</li>
          <li>Read the milliliters you caught and save. The rate is milliliters divided by seconds.</li>
        </ol>
        <label className="field">
          Pump
          <select
            value={pump}
            onChange={(event) => {
              const next = event.target.value as (typeof PUMPS)[number];
              setPump(next);
              setInvert(calibration?.pumps.find((item) => item.pump === next)?.invert ?? false);
            }}
          >
            {PUMPS.map((id) => (
              <option key={id} value={id}>
                {PUMP_LABEL[id]}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          {selected?.calibrated
            ? `Current rate ${selected.mlPerSec.toFixed(2)} mL/s${selected.invert ? ", reversed" : ""}.`
            : "This pump is still on the default 1 mL/s until you measure it. Automatic dosing waits for a real measurement."}
        </p>
        <div className="pair">
          <label className="field">
            Prime seconds
            <input inputMode="numeric" value={seconds} onChange={(event) => setSeconds(event.target.value)} />
          </label>
          <label className="field">
            Measured mL
            <input inputMode="decimal" value={measured} onChange={(event) => setMeasured(event.target.value)} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={invert} onChange={(event) => setInvert(event.target.checked)} />
          Tube runs the other way
        </label>
        {Number.isFinite(mlPerSec) && Number(seconds) > 0 && measured ? <p>Rate {mlPerSec.toFixed(2)} mL/s.</p> : null}
        <div className="actions">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={!device.connected || busy}
            onClick={() =>
              void act(async () => {
                await device.run((client) => client.prime(pump, Number(seconds)));
                setMessage(`Primed ${PUMP_LABEL[pump]} for ${seconds} seconds.`);
              })
            }
          >
            Prime into the cylinder
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!device.connected || busy || !(mlPerSec > 0)}
            onClick={() =>
              void act(async () => {
                const next = await device.run((client) => client.calibratePump(pump, mlPerSec, invert));
                setCalibration(next);
                setMessage(`${PUMP_LABEL[pump]} saved at ${mlPerSec.toFixed(2)} mL/s.`);
              })
            }
          >
            Save pump rate
          </button>
        </div>
      </section>
    </>
  );
}
