import React from "react";
import { DISPLAY_VERSION } from "../version";

const ERROR_CONFIG = {
  crash: {
    code: "UI ERROR",
    title: "Something went wrong in this view",
    description:
      "Scoutdesk caught an unexpected rendering error so your data and background WhatsApp worker stay safe.",
    tone: "danger",
  },
  offline: {
    code: "OFFLINE · 503",
    title: "Unable to reach local workspace",
    description:
      "The local Scoutdesk backend is temporarily unavailable. Check that the desktop worker is running and retry.",
    tone: "warning",
  },
  restricted: {
    code: "ACCESS RESTRICTED · 403",
    title: "Permission required",
    description:
      "Your account does not have access to this module. Ask your workspace owner to grant permission in Users & access.",
    tone: "violet",
  },
  notfound: {
    code: "NOT FOUND · 404",
    title: "Page unavailable",
    description:
      "The section you requested could not be displayed. Return to the Sales Overview to continue.",
    tone: "blue",
  },
};

export function ErrorPage({
  kind = "crash",
  title,
  description,
  code,
  onRetry,
  onHome,
}) {
  const preset = ERROR_CONFIG[kind] || ERROR_CONFIG.crash;
  return (
    <section
      className={"sd-error-page sd-error-" + preset.tone}
      role="alert"
      aria-live="assertive"
    >
      <div className="sd-error-icon" aria-hidden="true">
        {kind === "restricted" ? (
          <svg
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        ) : (
          <svg
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <path d="M12 9v4M12 17h.01" />
          </svg>
        )}
      </div>
      <span className="sd-error-code">{code || preset.code}</span>
      <h1>{title || preset.title}</h1>
      <p>{description || preset.description}</p>
      <div className="sd-error-actions">
        {onRetry && (
          <button type="button" className="dark" onClick={onRetry}>
            Retry
          </button>
        )}
        {onHome && (
          <button type="button" onClick={onHome}>
            Go to Overview
          </button>
        )}
        {!onRetry && !onHome && (
          <button
            type="button"
            className="dark"
            onClick={() => window.location.reload()}
          >
            Reload workspace
          </button>
        )}
      </div>
    </section>
  );
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <main className="sd-error-shell">
          <ErrorPage
            kind="crash"
            onRetry={() => this.setState({ error: null })}
            onHome={() => {
              this.setState({ error: null });
              if (this.props.onReset) this.props.onReset();
            }}
          />
        </main>
      );
    }
    return this.props.children;
  }
}

export function BootLoader({ message = "Preparing your sales workspace…" }) {
  return (
    <div className="sd-boot-screen" role="status" aria-live="polite">
      <div className="sd-boot-card">
        <div className="sd-boot-badge">
          <i aria-hidden="true" /> Enterprise AI Workspace
        </div>
        <div className="sd-boot-orbit">
          <img src="/mark.svg" alt="Scoutdesk" width="48" height="48" />
        </div>
        <h1>Scoutdesk</h1>
        <p>{message}</p>
        <div className="sd-boot-bar">
          <span />
        </div>
        <small>Version {DISPLAY_VERSION} · Local Secure Mode</small>
      </div>
    </div>
  );
}
