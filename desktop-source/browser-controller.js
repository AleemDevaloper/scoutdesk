// Centralized browser control. Only one browser-changing operation runs at a
// time; urgent customer replies and human requests preempt campaigns. Tasks
// receive an AbortSignal and should honor it; the controller also enforces a
// hard timeout so a hung operation cannot hold the queue forever.

export const PRIORITY = {
  urgent: 0,
  human: 1,
  reply: 2,
  inbox: 3,
  campaign: 4,
  maintenance: 5,
};

export function controllerError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function createBrowserController({
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (timer) => clearTimeout(timer),
  hardGraceMs = 5000,
} = {}) {
  let active = null;
  let seq = 0;
  const queue = [];
  const stats = {
    started: 0,
    completed: 0,
    failed: 0,
    timedOut: 0,
    cancelled: 0,
    recovered: 0,
    maxQueue: 0,
  };
  const idleWaiters = [];

  function notifyIdle() {
    if (active || queue.length) return;
    while (idleWaiters.length) idleWaiters.shift()();
  }

  function pickNext(nowAt) {
    let best = -1;
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (item.cancelled) continue;
      if (item.notBefore > nowAt) continue;
      if (
        best < 0 ||
        item.priority < queue[best].priority ||
        (item.priority === queue[best].priority && item.seq < queue[best].seq)
      )
        best = i;
    }
    if (best < 0) {
      // All pending tasks are delayed retries. Schedule the earliest wake.
      const delayed = queue.filter((q) => !q.cancelled && q.notBefore > nowAt);
      if (delayed.length) {
        const earliest = Math.min(...delayed.map((q) => q.notBefore));
        if (!wakeTimer)
          wakeTimer = setTimer(() => {
            wakeTimer = null;
            pump();
          }, Math.max(1, earliest - nowAt));
      }
      return null;
    }
    return queue.splice(best, 1)[0];
  }
  let wakeTimer = null;

  function pump() {
    if (active) return;
    let item;
    while ((item = pickNext(now())) !== null) {
      if (item.cancelled) continue;
      start(item);
      return;
    }
    notifyIdle();
  }

  function start(item) {
    active = item;
    item.startedAt = now();
    stats.started++;
    let settled = false;
    let hardTimer = null;
    let timeoutTimer = null;
    let released = false;

    const release = () => {
      if (released) return;
      released = true;
      if (timeoutTimer) clearTimer(timeoutTimer);
      if (hardTimer) clearTimer(hardTimer);
      if (active === item) active = null;
      item.cleanup?.();
      pump();
    };
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      item.settled = true;
      const duration = now() - item.startedAt;
      if (ok) {
        stats.completed++;
        item.resolve(value);
      } else {
        item.reject(value);
      }
      item.duration = duration;
      release();
    };
    item.abort = () =>
      controllerError(
        "BROWSER_TASK_TIMEOUT",
        `Browser operation timed out${item.label ? ": " + item.label : ""}`,
      );

    if (item.timeout > 0) {
      timeoutTimer = setTimer(() => {
        if (settled) return;
        stats.timedOut++;
        item.controller.abort(item.abort());
        item.timedOut = true;
        // Reject immediately so callers recover, but keep the lock until the
        // underlying operation settles or the hard grace expires.
        settled = true;
        item.settled = true;
        item.reject(item.abort());
        stats.failed++;
        hardTimer = setTimer(() => {
          if (released) return;
          stats.recovered++;
          release();
        }, Math.max(1, hardGraceMs));
      }, item.timeout);
    }

    let result;
    try {
      result = Promise.resolve(
        item.fn({
          signal: item.controller.signal,
          isCancelled: () => item.cancelled,
          elapsed: () => now() - item.startedAt,
        }),
      );
    } catch (error) {
      result = Promise.reject(error);
    }
    result.then(
      (value) => {
        if (!item.timedOut) finish(true, value);
        else {
          item.timedOut = false;
          release();
        }
      },
      (error) => {
        if (!item.timedOut) {
          stats.failed++;
          if (error?.code === "BROWSER_TASK_CANCELLED") stats.cancelled++;
          else stats.recovered++;
          finish(false, error);
        } else {
          item.timedOut = false;
          release();
        }
      },
    );
  }

  function run(fn, opts = {}) {
    if (typeof fn !== "function") throw Error("Browser task must be a function");
    const priority = Number.isFinite(Number(opts.priority))
      ? Number(opts.priority)
      : PRIORITY.reply;
    const timeout = Math.max(0, Number(opts.timeout) || 0);
    const key = opts.key ? String(opts.key) : null;
    if (opts.dedupe && key) {
      const existing = [...(active ? [active] : []), ...queue].find(
        (item) => item.key === key && !item.cancelled && !item.settled,
      );
      if (existing) return existing.promise;
    }
    const item = {
      seq: ++seq,
      key,
      label: opts.label || "",
      priority,
      timeout,
      notBefore: Math.max(0, Number(opts.notBefore) || 0),
      cancelled: false,
      settled: false,
      controller: new AbortController(),
      cleanup: typeof opts.cleanup === "function" ? opts.cleanup : null,
    };
    item.promise = new Promise((resolve, reject) => {
      item.resolve = resolve;
      item.reject = reject;
    });
    // Avoid unhandled rejection noise when a caller cancels a queued task and
    // later ignores its promise.
    item.promise.catch(() => {});
    queue.push(item);
    stats.maxQueue = Math.max(stats.maxQueue, queue.length);
    pump();
    return item.promise;
  }

  function cancel(key, reason = "Cancelled") {
    let count = 0;
    for (const item of queue) {
      if (item.key === key && !item.cancelled) {
        item.cancelled = true;
        item.settled = true;
        stats.cancelled++;
        item.reject(controllerError("BROWSER_TASK_CANCELLED", reason));
        count++;
      }
    }
    if (active && active.key === key && !active.cancelled) {
      active.cancelled = true;
      active.controller.abort(controllerError("BROWSER_TASK_CANCELLED", reason));
      count++;
    }
    return count;
  }

  function cancelAll(reason = "Stopped") {
    let count = 0;
    for (const item of queue) {
      if (!item.cancelled) {
        item.cancelled = true;
        item.settled = true;
        stats.cancelled++;
        item.reject(controllerError("BROWSER_TASK_CANCELLED", reason));
        count++;
      }
    }
    queue.length = 0;
    if (active && !active.cancelled) {
      active.cancelled = true;
      active.controller.abort(controllerError("BROWSER_TASK_CANCELLED", reason));
      active.reject(controllerError("BROWSER_TASK_CANCELLED", reason));
      count++;
    }
    return count;
  }

  function idle() {
    if (!active && !queue.length) return Promise.resolve();
    return new Promise((resolve) => idleWaiters.push(resolve));
  }

  function snapshot() {
    return {
      busy: !!active,
      active: active
        ? {
            key: active.key,
            label: active.label,
            priority: active.priority,
            startedAt: active.startedAt,
          }
        : null,
      pending: queue
        .filter((q) => !q.cancelled)
        .sort((a, b) => a.priority - b.priority || a.seq - b.seq)
        .map((q) => ({ key: q.key, label: q.label, priority: q.priority, notBefore: q.notBefore })),
      ...stats,
    };
  }

  return { run, cancel, cancelAll, idle, snapshot, get active() { return active; } };
}

// Stable viewport policy used by the desktop panel. Duplicate sizes are
// ignored, tiny sizes are clamped and resize requests are deferred while the
// agent is typing or sending so editor focus is not disturbed.
export function createViewportStabilizer({
  apply,
  minWidth = 640,
  minHeight = 480,
  maxWidth = 4096,
  maxHeight = 4096,
} = {}) {
  let applied = null;
  let pending = null;
  let locked = false;
  let version = 0;
  let applyCount = 0;
  const clamp = (value, low, high, fallback) => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(low, Math.min(high, n));
  };
  function normalize(size) {
    return {
      width: clamp(size?.width, minWidth, maxWidth, minWidth),
      height: clamp(size?.height, minHeight, maxHeight, minHeight),
    };
  }
  const same = (a, b) => !!a && !!b && a.width === b.width && a.height === b.height;
  async function flush() {
    if (locked || !pending) return { applied: false, reason: locked ? "locked" : "empty" };
    const next = pending;
    pending = null;
    if (same(applied, next)) return { applied: false, reason: "unchanged", size: next };
    applied = next;
    applyCount++;
    await apply(next);
    return { applied: true, size: next };
  }
  return {
    request(size) {
      const next = normalize(size);
      if (same(applied, next) && !pending) return { queued: false, applied: false, reason: "unchanged", size: next };
      if (same(pending, next)) return { queued: false, applied: false, reason: "coalesced", size: next };
      pending = next;
      version++;
      if (locked) return { queued: true, deferred: true, size: next };
      return Promise.resolve(flush()).then((r) => ({ ...r, queued: true, size: next }));
    },
    lock() {
      locked = true;
      version++;
    },
    unlock() {
      locked = false;
      version++;
      if (pending) return flush();
      return { applied: false, reason: "unlocked" };
    },
    async flush() {
      return flush();
    },
    state() {
      return { applied, pending, locked, applyCount, version };
    },
    normalized: normalize,
  };
}

// Error classification shared by the worker and tests.
export function classifyBrowserError(error) {
  const message = String(error?.message || error || "");
  const code = error?.code || "";
  if (code === "WA_SEND_PENDING" || /Unconfirmed send/i.test(message))
    return { kind: "uncertain_send", retryable: false, human: true };
  if (code === "WA_UNEXPECTED_DIALOG" || /unexpected dialog|dialog is open/i.test(message))
    return { kind: "dialog", retryable: false, human: true };
  if (code === "WA_NUMBER_UNAVAILABLE" || /not available on WhatsApp|isn't on WhatsApp/i.test(message))
    return { kind: "unavailable", retryable: false, human: false };
  if (/Wrong browser origin|browser has been closed|Target page, context or browser has been closed|crash/i.test(message))
    return { kind: "disconnected", retryable: true, human: false };
  if (/Draft present|Existing draft|draft/i.test(message))
    return { kind: "draft", retryable: false, human: true };
  if (/Visual\/DOM|vision.*disagree|visual.*disagree/i.test(message))
    return { kind: "vision_conflict", retryable: false, human: true };
  if (/429|HTTP 5\d\d|timeout|timed out|fetch failed|net::ERR|invalid JSON|returned no text/i.test(message))
    return { kind: "transient", retryable: true, human: false };
  if (/Conv|Conversation|chat|history|cursor|header|message box|chat did not open|locator\.click|right panel/i.test(message))
    return { kind: "read", retryable: true, human: false };
  return { kind: "unknown", retryable: false, human: true };
}
