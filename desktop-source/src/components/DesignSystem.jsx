import React from "react";

/**
 * Translucent glass surface card with optional subtle accent border.
 */
export function GlassCard({
  children,
  className = "",
  accent = "",
  as: Tag = "section",
  ...props
}) {
  return (
    <Tag
      className={
        "sd-glass card" +
        (accent ? " sd-accent-" + accent : "") +
        (className ? " " + className : "")
      }
      {...props}
    >
      {children}
    </Tag>
  );
}

/**
 * Primary electric-blue to violet gradient action button.
 */
export function GradientButton({
  children,
  className = "",
  variant = "primary",
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      className={
        "sd-btn sd-btn-" + variant + (className ? " " + className : "")
      }
      {...props}
    >
      {children}
    </button>
  );
}

const STATUS_TONES = {
  idle: "neutral",
  listening: "cyan",
  connected: "success",
  reading: "blue",
  thinking: "violet",
  typing: "blue",
  verifying: "violet",
  sending: "cyan",
  paused: "warning",
  waiting: "warning",
  offline: "neutral",
  "human required": "danger",
  error: "danger",
};

/**
 * Animated semantic status pill.
 * Supports Idle, Listening, Reading, Thinking, Typing, Verifying, Sending, Paused, Human Required.
 */
export function StatusIndicator({ label, state, pulse = false, className = "" }) {
  const key = String(state || label || "idle")
    .trim()
    .toLowerCase();
  const tone = STATUS_TONES[key] || "neutral";
  const isLive =
    pulse ||
    [
      "listening",
      "reading",
      "thinking",
      "typing",
      "verifying",
      "sending",
    ].includes(key);
  return (
    <span
      className={
        "sd-status sd-status-" +
        tone +
        (isLive ? " is-live" : "") +
        (className ? " " + className : "")
      }
      role="status"
    >
      <span className="sd-status-dot" aria-hidden="true" />
      <span>{label || state || "Idle"}</span>
    </span>
  );
}

/**
 * Derive a clear UI state label for the AI Live Workspace from real worker status & agent telemetry.
 */
export function deriveAgentState(state = {}, agent = null, heldCount = 0) {
  if (state.warning && /human|hold|takeover|review/i.test(String(state.warning)))
    return "Human Required";
  const step = String(agent?.step || "").toLowerCase();
  if (agent?.working || step) {
    if (/human|handover|hold|escalat/.test(step)) return "Human Required";
    if (/send|sent|dispatch|submit/.test(step)) return "Sending";
    if (/verif|confirm|check.*vision|screenshot.*match|reconcil/.test(step))
      return "Verifying";
    if (/typ|draft|compos|enter.*message/.test(step)) return "Typing";
    if (/think|plan|generat|model|reply|decid/.test(step)) return "Thinking";
    if (/read|inspect|open.*chat|scan|analyz/.test(step)) return "Reading";
    if (agent?.working) return "Thinking";
  }
  if (state.listening) return "Listening";
  if (state.armed && !state.ready) return "Waiting";
  if (state.ready && !state.listening && !state.armed && !state.campaign)
    return "Paused";
  if (heldCount > 0 && !state.listening && state.armed) return "Human Required";
  return "Idle";
}

/**
 * Enterprise analytics KPI card.
 */
export function MetricCard({
  label,
  value,
  hint,
  icon,
  tone = "blue",
  onClick,
  className = "",
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={
        "sd-metric sd-metric-" +
        tone +
        (onClick ? " is-interactive" : "") +
        (className ? " " + className : "")
      }
    >
      <div className="sd-metric-top">
        <span className="sd-metric-label">{label}</span>
        {icon && (
          <span className="sd-metric-icon" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <strong className="sd-metric-value">{value}</strong>
      {hint && <span className="sd-metric-hint">{hint}</span>}
    </Tag>
  );
}

/**
 * Deterministic gradient customer/user avatar using initials.
 */
export function CustomerAvatar({ name = "?", size = "md", className = "" }) {
  const safe = String(name || "?").trim() || "?";
  const initials = safe
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
  const tone = safe.charCodeAt(0) % 5;
  return (
    <span
      className={
        "sd-avatar sd-avatar-" +
        size +
        " sd-avatar-t" +
        tone +
        (className ? " " + className : "")
      }
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

/**
 * Clean empty-state callout.
 */
export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="sd-empty">
      {icon && (
        <div className="sd-empty-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

/**
 * Subtle shimmer loading skeleton.
 */
export function LoadingSkeleton({ rows = 3, height = 18 }) {
  return (
    <div className="sd-skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="sd-skeleton-bar"
          style={{ height, width: i === rows - 1 ? "64%" : "100%" }}
        />
      ))}
    </div>
  );
}

/**
 * Structured live activity timeline.
 */
export function ActivityTimeline({ items = [], emptyText = "No activity yet." }) {
  if (!items.length) {
    return <p className="sd-muted-copy">{emptyText}</p>;
  }
  return (
    <ol className="sd-timeline">
      {items.map((item, i) => (
        <li
          key={item.id || i}
          className="sd-timeline-item"
          data-kind={item.kind || "info"}
        >
          <span className="sd-timeline-dot" aria-hidden="true" />
          <div className="sd-timeline-body">
            <span className="sd-timeline-text">
              {item.label || item.entry || String(item)}
            </span>
            {item.at && (
              <time dateTime={new Date(item.at).toISOString()}>
                {new Date(item.at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </time>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Toast notification banner.
 */
export function NotificationToast({ message, tone = "info" }) {
  if (!message) return null;
  return (
    <output className={"sd-toast sd-toast-" + tone} role="status">
      <span className="sd-toast-dot" aria-hidden="true" />
      {message}
    </output>
  );
}

/**
 * Reusable search bar wrapper.
 */
export function SearchBar({ value, onChange, placeholder = "Search…", ...props }) {
  return (
    <div className="sd-search">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        {...props}
      />
    </div>
  );
}

/**
 * Reusable styled select dropdown.
 */
export function FilterDropdown({ label, options = [], value, onChange, ...props }) {
  return (
    <label className="sd-filter">
      {label && <span>{label}</span>}
      <select value={value} onChange={onChange} {...props}>
        {options.map((opt) =>
          typeof opt === "string" ? (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ) : (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ),
        )}
      </select>
    </label>
  );
}
