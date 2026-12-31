import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import yauzl from "yauzl";
import { readSheet } from "read-excel-file/node";

const maxFileBytes = 4 * 1024 * 1024,
  maxTotalBytes = 8 * 1024 * 1024,
  maxExtractedText = 20000,
  maxArchiveFiles = 20,
  maxArchiveBytes = 8 * 1024 * 1024;
const mimeByExtension = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".zip": "application/zip",
};

function extension(name) {
  const safeName = String(name || "").split(/[\\/]/).pop();
  if (!safeName || safeName.length > 180 || /[\u0000-\u001f]/.test(safeName))
    throw Error("Attachment has an invalid filename.");
  const dot = safeName.lastIndexOf(".");
  if (dot < 1) throw Error("Attachment needs a supported file extension.");
  return { name: safeName, ext: safeName.slice(dot).toLowerCase() };
}

function validateMagic(ext, buffer) {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (
    (ext === ".jpg" &&
      !(buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255)) ||
    (ext === ".jpeg" &&
      !(buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255)) ||
    (ext === ".png" && !buffer.subarray(0, 8).equals(png)) ||
    (ext === ".webp" &&
      (buffer.toString("ascii", 0, 4) !== "RIFF" ||
        buffer.toString("ascii", 8, 12) !== "WEBP")) ||
    (ext === ".pdf" && buffer.toString("ascii", 0, 5) !== "%PDF-") ||
    (ext === ".wav" &&
      (buffer.toString("ascii", 0, 4) !== "RIFF" ||
        buffer.toString("ascii", 8, 12) !== "WAVE")) ||
    (ext === ".mp3" &&
      buffer.toString("ascii", 0, 3) !== "ID3" &&
      !(buffer[0] === 255 && (buffer[1] & 224) === 224)) ||
    ([".zip", ".docx", ".xlsx"].includes(ext) &&
      (buffer.length < 4 ||
        buffer[0] !== 80 ||
        buffer[1] !== 75 ||
        ![3, 5, 7].includes(buffer[2]) ||
        ![4, 6, 8].includes(buffer[3])))
  )
    throw Error(`File content does not match ${ext}.`);
}

async function zipEntries(buffer, includeData) {
  const zip = await yauzl.fromBufferPromise(buffer, {
    lazyEntries: true,
    strictFileNames: true,
    validateEntrySizes: true,
  });
  return new Promise((resolve, reject) => {
    const files = [];
    let count = 0,
      expanded = 0,
      settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      zip.close();
      reject(error);
    };
    zip.on("error", fail);
    zip.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(files);
    });
    zip.on("entry", async (entry) => {
      const name = entry.fileName;
      if (name.endsWith("/")) {
        zip.readEntry();
        return;
      }
      if (
        name.startsWith("/") ||
        name.split("/").includes("..") ||
        name.includes("\u0000") ||
        (entry.generalPurposeBitFlag & 1)
      ) {
        fail(Error("ZIP contains an unsafe or encrypted entry."));
        return;
      }
      if (name.startsWith("__MACOSX/") || name.endsWith("/.DS_Store")) {
        zip.readEntry();
        return;
      }
      if (++count > maxArchiveFiles) {
        fail(Error("ZIP contains too many files (maximum 20)."));
        return;
      }
      expanded += entry.uncompressedSize;
      if (
        !Number.isSafeInteger(entry.uncompressedSize) ||
        entry.uncompressedSize > 2 * 1024 * 1024 ||
        expanded > maxArchiveBytes
      ) {
        fail(Error("ZIP expands beyond the safe 8 MB archive limit."));
        return;
      }
      try {
        const file = { name, buffer: null };
        const stream = await zip.openReadStreamPromise(entry),
          chunks = [];
        let size = 0;
        for await (const chunk of stream) {
          size += chunk.length;
          if (size > entry.uncompressedSize || size > 2 * 1024 * 1024)
            throw Error("ZIP entry exceeded its declared safe size.");
          if (includeData) chunks.push(chunk);
        }
        if (includeData)
          file.buffer = Buffer.concat(chunks);
        files.push(file);
        zip.readEntry();
      } catch (error) {
        fail(error);
      }
    });
    zip.readEntry();
  });
}

async function parseFile(name, buffer, allowZip = true) {
  const file = extension(name),
    mime = mimeByExtension[file.ext];
  if (!mime) throw Error(`Unsupported attachment type: ${file.ext}`);
  validateMagic(file.ext, buffer);

  if (mime.startsWith("image/") || mime.startsWith("audio/"))
    return {
      text: "",
      media: [{ name: file.name, mime, data: buffer.toString("base64") }],
    };
  if (file.ext === ".txt" || file.ext === ".md" || file.ext === ".csv")
    return { text: buffer.toString("utf8"), media: [] };
  if (file.ext === ".pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const info = await parser.getInfo(),
        pages = Math.min(20, Number(info.total) || 0);
      if (!pages) throw Error("PDF contains no readable pages.");
      const result = await parser.getText({
        partial: Array.from({ length: pages }, (_, index) => index + 1),
      });
      if (!result.text.trim())
        throw Error("PDF contains no extractable text; image-only PDF is unsupported.");
      return { text: result.text, media: [] };
    } finally {
      await parser.destroy();
    }
  }
  if (file.ext === ".docx") {
    await zipEntries(buffer, false);
    const result = await mammoth.extractRawText({ buffer });
    return { text: result.value, media: [] };
  }
  if (file.ext === ".xlsx") {
    await zipEntries(buffer, false);
    const rows = await readSheet(buffer);
    return {
      text: rows
        .map((row) => row.map((cell) => String(cell ?? "")).join("\t"))
        .join("\n"),
      media: [],
    };
  }
  if (file.ext === ".zip") {
    if (!allowZip) throw Error("Nested ZIP files are not supported.");
    const entries = await zipEntries(buffer, true),
      texts = [],
      media = [];
    for (const entry of entries) {
      const parsed = await parseFile(entry.name, entry.buffer, false);
      if (parsed.text.trim())
        texts.push(`[${file.name} / ${entry.name}]\n${parsed.text}`);
      media.push(...parsed.media);
    }
    return { text: texts.join("\n\n"), media };
  }
  throw Error(`Unsupported attachment type: ${file.ext}`);
}

export async function prepareAttachments(input) {
  if (input === undefined) input = [];
  if (!Array.isArray(input) || input.length > 4)
    throw Error("Attach up to 4 files per message.");
  let total = 0,
    extracted = 0;
  const files = [],
    media = [],
    text = [];
  for (const item of input) {
    if (!item || typeof item.data !== "string")
      throw Error("Attachment data is missing.");
    const file = extension(item.name),
      buffer = Buffer.from(item.data, "base64");
    if (
      !item.data ||
      buffer.toString("base64") !== item.data ||
      buffer.length > maxFileBytes
    )
      throw Error("Each attachment must be valid and no larger than 4 MB.");
    total += buffer.length;
    if (total > maxTotalBytes)
      throw Error("Attachments must total 8 MB or less per message.");
    const parsed = await parseFile(file.name, buffer);
    const fileText = parsed.text.trim();
    extracted += fileText.length;
    if (extracted > maxExtractedText)
      throw Error("Extracted document text exceeds 20,000 characters.");
    if (fileText) text.push(`[Attachment: ${file.name}]\n${fileText}`);
    files.push({
      name: file.name,
      mime: mimeByExtension[file.ext],
      data: buffer,
      extractedText: fileText,
    });
    media.push(...parsed.media);
  }
  return { files, media, text: text.join("\n\n") };
}
