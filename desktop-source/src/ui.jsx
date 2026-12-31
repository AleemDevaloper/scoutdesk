import React, { useEffect, useRef, useState } from "react";

const iconPaths = {
  select: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  clear: "M6 6l12 12M18 6L6 18",
  delete: "M3 6h18M8 6V4h8v2m-11 0 1 15h12l1-15M10 11v6M14 11v6",
  check: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M8 12l3 3 5-6",
  key: "M21 2l-2 2m-7.5 7.5a5 5 0 1 1-7.1-7.1 5 5 0 0 1 7.1 7.1zM14 9l3 3 2-2 2 2 2-2-5-5",
  connect: "M10 13a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 3l-1.7 1.7M14 11a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 21l1.7-1.7",
};

export function Icon({ name }) {
  return (
    <svg
      className="ui-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={iconPaths[name] || iconPaths.check} />
    </svg>
  );
}

export function Button({ action, children, disabled, ...props }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        disabled={busy || disabled}
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await action();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
        {...props}
      >
        {children}
      </button>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
export function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="flex">
        <h2>{title}</h2>
        <button onClick={close} aria-label="Close" title="Close"><Icon name="clear" /></button>
      </div>
      <div className="pad">{children}</div>
    </dialog>
  );
}
export function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
