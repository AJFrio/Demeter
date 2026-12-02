import { useEffect, useState } from "react";
import { hostLabel } from "./connection";
import { ConnectForm } from "./components/ConnectForm";
import { Icon } from "./components/Icons";
import { DeviceProvider, useDevice } from "./context";
import { Calibrate } from "./screens/Calibrate";
import { Dashboard } from "./screens/Dashboard";
import { Grow } from "./screens/Grow";
import { Manual } from "./screens/Manual";
import { Setup } from "./screens/Setup";

const TABS = [
  { id: "live", label: "Live", icon: "live" },
  { id: "grow", label: "Grow", icon: "grow" },
  { id: "calibrate", label: "Calibrate", icon: "calibrate" },
  { id: "manual", label: "Manual", icon: "manual" },
  { id: "setup", label: "Setup", icon: "setup" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function App() {
  return (
    <DeviceProvider>
      <Shell />
    </DeviceProvider>
  );
}

function Shell() {
  const device = useDevice();
  const [tab, setTab] = useState<TabId>(() => tabFromHash());
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const mode = device.status?.mode === "service" ? "Service" : device.status ? "Auto" : "";
  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="frame topbar-row">
          <a className="wordmark" href="#/live">
            Demeter
          </a>
          <p className="link-status">
            <span className={device.connected ? "presence presence-on" : "presence"} />
            {device.connected ? hostLabel(device.connection.base) : "Not connected"}
            {mode ? ` · ${mode}` : ""}
          </p>
        </div>
      </header>
      <main id="main" className="main">
        <div className="frame">
          {device.phase === "probing" ? <p>Looking for the controller…</p> : null}
          {device.phase === "ready" && device.connectionError ? <p className="alert alert-fault">{device.connectionError}</p> : null}
          {tab === "live" ? <Live /> : null}
          {tab === "grow" ? <Grow /> : null}
          {tab === "calibrate" ? <Calibrate /> : null}
          {tab === "manual" ? <Manual /> : null}
          {tab === "setup" ? <Setup /> : null}
        </div>
      </main>
      <nav className="nav" aria-label="Sections">
        <div className="frame nav-row">
          {TABS.map((item) => (
            <a key={item.id} href={`#/${item.id}`} aria-current={tab === item.id ? "page" : undefined}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </a>
          ))}
        </div>
      </nav>
    </div>
  );
}

function Live() {
  const device = useDevice();
  if (!device.status) {
    return (
      <>
        <header className="page-head">
          <h1>Reservoir</h1>
        </header>
        <ConnectForm />
      </>
    );
  }
  return (
    <Dashboard
      status={device.status}
      history={device.history}
      doses={device.doses}
      updatedAt={device.updatedAt}
      onAck={() => {
        void device.run((client) => client.ackFaults()).catch(() => undefined);
      }}
    />
  );
}

function tabFromHash(): TabId {
  const name = window.location.hash.replace(/^#\/?/, "");
  return TABS.some((tab) => tab.id === name) ? (name as TabId) : "live";
}
