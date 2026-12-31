#!/usr/bin/env node
/**
 * Generates the branded bitmaps used by the Scoutdesk Windows installer wizard
 * (desktop/setup.nsi). Everything is drawn procedurally from the bundled logo.png so the
 * artwork is reproducible and needs no design tooling or third-party packages.
 *
 * Output (24-bit Windows BMP):
 *   desktop/art/wizard-welcome.bmp  164 x 314  MUI welcome page side panel
 *   desktop/art/wizard-finish.bmp   164 x 314  MUI finish page side panel
 *   desktop/art/wizard-header.bmp   150 x 57   MUI header image for inner pages
 *
 * Usage: node desktop/make-installer-art.cjs [output-directory]
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const OUT_DIR = path.resolve(process.argv[2] || path.join(__dirname, "art"));
const LOGO_FILE = path.join(__dirname, "logo.png");
const VERSION = "1.0";

/* ------------------------------- tiny 5x7 font ------------------------------- */

const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10011", "10101", "10101", "10101", "11001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

/* --------------------------------- canvas ---------------------------------- */

const clamp = (v, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a, b, t) => a + (b - a) * t;
const mixRgb = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function createCanvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  return {
    width,
    height,
    data,
    /** Alpha-composites one pixel. */
    blend(x, y, rgb, alpha) {
      const px = Math.round(x);
      const py = Math.round(y);
      if (alpha <= 0 || px < 0 || py < 0 || px >= width || py >= height) return;
      const i = (py * width + px) * 4;
      const a = Math.min(1, alpha);
      data[i] = Math.round(mix(data[i], rgb[0], a));
      data[i + 1] = Math.round(mix(data[i + 1], rgb[1], a));
      data[i + 2] = Math.round(mix(data[i + 2], rgb[2], a));
      data[i + 3] = 255;
    },
    /** Fills a pixel only when the coverage returned by `fn` (0..1) is non-zero. */
    paint(x, y, rgb, alpha = 1, coverage) {
      const px = Math.round(x);
      const py = Math.round(y);
      if (px < 0 || py < 0 || px >= width || py >= height) return;
      const a = coverage === undefined ? 1 : coverage(px + 0.5, py + 0.5);
      if (a > 0) this.blend(px, py, typeof rgb === "function" ? rgb(px, py) : rgb, alpha * a);
    },
  };
}

function fillRect(c, x, y, w, h, rgb, alpha = 1) {
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(c.height, Math.ceil(y + h)); py += 1) {
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(c.width, Math.ceil(x + w)); px += 1) {
      c.blend(px, py, typeof rgb === "function" ? rgb(px, py) : rgb, alpha);
    }
  }
}

/** Distance from a point to a rounded rectangle's outline (negative inside). */
function sdRoundRect(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - radius;
}

function fillRoundRect(c, x, y, w, h, radius, rgb, alpha = 1) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfW = w / 2;
  const halfH = h / 2;
  for (let py = Math.floor(y) - 1; py <= Math.ceil(y + h) + 1; py += 1) {
    for (let px = Math.floor(x) - 1; px <= Math.ceil(x + w) + 1; px += 1) {
      const d = sdRoundRect(px + 0.5, py + 0.5, cx, cy, halfW, halfH, radius);
      const coverage = clamp(0.5 - d, 0, 1);
      if (coverage > 0) c.blend(px, py, typeof rgb === "function" ? rgb(px, py) : rgb, alpha * coverage);
    }
  }
}

function strokeRoundRect(c, x, y, w, h, radius, thickness, rgb, alpha = 1) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfW = w / 2;
  const halfH = h / 2;
  for (let py = Math.floor(y) - 2; py <= Math.ceil(y + h) + 2; py += 1) {
    for (let px = Math.floor(x) - 2; px <= Math.ceil(x + w) + 2; px += 1) {
      const d = Math.abs(sdRoundRect(px + 0.5, py + 0.5, cx, cy, halfW, halfH, radius)) - thickness / 2;
      const coverage = clamp(0.5 - d, 0, 1);
      if (coverage > 0) c.blend(px, py, typeof rgb === "function" ? rgb(px, py) : rgb, alpha * coverage);
    }
  }
}

/** Anti-aliased stroke between two points. */
function drawLine(c, x1, y1, x2, y2, thickness, rgb, alpha = 1) {
  const minX = Math.floor(Math.min(x1, x2) - thickness);
  const maxX = Math.ceil(Math.max(x1, x2) + thickness);
  const minY = Math.floor(Math.min(y1, y2) - thickness);
  const maxY = Math.ceil(Math.max(y1, y2) + thickness);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy || 1;
  for (let py = minY; py <= maxY; py += 1) {
    for (let px = minX; px <= maxX; px += 1) {
      const t = clamp(((px + 0.5 - x1) * dx + (py + 0.5 - y1) * dy) / lengthSq, 0, 1);
      const d = Math.hypot(px + 0.5 - (x1 + t * dx), py + 0.5 - (y1 + t * dy));
      const coverage = clamp(thickness / 2 + 0.5 - d, 0, 1);
      if (coverage > 0) c.blend(px, py, typeof rgb === "function" ? rgb(px, py) : rgb, alpha * coverage);
    }
  }
}

function drawCircleStroke(c, cx, cy, radius, thickness, rgb, alpha = 1) {
  const reach = radius + thickness + 2;
  for (let py = Math.floor(cy - reach); py <= Math.ceil(cy + reach); py += 1) {
    for (let px = Math.floor(cx - reach); px <= Math.ceil(cx + reach); px += 1) {
      const d = Math.abs(Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius) - thickness / 2;
      const coverage = clamp(0.5 - d, 0, 1);
      if (coverage > 0) c.blend(px, py, typeof rgb === "function" ? rgb(px, py) : rgb, alpha * coverage);
    }
  }
}

function textWidth(text, scale, letterSpacing = 1) {
  const chars = [...text].length;
  return chars * 5 * scale + (chars - 1) * letterSpacing * scale;
}

function drawText(c, text, x, y, scale, rgb, alpha = 1, letterSpacing = 1, align = "left") {
  const width = textWidth(text, scale, letterSpacing);
  let cursor = align === "center" ? Math.round(x - width / 2) : align === "right" ? Math.round(x - width) : Math.round(x);
  for (const ch of text) {
    const glyph = FONT[ch] || FONT[" "];
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        if (glyph[row][col] !== "1") continue;
        const px0 = cursor + col * scale;
        const py0 = y + row * scale;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            c.blend(px0 + sx, py0 + sy, typeof rgb === "function" ? rgb(px0 + sx, py0 + sy) : rgb, alpha);
          }
        }
      }
    }
    cursor += (5 + letterSpacing) * scale;
  }
  return width;
}

/* ------------------------------- PNG decoding ------------------------------- */

function decodePng(file) {
  const buffer = fs.readFileSync(file);
  if (buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("logo.png is not a PNG file");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error(`logo.png must be a non-interlaced 8-bit RGBA PNG (got depth ${bitDepth}, colour type ${colorType}, interlace ${interlace})`);
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(width * height * bpp);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? pixels[y * stride + x - bpp] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[(y - 1) * stride + x - bpp] : 0;
      let value = line[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) value += paeth(a, b, c);
      else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`);
      pixels[y * stride + x] = value & 0xff;
    }
  }
  return { width, height, pixels };
}

/** Draws the logo resampled to `size` x `size` at (x, y) with alpha compositing. */
function drawLogo(c, logo, x, y, size, alpha = 1) {
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      const sx = ((dx + 0.5) / size) * logo.width - 0.5;
      const sy = ((dy + 0.5) / size) * logo.height - 0.5;
      const x0 = Math.max(0, Math.min(logo.width - 1, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(logo.height - 1, Math.floor(sy)));
      const x1 = Math.min(logo.width - 1, x0 + 1);
      const y1 = Math.min(logo.height - 1, y0 + 1);
      const fx = clamp(sx - x0, 0, 1);
      const fy = clamp(sy - y0, 0, 1);
      const sample = (px, py, channel) => logo.pixels[(py * logo.width + px) * 4 + channel];
      const channel = [0, 1, 2, 3].map((ch) => {
        const top = mix(sample(x0, y0, ch), sample(x1, y0, ch), fx);
        const bottom = mix(sample(x0, y1, ch), sample(x1, y1, ch), fx);
        return mix(top, bottom, fy);
      });
      const a = (channel[3] / 255) * alpha;
      if (a > 0) c.blend(x + dx, y + dy, channel, a);
    }
  }
}

/* -------------------------------- BMP writer -------------------------------- */

function writeBmp(c, file) {
  const rowSize = Math.ceil((c.width * 3) / 4) * 4;
  const pixelBytes = rowSize * c.height;
  const out = Buffer.alloc(54 + pixelBytes);
  out.write("BM", 0, "ascii");
  out.writeUInt32LE(54 + pixelBytes, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(c.width, 18);
  out.writeInt32LE(c.height, 22); // positive height = bottom-up rows
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(pixelBytes, 34);
  out.writeInt32LE(2835, 38); // 72 DPI
  out.writeInt32LE(2835, 42);
  for (let y = 0; y < c.height; y += 1) {
    const destRow = 54 + (c.height - 1 - y) * rowSize;
    for (let x = 0; x < c.width; x += 1) {
      const i = (y * c.width + x) * 4;
      out[destRow + x * 3] = c.data[i + 2]; // B
      out[destRow + x * 3 + 1] = c.data[i + 1]; // G
      out[destRow + x * 3 + 2] = c.data[i]; // R
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, out);
  return { file, width: c.width, height: c.height, bytes: out.length };
}

/* --------------------------------- artwork --------------------------------- */

/**
 * Shared navy background with soft radial glows, a faint dot grid and diagonal light streaks.
 * `accent` picks the secondary glow colour: "violet" for welcome, "emerald" for finish.
 */
function paintBackdrop(c, accent = "violet") {
  const { width: W, height: H } = c;
  const top = [6, 11, 26];
  const bottom = [11, 17, 48];
  const glowBlue = [37, 99, 235];
  const glowViolet = accent === "emerald" ? [16, 185, 129] : [109, 64, 245];
  const glowCyan = accent === "emerald" ? [56, 189, 248] : [59, 130, 246];
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let rgb = mixRgb(top, bottom, y / (H - 1));
      const radial = (cx, cy, radius, color, strength) => {
        const d = Math.hypot(x - cx, y - cy) / radius;
        const t = Math.max(0, 1 - d);
        const a = t * t * (3 - 2 * t) * strength;
        rgb = mixRgb(rgb, color, Math.min(1, a));
      };
      radial(W * 0.95, H * 0.08, H * 0.55, glowBlue, 0.55);
      radial(W * 0.05, H * 0.92, H * 0.6, glowViolet, 0.5);
      radial(W * 0.9, H * 0.72, H * 0.34, glowCyan, 0.22);
      radial(W * 0.5, H * 0.38, H * 0.4, [30, 58, 138], 0.3);
      // Faint dot grid in the upper half.
      if (x % 12 === 6 && y % 12 === 6) rgb = mixRgb(rgb, [226, 232, 240], 0.07);
      // Two diagonal glass streaks.
      const s1 = (x + y * 0.55) / W;
      rgb = mixRgb(rgb, [255, 255, 255], 0.035 * Math.exp(-((s1 - 0.62) ** 2) / 0.0018));
      const s2 = (x + y * 0.55) / W;
      rgb = mixRgb(rgb, [191, 219, 254], 0.03 * Math.exp(-((s2 - 0.86) ** 2) / 0.0012));
      c.blend(x, y, rgb, 1);
    }
  }
  // Slim gradient edge on the right so the panel separates cleanly from the wizard body.
  for (let y = 0; y < H; y += 1) {
    const t = y / (H - 1);
    c.blend(W - 1, y, mixRgb([59, 130, 246], [139, 92, 246], t), 0.55);
  }
}

function paintGlassBadge(c, cx, cy, size, logo, logoSize, accent = "violet") {
  const x = cx - size / 2;
  const y = cy - size / 2;
  const radius = size * 0.27;
  // Outer glow.
  for (let py = Math.floor(y - 14); py <= Math.ceil(y + size + 14); py += 1) {
    for (let px = Math.floor(x - 14); px <= Math.ceil(x + size + 14); px += 1) {
      const d = sdRoundRect(px + 0.5, py + 0.5, cx, cy, size / 2 + 6, size / 2 + 6, radius + 6);
      if (d < 0) continue;
      const a = Math.max(0, 1 - d / 12) ** 2 * 0.16;
      if (a > 0.004) c.blend(px, py, accent === "emerald" ? [52, 211, 153] : [129, 140, 248], a);
    }
  }
  // Frosted panel.
  fillRoundRect(c, x, y, size, size, radius, (px, py) => mixRgb([31, 45, 92], [15, 23, 56], (py - y) / size), 0.92);
  fillRoundRect(c, x, y, size, size, radius, (px, py) => mixRgb([255, 255, 255], [148, 163, 184], (py - y) / size), 0.07);
  // Gradient border.
  strokeRoundRect(
    c, x, y, size, size, radius, 1.6,
    (px, py) => {
      const t = clamp((px - x + (py - y)) / (2 * size), 0, 1);
      return accent === "emerald"
        ? mixRgb([125, 249, 255], [52, 211, 153], t)
        : mixRgb([96, 165, 250], [167, 139, 250], t);
    },
    0.9,
  );
  // Top highlight.
  fillRect(c, x + radius, y + 1.5, size - radius * 2, 1, [255, 255, 255], 0.22);
  drawLogo(c, logo, Math.round(cx - logoSize / 2), Math.round(cy - logoSize / 2), logoSize, 1);
}

function gradientBar(c, x, y, w, h, from, to) {
  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      const t = (px - x) / Math.max(1, w - 1);
      const edge = Math.min(1, (px - x + 0.5) * (x + w - 0.5 - px) * 0.8 + 0.35);
      c.blend(px, py, mixRgb(from, to, t), edge);
    }
  }
}

function buildWelcome(logo) {
  const c = createCanvas(164, 314);
  // Cinematic graphite treatment, inspired by the supplied splash reference.
  // Keep the artwork original and Scoutdesk-branded instead of embedding the reference logo.
  for (let y = 0; y < c.height; y += 1) {
    for (let x = 0; x < c.width; x += 1) {
      let rgb = mixRgb([8, 10, 16], [17, 22, 34], y / (c.height - 1));
      const glow = Math.max(0, 1 - Math.hypot((x - 138) / 92, (y - 38) / 128));
      rgb = mixRgb(rgb, [22, 89, 122], glow * glow * 0.34);
      const lower = Math.max(0, 1 - Math.hypot((x - 14) / 120, (y - 280) / 118));
      rgb = mixRgb(rgb, [34, 39, 85], lower * lower * 0.3);
      c.blend(x, y, rgb, 1);
    }
  }
  // Layered diagonal light planes create a restrained product-splash silhouette.
  drawLine(c, -12, 48, 176, 112, 18, [114, 153, 184], 0.08);
  drawLine(c, -8, 56, 168, 118, 3, [83, 210, 218], 0.38);
  drawLine(c, -16, 246, 174, 190, 23, [75, 93, 155], 0.09);
  drawLine(c, -16, 250, 174, 194, 2, [113, 92, 241], 0.3);
  paintGlassBadge(c, 82, 96, 90, logo, 66, "violet");
  drawText(c, "SCOUTDESK", 82, 160, 2, (px) => mixRgb([255, 255, 255], [188, 211, 255], clamp((px - 28) / 108, 0, 1)), 1, 1, "center");
  drawText(c, "PRIVATE SALES WORKSPACE", 82, 181, 1, [142, 161, 190], 1, 1, "center");
  gradientBar(c, 49, 204, 66, 3, [48, 139, 224], [59, 211, 198]);
  drawText(c, `DESKTOP ${VERSION}`, 82, 218, 1, [166, 205, 230], 1, 1, "center");
  for (let x = 26; x <= 138; x += 1) {
    const t = 1 - Math.abs((x - 82) / 56);
    c.blend(x, 252, [148, 163, 184], clamp(t, 0, 1) * 0.24);
  }
  drawText(c, "YOUR DATA STAYS", 82, 269, 1, [152, 166, 188], 1, 1, "center");
  drawText(c, "ON THIS PC", 82, 282, 1, [152, 166, 188], 1, 1, "center");
  for (const [i, color] of [[0, [59, 130, 246]], [1, [45, 212, 191]], [2, [139, 92, 246]]])
    fillRoundRect(c, 68 + i * 10 - 2, 301, 5, 3, 1.5, color, 0.9);
  return c;
}

function buildFinish(logo) {
  const c = createCanvas(164, 314);
  paintBackdrop(c, "emerald");
  // Success ring with gradient stroke and a check mark.
  const cx = 82;
  const cy = 88;
  drawCircleStroke(c, cx, cy, 42, 2, (px) => mixRgb([96, 165, 250], [52, 211, 153], clamp((px - 40) / 84, 0, 1)), 0.95);
  drawCircleStroke(c, cx, cy, 33, 1, [226, 232, 240], 0.14);
  // Soft inner disc.
  for (let py = cy - 33; py <= cy + 33; py += 1) {
    for (let px = cx - 33; px <= cx + 33; px += 1) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
      if (d <= 33) c.blend(px, py, mixRgb([37, 99, 235], [16, 185, 129], clamp((px - 49) / 66, 0, 1)), 0.22 * (1 - d / 40));
    }
  }
  drawLine(c, cx - 15, cy + 2, cx - 4, cy + 13, 5, (px) => mixRgb([191, 219, 254], [167, 243, 208], clamp((px - 60) / 40, 0, 1)), 1);
  drawLine(c, cx - 4, cy + 13, cx + 17, cy - 11, 5, (px) => mixRgb([167, 243, 208], [110, 231, 183], clamp((px - 60) / 40, 0, 1)), 1);
  drawText(c, "ALL SET", 82, 154, 2, (px) => mixRgb([255, 255, 255], [209, 250, 229], clamp((px - 28) / 108, 0, 1)), 1, 1, "center");
  gradientBar(c, 52, 178, 60, 3, [59, 130, 246], [52, 211, 153]);
  drawText(c, `SCOUTDESK ${VERSION}`, 82, 190, 1, [153, 246, 228], 1, 1, "center");
  for (let x = 24; x <= 140; x += 1) {
    const t = 1 - Math.abs((x - 82) / 58);
    c.blend(x, 226, [148, 163, 184], clamp(t, 0, 1) * 0.4);
  }
  drawText(c, "LAUNCH FROM THE", 82, 240, 1, [165, 180, 252], 1, 1, "center");
  drawText(c, "START MENU OR", 82, 254, 1, [148, 163, 184], 1, 1, "center");
  drawText(c, "DESKTOP ANY TIME", 82, 266, 1, [148, 163, 184], 1, 1, "center");
  paintGlassBadgeFooter(c, logo);
  return c;
}

/** Tiny logo mark centred at the bottom of the finish panel. */
function paintGlassBadgeFooter(c, logo) {
  const size = 26;
  const x = 82 - size / 2;
  const y = 282;
  fillRoundRect(c, x, y, size, size, 7, [22, 33, 72], 0.85);
  strokeRoundRect(c, x, y, size, size, 7, 1, [125, 211, 252], 0.55);
  drawLogo(c, logo, x + 3, y + 3, size - 6, 0.95);
}

function buildHeader(logo) {
  const c = createCanvas(150, 57);
  const left = [8, 14, 36];
  const right = [27, 36, 92];
  for (let y = 0; y < 57; y += 1) {
    for (let x = 0; x < 150; x += 1) {
      let rgb = mixRgb(left, right, clamp((x / 149) * 0.8 + (y / 56) * 0.2, 0, 1));
      const d1 = Math.hypot(x - 138, y - 6) / 70;
      rgb = mixRgb(rgb, [109, 64, 245], Math.max(0, 1 - d1) ** 2 * 0.55);
      const d2 = Math.hypot(x - 118, y - 58) / 62;
      rgb = mixRgb(rgb, [37, 99, 235], Math.max(0, 1 - d2) ** 2 * 0.45);
      const s = (x + y * 1.3) / 150;
      rgb = mixRgb(rgb, [255, 255, 255], 0.05 * Math.exp(-((s - 0.72) ** 2) / 0.003));
      c.blend(x, y, rgb, 1);
    }
  }
  // Logo chip.
  fillRoundRect(c, 8, 8, 41, 41, 11, (px, py) => mixRgb([33, 48, 98], [16, 24, 58], (py - 8) / 41), 0.95);
  strokeRoundRect(c, 8, 8, 41, 41, 11, 1.2, (px, py) => mixRgb([96, 165, 250], [167, 139, 250], clamp((px - 8) / 41, 0, 1)), 0.9);
  drawLogo(c, logo, 13, 13, 31, 1);
  drawText(c, "SCOUTDESK", 56, 16, 1, (px) => mixRgb([255, 255, 255], [199, 210, 254], clamp((px - 56) / 62, 0, 1)), 1, 1, "left");
  drawText(c, `DESKTOP ${VERSION}`, 56, 30, 1, [147, 197, 253], 0.95, 1, "left");
  // Bottom accent bar.
  for (let x = 0; x < 150; x += 1) {
    const t = x / 149;
    const rgb = mixRgb([59, 130, 246], [139, 92, 246], t);
    for (let y = 54; y < 57; y += 1) c.blend(x, y, rgb, y === 54 ? 0.95 : 0.65);
  }
  return c;
}

/* ---------------------------------- main ----------------------------------- */

function main() {
  const logo = decodePng(LOGO_FILE);
  const outputs = [
    writeBmp(buildWelcome(logo), path.join(OUT_DIR, "wizard-welcome.bmp")),
    writeBmp(buildFinish(logo), path.join(OUT_DIR, "wizard-finish.bmp")),
    writeBmp(buildHeader(logo), path.join(OUT_DIR, "wizard-header.bmp")),
  ];
  for (const out of outputs) console.log(`${path.relative(process.cwd(), out.file)}  ${out.width}x${out.height}  ${out.bytes} bytes`);
}

main();
