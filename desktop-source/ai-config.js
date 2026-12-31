import {
  existsSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = dirname(fileURLToPath(import.meta.url));

export function validateOpenRouterKey(value) {
  const key = String(value || "").trim();
  if (!/^sk-or-[A-Za-z0-9_-]{24,200}$/.test(key))
    throw Error("OpenRouter key format not recognised.");
  return key;
}

export function validateOpenRouterModel(value) {
  const model = String(value || "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{1,119}$/.test(model))
    throw Error("Enter a valid OpenRouter model ID, such as openrouter/free.");
  return model;
}

function updateEnv(envFile, transform) {
  const source = existsSync(envFile)
      ? readFileSync(envFile, "utf8")
      : readFileSync(join(projectDir, ".env.example"), "utf8"),
    lines = transform(source.split(/\r?\n/)),
    temporary = envFile + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temporary, [...lines, ""].join("\r\n"), {
      mode: 0o600,
      flag: "wx",
    });
    renameSync(temporary, envFile);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") throw cleanupError;
    }
    throw Error("Could not securely update the OpenRouter settings.", {
      cause: error,
    });
  }
}

export function saveOpenRouterKey(
  value,
  envFile = resolve(process.env.SD_DESKTOP?process.cwd():projectDir, ".env"),
) {
  const key = validateOpenRouterKey(value);
  let model = "openrouter/free";
  updateEnv(envFile, (lines) => {
    const existingModel = lines
      .find((line) => /^\s*(?:export\s+)?OPENROUTER_MODEL\s*=/.test(line))
      ?.replace(/^\s*(?:export\s+)?OPENROUTER_MODEL\s*=\s*/, "")
      .replace(/^['"]|['"]$/g, "");
    if (existingModel) model = existingModel;
    return [
      ...lines.filter((line) => !/^\s*(?:export\s+)?OPENROUTER_(API_KEY|MODEL)\s*=/.test(line)),
      "OPENROUTER_API_KEY=" + key,
      "OPENROUTER_MODEL=" + model,
    ];
  });

  process.env.OPENROUTER_API_KEY = key;
  process.env.OPENROUTER_MODEL = model;
  return { provider: "OpenRouter" };
}

export function saveOpenRouterModel(
  value,
  envFile = resolve(process.env.SD_DESKTOP ? process.cwd() : projectDir, ".env"),
) {
  const model = validateOpenRouterModel(value);
  updateEnv(envFile, (lines) => [
    ...lines.filter((line) => !/^\s*(?:export\s+)?OPENROUTER_MODEL\s*=/.test(line)),
    "OPENROUTER_MODEL=" + model,
  ]);
  process.env.OPENROUTER_MODEL = model;
  return { provider: "OpenRouter", model };
}

export function saveOpenRouterVision(
  value,
  enabled,
  envFile = resolve(process.env.SD_DESKTOP ? process.cwd() : projectDir, ".env"),
) {
  if (typeof enabled !== "boolean") throw Error("Vision setting must be on or off.");
  const model = String(value || "").trim();
  if (enabled && !model) throw Error("Enter an OpenRouter vision model before enabling screenshots.");
  if (enabled) validateOpenRouterModel(model);
  if (enabled && !process.env.OPENROUTER_API_KEY)
    throw Error("Save an OpenRouter API key before enabling screenshot context.");
  updateEnv(envFile, (lines) => [
    ...lines.filter((line) => !/^\s*(?:export\s+)?SD_(VISUAL_AI|VISION_MODEL)\s*=/.test(line)),
    "SD_VISUAL_AI=" + (enabled ? "1" : "0"),
    ...(model ? ["SD_VISION_MODEL=" + model] : []),
  ]);
  process.env.SD_VISUAL_AI = enabled ? "1" : "0";
  process.env.SD_VISION_MODEL = model;
  return { enabled, model };
}

export function saveVisionSettings(
  value,
  enabled,
  envFile = resolve(process.env.SD_DESKTOP ? process.cwd() : projectDir, ".env"),
) {
  if (process.env.SD_AI_GATEWAY_URL) {
    if (typeof enabled !== "boolean") throw Error("Vision setting must be on or off.");
    updateEnv(envFile, (lines) => [
      ...lines.filter((line) => !/^\s*(?:export\s+)?SD_(VISUAL_AI|VISION_MODEL)\s*=/.test(line)),
      "SD_VISUAL_AI=" + (enabled ? "1" : "0"),
    ]);
    process.env.SD_VISUAL_AI = enabled ? "1" : "0";
    delete process.env.SD_VISION_MODEL;
    return { enabled, model: "organization-assigned AI model" };
  }
  return saveOpenRouterVision(value, enabled, envFile);
}
