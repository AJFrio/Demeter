import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { ApiError } from "../api/client";
import type { ProfileRecord, TargetInput } from "../api/types";
import { useDevice } from "../context";
import { formatPpm, formatRange } from "../format";
import { planEc, rangeProblems, type EcPlanOk } from "../plan";
import { loadPresets, phLabel, presetProblems, savePresets, startingPreset, type CropPreset } from "../presets";
import { STAGES, stageBand, type Stage } from "../stages";

interface FormState {
  profile: string;
  phMin: string;
  phMax: string;
  ecMin: string;
  ecMax: string;
  lightOn: string;
  photoperiodHours: string;
}

export function Grow() {
  const device = useDevice();
  const [presets, setPresets] = useState<CropPreset[]>(() => loadPresets());
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [stage, setStage] = useState<Stage>("vegetative");
  const [baseEc, setBaseEc] = useState<{ min: number; max: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<CropPreset | null>(null);
  const [pending, setPending] = useState<{ name: string; plan: EcPlanOk; kind: "apply" | "send" } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ppm = device.status?.nutrientSensor.ppmPerMs ?? 500;
  const ceiling = device.status?.nutrientSensor.maxEc ?? 2;
  const activeName = presets.find((preset) => preset.name === device.status?.targets.profile);
  const signature = useMemo(() => {
    const targets = device.status?.targets;
    if (!targets) return "";
    return [
      targets.profile,
      targets.phMin,
      targets.phMax,
      targets.ecMin,
      targets.ecMax,
      targets.lightOn,
      targets.photoperiodHours,
      activeName?.ecMin,
      activeName?.ecMax,
    ].join("|");
  }, [device.status, activeName?.ecMin, activeName?.ecMax]);

  useEffect(() => {
    if (!signature || dirty || !device.status) return;
    const targets = device.status.targets;
    const preset = presets.find((item) => item.name === targets.profile);
    setBaseEc(preset ? { min: preset.ecMin, max: preset.ecMax } : { min: targets.ecMin, max: targets.ecMax });
    setStage("vegetative");
    setForm({
      profile: targets.profile,
      phMin: String(targets.phMin),
      phMax: String(targets.phMax),
      ecMin: String(targets.ecMin),
      ecMax: String(targets.ecMax),
      lightOn: targets.lightOn,
      photoperiodHours: String(targets.photoperiodHours),
    });
  }, [signature, dirty, device.status, presets]);

  useEffect(() => {
    if (!device.connected) return;
    let cancel = false;
    device.client
      .getProfiles()
      .then((body) => {
        if (!cancel) setProfiles(body.profiles);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [device.client, device.connected, device.status?.targets.profile, device.status?.targets.ecMax]);

  function edit(preset: CropPreset) {
    setEditing(preset.name);
    setDraft({ ...preset });
    setError(null);
    setPending(null);
  }

  async function applyPreset(preset: CropPreset, plan: EcPlanOk) {
    setBusy(true);
    setError(null);
    setMessage(null);
    const body = targetBody(preset, plan);
    try {
      try {
        await device.run((client) => client.putProfile(preset.name, body));
        await device.run((client) => client.applyProfile(preset.name));
      } catch (err) {
        if (err instanceof ApiError && err.code === "profile_storage_full") {
          await device.run((client) => client.putTargets({ ...body, profile: preset.name }));
          setMessage(`Running ${preset.label}. The controller's custom profile memory is full, so only the active targets were saved.`);
          setPending(null);
          setDirty(false);
          return;
        }
        throw err;
      }
      setDirty(false);
      setPending(null);
      setMessage(
        plan.clamped
          ? `${preset.label} is running at EC ${plan.ecMin.toFixed(2)}–${plan.ecMax.toFixed(2)}. ${plan.detail}`
          : `${preset.label} is running on the controller.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not apply that crop.");
    } finally {
      setBusy(false);
    }
  }

  function requestApply(preset: CropPreset) {
    if (!device.connected || !device.status) {
      setError("Connect to the controller before applying a crop.");
      return;
    }
    const problem = presetProblems(preset);
    if (problem) {
      setError(problem);
      return;
    }
    const plan = planEc(preset.ecMin, preset.ecMax, device.status.nutrientSensor.maxEc);
    if (!plan.ok) {
      setError(plan.detail);
      return;
    }
    if (plan.clamped) {
      setPending({ name: preset.name, plan, kind: "apply" });
      setError(null);
      return;
    }
    void applyPreset(preset, plan);
  }

  async function send(plan: EcPlanOk) {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      await device.run((client) =>
        client.putTargets({
          profile: form.profile || "custom",
          phMin: Number(form.phMin),
          phMax: Number(form.phMax),
          ecMin: plan.ecMin,
          ecMax: plan.ecMax,
          lightOn: form.lightOn,
          photoperiodHours: Number(form.photoperiodHours),
        }),
      );
      setDirty(false);
      setPending(null);
      setMessage(plan.clamped ? `Sent. ${plan.detail}` : "Targets saved on the controller.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send those targets.");
    } finally {
      setBusy(false);
    }
  }

  function requestSend() {
    if (!form || !device.status) return;
    const parsed = {
      phMin: Number(form.phMin),
      phMax: Number(form.phMax),
      ecMin: Number(form.ecMin),
      ecMax: Number(form.ecMax),
      lightOn: form.lightOn,
      photoperiodHours: Number(form.photoperiodHours),
    };
    if (Object.values(parsed).some((value) => typeof value === "number" && Number.isNaN(value))) {
      setError("Enter numbers for pH, EC, and hours.");
      return;
    }
    const problem = rangeProblems(parsed);
    if (problem) {
      setError(problem);
      return;
    }
    const plan = planEc(parsed.ecMin, parsed.ecMax, device.status.nutrientSensor.maxEc);
    if (!plan.ok) {
      setError(plan.detail);
      return;
    }
    if (plan.clamped) {
      setPending({ name: form.profile, plan, kind: "send" });
      return;
    }
    void send(plan);
  }

  function chooseStage(next: Stage) {
    if (!form || !baseEc) return;
    const band = stageBand(baseEc.min, baseEc.max, next);
    setStage(next);
    setForm({ ...form, ecMin: String(band.ecMin), ecMax: String(band.ecMax) });
    setDirty(true);
  }

  function saveDraft() {
    if (!draft) return;
    const problem = presetProblems(draft);
    if (problem) {
      setError(problem);
      return;
    }
    const next = presets.map((preset) => (preset.name === draft.name ? draft : preset));
    setPresets(next);
    savePresets(next);
    setEditing(null);
    setMessage(`${draft.label} is saved on this phone. Apply it to send the band to the controller.`);
    setError(null);
  }

  return (
    <>
      <header className="page-head">
        <h1>Grow</h1>
        <p className="hint">pH, nutrient strength, and the light cycle. Crop bands stay editable on this phone.</p>
      </header>
      {error ? <p className="alert alert-fault">{error}</p> : null}
      {message ? <p className="notice">{message}</p> : null}
      <section>
        <h2>Targets</h2>
        {form ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              requestSend();
            }}
          >
            <div className="seg" role="group" aria-label="Growth stage">
              {STAGES.map((item) => (
                <button key={item.id} type="button" aria-pressed={stage === item.id} onClick={() => chooseStage(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
            <p className="hint">Stages step the EC band up. Vegetative uses the full crop range. Send to make it active.</p>
            <div className="pair">
              <label className="field">
                pH min
                <input inputMode="decimal" value={form.phMin} onChange={(event) => patch(setForm, setDirty, { phMin: event.target.value })} />
              </label>
              <label className="field">
                pH max
                <input inputMode="decimal" value={form.phMax} onChange={(event) => patch(setForm, setDirty, { phMax: event.target.value })} />
              </label>
            </div>
            <div className="pair">
              <label className="field">
                EC min
                <input inputMode="decimal" value={form.ecMin} onChange={(event) => patch(setForm, setDirty, { ecMin: event.target.value })} />
              </label>
              <label className="field">
                EC max
                <input inputMode="decimal" value={form.ecMax} onChange={(event) => patch(setForm, setDirty, { ecMax: event.target.value })} />
              </label>
            </div>
            <p className="hint">
              {ppmText(form.ecMin, form.ecMax, ppm)} Probe ceiling {ceiling.toFixed(2)} mS/cm on the {device.status?.nutrientSensor.model ?? "SEN0244"}.
            </p>
            <div className="pair">
              <label className="field">
                Lights on
                <input type="time" value={form.lightOn.slice(0, 5)} onChange={(event) => patch(setForm, setDirty, { lightOn: event.target.value })} />
              </label>
              <label className="field">
                Hours on
                <input
                  inputMode="decimal"
                  value={form.photoperiodHours}
                  onChange={(event) => patch(setForm, setDirty, { photoperiodHours: event.target.value })}
                />
              </label>
            </div>
            <button className="btn btn-primary" type="submit" disabled={!device.connected || busy}>
              Send to controller
            </button>
          </form>
        ) : (
          <p className="hint">Connect to see the targets stored on the controller. The crop list below is already editable.</p>
        )}
        {pending?.kind === "send" ? (
          <div className="notice">
            <p>{pending.plan.detail}</p>
            <div className="actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void send(pending.plan)}>
                Send the capped band
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </section>
      <section>
        <h2>Crops</h2>
        <ul className="crops">
          {presets.map((preset) => (
            <li key={preset.name}>
              <h3>
                {preset.label}
                {device.status?.targets.profile === preset.name ? <span className="pill">Running</span> : null}
              </h3>
              <p>
                EC {formatRange(preset.ecMin, preset.ecMax)} · pH {phLabel(preset)} · {preset.lightHoursMin}–{preset.lightHoursMax} h
              </p>
              {preset.note ? <p className="hint">{preset.note}</p> : null}
              <div className="actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => requestApply(preset)}>
                  Apply
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => edit(preset)}>
                  Edit
                </button>
              </div>
              {pending?.kind === "apply" && pending.name === preset.name ? (
                <div className="notice">
                  <p>{pending.plan.detail}</p>
                  <div className="actions">
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void applyPreset(preset, pending.plan)}>
                      Apply the capped band
                    </button>
                    <button type="button" className="btn btn-quiet" onClick={() => setPending(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
              {editing === preset.name && draft ? (
                <div className="editor">
                  <div className="pair">
                    <label className="field">
                      pH min
                      <input inputMode="decimal" value={draft.phMin} onChange={(event) => setDraft({ ...draft, phMin: Number(event.target.value) })} />
                    </label>
                    <label className="field">
                      pH max
                      <input inputMode="decimal" value={draft.phMax} onChange={(event) => setDraft({ ...draft, phMax: Number(event.target.value) })} />
                    </label>
                  </div>
                  <div className="pair">
                    <label className="field">
                      EC min
                      <input inputMode="decimal" value={draft.ecMin} onChange={(event) => setDraft({ ...draft, ecMin: Number(event.target.value) })} />
                    </label>
                    <label className="field">
                      EC max
                      <input inputMode="decimal" value={draft.ecMax} onChange={(event) => setDraft({ ...draft, ecMax: Number(event.target.value) })} />
                    </label>
                  </div>
                  <div className="pair">
                    <label className="field">
                      Light hours from
                      <input
                        inputMode="decimal"
                        value={draft.lightHoursMin}
                        onChange={(event) => setDraft({ ...draft, lightHoursMin: Number(event.target.value) })}
                      />
                    </label>
                    <label className="field">
                      Light hours to
                      <input
                        inputMode="decimal"
                        value={draft.lightHoursMax}
                        onChange={(event) => setDraft({ ...draft, lightHoursMax: Number(event.target.value) })}
                      />
                    </label>
                  </div>
                  <label className="field">
                    Hours to send
                    <input
                      inputMode="decimal"
                      value={draft.photoperiodHours}
                      onChange={(event) => setDraft({ ...draft, photoperiodHours: Number(event.target.value) })}
                    />
                  </label>
                  <div className="actions">
                    <button type="button" className="btn btn-primary" onClick={saveDraft}>
                      Save preset
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiet"
                      onClick={() => {
                        const fresh = startingPreset(preset.name);
                        if (!fresh) return;
                        const next = presets.map((item) => (item.name === preset.name ? fresh : item));
                        setPresets(next);
                        savePresets(next);
                        setDraft(fresh);
                        setMessage(`${preset.label} is back to the starting band on this phone.`);
                      }}
                    >
                      Reset starting values
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="hint">
          EC and pH defaults follow the Oklahoma State University extension guide. Photoperiods follow the neoKesan lighting guide.
          Sources differ, so treat these as a starting point.
        </p>
      </section>
      {profiles.length > 0 ? (
        <section>
          <h2>On the controller</h2>
          <ul className="log">
            {profiles.map((profile) => (
              <li key={profile.name}>
                <span>
                  {profile.name}
                  {profile.builtin ? " · built in" : ""}
                  {profile.overridden ? " · edited" : ""}
                </span>
                <span>
                  EC {formatRange(profile.ecMin, profile.ecMax)} · pH {formatRange(profile.phMin, profile.phMax)}
                </span>
                <span className="actions">
                  <button
                    type="button"
                    className="btn btn-quiet"
                    disabled={busy}
                    onClick={() =>
                      void device
                        .run((client) => client.applyProfile(profile.name))
                        .then(() => setMessage(`Applied ${profile.name} from the controller.`))
                        .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Could not apply that profile."))
                    }
                  >
                    Apply
                  </button>
                  {profile.builtin && profile.overridden ? (
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={busy}
                      onClick={() =>
                        void device
                          .run(async (client) => {
                            await client.resetProfile(profile.name);
                            await client.applyProfile(profile.name);
                          })
                          .then(() => setMessage(`Restored the factory ${profile.name} values.`))
                          .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Could not restore that preset."))
                      }
                    >
                      Factory
                    </button>
                  ) : null}
                  {!profile.builtin ? (
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={busy}
                      onClick={() =>
                        void device
                          .run((client) => client.deleteProfile(profile.name))
                          .then(() => {
                            setProfiles((current) => current.filter((item) => item.name !== profile.name));
                            setMessage(`Removed ${profile.name} from the controller.`);
                          })
                          .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Could not remove that profile."))
                      }
                    >
                      Remove
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function targetBody(preset: CropPreset, plan: EcPlanOk): TargetInput {
  return {
    phMin: preset.phMin,
    phMax: preset.phMax,
    ecMin: plan.ecMin,
    ecMax: plan.ecMax,
    lightOn: preset.lightOn,
    photoperiodHours: preset.photoperiodHours,
  };
}

function ppmText(min: string, max: string, ppmPerMs: number): string {
  const low = Number(min);
  const high = Number(max);
  if (!Number.isFinite(low) || !Number.isFinite(high)) return "";
  return `${formatPpm(low * ppmPerMs)}–${formatPpm(high * ppmPerMs)} ppm. `;
}

function patch(setForm: Dispatch<SetStateAction<FormState | null>>, setDirty: (value: boolean) => void, partial: Partial<FormState>) {
  setDirty(true);
  setForm((current) => (current ? { ...current, ...partial } : current));
}
