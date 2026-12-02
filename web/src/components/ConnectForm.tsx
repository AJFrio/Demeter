import { useState, type FormEvent } from "react";
import { hostLabel } from "../connection";
import { ApiError } from "../api/client";
import { useDevice } from "../context";

export function ConnectForm() {
  const device = useDevice();
  const [host, setHost] = useState(() => (device.connection.base ? hostLabel(device.connection.base) : ""));
  const [token, setToken] = useState(device.connection.token);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await device.connect(host, token);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not connect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <label className="field">
        Controller host
        <input
          value={host}
          onChange={(event) => setHost(event.target.value)}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="demeter.local"
        />
        <span className="hint">
          The controller advertises demeter.local. This phone has to be on the same Wi-Fi. Leave the host blank only when
          this page is already the controller or the development mock.
        </span>
      </label>
      <label className="field">
        API token
        <input
          value={token}
          onChange={(event) => setToken(event.target.value)}
          type="password"
          autoComplete="off"
          placeholder="Optional"
        />
        <span className="hint">Leave this empty when the controller has no token set.</span>
      </label>
      {error ? <p className="alert alert-fault">{error}</p> : null}
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? "Connecting…" : "Connect"}
      </button>
      <details>
        <summary>First-time Wi-Fi setup</summary>
        <ol className="steps">
          <li>On the phone, join the network Demeter-Setup. The password is demeter-setup.</li>
          <li>Open http://192.168.4.1, or put 192.168.4.1 in the host field above and connect.</li>
          <li>On Setup, enter the home Wi-Fi name and password. The controller joins that network and comes back as demeter.local.</li>
        </ol>
      </details>
    </form>
  );
}
