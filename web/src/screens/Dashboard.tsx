import { useEffect, useState } from "react";
import type { DoseEvent, HistorySample, Status } from "../api/types";
import { alertsFromStatus, splitAlerts, type Alert } from "../alerts";
import { BandChart } from "../components/Chart";
import { formatAgo, formatClock, formatDuration, formatEc, formatFlow, formatMl, formatPh, formatPpm, formatTemp, formatWhen, PUMP_LABEL } from "../format";
import { nextLightChange } from "../light";

export function Dashboard({
  status,
  history,
  doses,
  updatedAt,
  now,
  onAck,
}: {
  status: Status;
  history: HistorySample[];
  doses: DoseEvent[];
  updatedAt: number | null;
  now?: number;
  onAck: () => void;
}) {
  const [tick, setTick] = useState(now ?? Date.now());
  useEffect(() => {
    if (now != null) return;
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [now]);
  const current = now ?? tick;
  const alerts = splitAlerts(alertsFromStatus(status));
  const ph = band(status.readings.ph.value, status.readings.ph.valid, status.targets.phMin, status.targets.phMax);
  const ec = band(status.readings.ec.mS, status.readings.ec.valid, status.targets.ecMin, status.targets.ecMax);
  return (
    <>
      <header className="page-head">
        <h1>Reservoir</h1>
        <p className="hint">{updatedAt ? formatAgo(updatedAt, current) : "Waiting for a reading"}</p>
      </header>
      {alerts.blocking.length > 0 ? (
        <section aria-label="Alerts">
          {alerts.blocking.map((alert) => (
            <AlertBlock key={alert.id} alert={alert} onAck={onAck} />
          ))}
        </section>
      ) : null}
      <section className="reservoir" aria-labelledby="readings-title">
        <h2 id="readings-title" className="visually-hidden">
          Readings
        </h2>
        <dl className="metrics">
          <div className="metric">
            <dt>pH</dt>
            <dd>
              <span className="metric-value">{status.readings.ph.valid ? formatPh(status.readings.ph.value) : "—"}</span>
              <span className={`metric-state ${ph.tone}`}>{ph.label}</span>
            </dd>
            <p className="metric-note">
              Target {formatPh(status.targets.phMin)}–{formatPh(status.targets.phMax)}
            </p>
          </div>
          <div className="metric">
            <dt>EC</dt>
            <dd>
              <span className="metric-value">
                {status.readings.ec.valid ? formatEc(status.readings.ec.mS) : "—"}
                <span className="unit">mS/cm</span>
              </span>
              <span className={`metric-state ${ec.tone}`}>{ec.label}</span>
            </dd>
            <p className="metric-note">
              {status.readings.ec.valid ? `${formatPpm(status.readings.ec.ppm)} ppm · ` : ""}
              Target {formatEc(status.targets.ecMin)}–{formatEc(status.targets.ecMax)} · profile {status.targets.profile}
            </p>
          </div>
          <div className="metric metric-support">
            <dt>Water</dt>
            <dd>
              <span className="metric-value">
                {status.readings.waterTempC.valid ? formatTemp(status.readings.waterTempC.value) : "—"}
                <span className="unit">°C</span>
              </span>
              <span className={`metric-state ${status.readings.waterTempC.valid ? "state-idle" : "state-bad"}`}>
                {status.readings.waterTempC.valid ? "Live" : "No reading"}
              </span>
            </dd>
          </div>
          <div className="metric metric-support">
            <dt>Flow</dt>
            <dd>
              <span className="metric-value">
                {status.readings.flowLpm.valid ? formatFlow(status.readings.flowLpm.value) : "—"}
                <span className="unit">L/min</span>
              </span>
              <span className={`metric-state ${status.circulation.confirmed ? "state-ok" : "state-idle"}`}>
                {status.circulation.confirmed ? "Moving" : "Plug off"}
              </span>
            </dd>
            <p className="metric-note">{circulationSentence(status)}</p>
          </div>
          <div className="metric metric-support">
            <dt>Level</dt>
            <dd>
              <span className="metric-value">{status.readings.level === "low" ? "Low" : "Ok"}</span>
              <span className={`metric-state ${status.readings.level === "low" ? "state-bad" : "state-ok"}`}>
                {status.readings.level === "low" ? "Interlocked" : "Above the float"}
              </span>
            </dd>
          </div>
        </dl>
      </section>
      <section>
        <h2>Lights</h2>
        <p>{lightSentence(status)}</p>
        {status.dosing.running && status.dosing.pump ? (
          <p>
            {PUMP_LABEL[status.dosing.pump]} is dosing {formatMl(status.dosing.ml ?? 0)} mL.
          </p>
        ) : null}
      </section>
      {alerts.setup.length > 0 ? (
        <section>
          <h2>Still to set up</h2>
          {alerts.setup.map((alert) => (
            <AlertBlock key={alert.id} alert={alert} onAck={onAck} />
          ))}
        </section>
      ) : null}
      <section>
        <h2>History</h2>
        <BandChart
          label="pH"
          unit="last hour"
          bandMin={status.targets.phMin}
          bandMax={status.targets.phMax}
          points={history.map((sample) => ({ value: sample.ph, valid: sample.phValid }))}
        />
        <BandChart
          label="EC"
          unit="mS/cm"
          bandMin={status.targets.ecMin}
          bandMax={status.targets.ecMax}
          points={history.map((sample) => ({ value: sample.ecMs, valid: sample.ecValid }))}
        />
      </section>
      <section>
        <h2>Recent doses</h2>
        {doses.length === 0 ? <p className="hint">No doses yet.</p> : null}
        <ul className="log">
          {[...doses].reverse().map((dose, index) => (
            <li key={`${dose.unix}-${dose.pump}-${index}`}>
              <span>{PUMP_LABEL[dose.pump]}</span>
              <span>{formatMl(dose.ml)} mL</span>
              <span className="hint">
                {formatWhen(dose.unix)}
                {dose.manual ? " · manual" : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function AlertBlock({ alert, onAck }: { alert: Alert; onAck: () => void }) {
  return (
    <div className={alert.tone === "fault" ? "alert alert-fault" : "alert alert-warn"}>
      <p className="alert-title">{alert.title}</p>
      <p>{alert.detail}</p>
      {alert.ack ? (
        <button type="button" className="btn" onClick={onAck}>
          Clear no-flow latch
        </button>
      ) : null}
    </div>
  );
}

function band(value: number, valid: boolean, min: number, max: number): { label: string; tone: string } {
  if (!valid) return { label: "No reading", tone: "state-idle" };
  if (value < min) return { label: "Low", tone: "state-warn" };
  if (value > max) return { label: "High", tone: "state-bad" };
  return { label: "In range", tone: "state-ok" };
}

function circulationSentence(status: Status): string {
  if (!status.circulation.configured) return "No circulation plug host yet.";
  if (status.readings.level === "low") return "Circulation is held off because the reservoir is low.";
  if (status.circulation.confirmed) return "Circulation is running.";
  if (status.circulation.desired) return "Circulation is requested, but the plug has not confirmed.";
  return "Circulation is off.";
}

function lightSentence(status: Status): string {
  if (!status.lights.configured) return "No light plug host yet.";
  if (!status.time.synced) return "Clock is not synced, so the schedule stays on the plug.";
  const change = nextLightChange(status.time.minuteOfDay, status.lights.onMinute, status.lights.photoperiodHours);
  if (change.state === "always-on") return "Lights stay on for this 24 hour photoperiod.";
  if (change.state === "always-off") return "Lights stay off. The photoperiod is 0 hours.";
  const when = formatClock(change.atMinute ?? 0);
  const wait = formatDuration(change.inMinutes ?? 0);
  if (status.lights.desired && !status.lights.confirmed) {
    return `Lights should be on until ${when}, but the plug has not confirmed.`;
  }
  if (change.state === "on") return `Lights are on until ${when}, in ${wait}.`;
  return `Lights are off. They come on at ${when}, in ${wait}.`;
}
