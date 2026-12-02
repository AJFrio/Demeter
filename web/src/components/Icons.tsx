interface IconProps {
  name: "live" | "grow" | "calibrate" | "manual" | "setup";
}

export function Icon({ name }: IconProps) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {name === "live" ? <path d="M4 15c1.6-3.2 3.2-3.2 4.8 0S12.4 18 14 15s3.2-3.2 4.8 0" /> : null}
      {name === "live" ? <circle cx="12" cy="7.5" r="2.1" /> : null}
      {name === "grow" ? <path d="M12 20V10" /> : null}
      {name === "grow" ? <path d="M12 13c-3.2-.4-5-2.4-5.6-5.2 3.2.2 5.2 2 5.6 5.2z" /> : null}
      {name === "grow" ? <path d="M12 11.5c2.6-.2 4.4-1.8 5-4.2-2.6.3-4.4 1.8-5 4.2z" /> : null}
      {name === "calibrate" ? <path d="M12 4v16" /> : null}
      {name === "calibrate" ? <path d="M7 8h10" /> : null}
      {name === "calibrate" ? <path d="M8.5 16h7" /> : null}
      {name === "calibrate" ? <circle cx="8" cy="8" r="1.4" /> : null}
      {name === "calibrate" ? <circle cx="15" cy="16" r="1.4" /> : null}
      {name === "manual" ? <path d="M8 11V7.5a1.5 1.5 0 0 1 3 0V12" /> : null}
      {name === "manual" ? <path d="M11 10.5V6.5a1.5 1.5 0 0 1 3 0V12" /> : null}
      {name === "manual" ? <path d="M14 11.2V8a1.5 1.5 0 0 1 3 0v6.2c0 3-1.8 5.3-5 5.3-2.6 0-4.4-1.2-5.4-3L5.2 14a1.4 1.4 0 0 1 2.2-1.6L8 13.5" /> : null}
      {name === "setup" ? <circle cx="12" cy="12" r="3" /> : null}
      {name === "setup" ? (
        <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" />
      ) : null}
    </svg>
  );
}
