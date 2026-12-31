import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
if (!existsSync("laravel/vendor/autoload.php"))
  throw Error("Run composer install --working-dir=laravel --no-dev first");
const env = process.env;
const port = Number(env.PORT || 4719),
  worker = Number(env.SCOUT_WORKER_PORT || port + 2);
if (
  ![port, worker].every((n) => Number.isInteger(n) && n > 1024 && n < 65536) ||
  port === worker
)
  throw Error("Check PORT and SCOUT_WORKER_PORT");
Object.assign(env, {
  SCOUT_API_PORT: String(port),
  SCOUT_WORKER_PORT: String(worker),
  SCOUT_WORKER_KEY: randomBytes(32).toString("hex"),
  SCOUT_DB: resolve(env.DB_PATH || "data/scoutdesk.db"),
  SCOUT_APP_KEY: "base64:" + randomBytes(32).toString("base64"),
  PORT: String(worker),
});
const { server } = await import("./server.js");
if (!server.listening) await once(server, "listening");
const url = "http://127.0.0.1:" + port;
const php = spawn(
  "php",
  ["-S", "127.0.0.1:" + port, "-t", "public", "public/index.php"],
  { cwd: resolve("laravel"), stdio: ["ignore", "inherit", "inherit"] },
);
php.on("error", (e) => {
  console.error(e.message);
  process.exit(1);
});
php.once("exit", (code) => process.exit(code ?? 1));
process.on("exit", () => php.kill());
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    php.kill();
    process.exit(0);
  });
let started = false;
for (let n = 0; n < 25; n++) {
  await wait(300);
  try {
    const response = await fetch(url + "/state", {
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok && (await response.json()).backend === "Laravel") {
      started = true;
      break;
    }
    if (response.status === 500) break;
  } catch {}
}
if (!started)
  throw Error(
    "Laravel failed to start. See laravel/storage/logs or the PHP console.",
  );
console.log("Scoutdesk ready at " + url);
