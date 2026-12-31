'use strict';

/**
 * Loopback-only bridge between the local Node worker and the desktop main process.
 *
 * The worker never holds a cloud session token or a provider credential. It sends the
 * minimum conversation context to this bridge; the main process authenticates the
 * request with the customer session + registered device signature and calls the
 * Laravel AI gateway. Bodies are never logged here or persisted centrally.
 */

const http = require('node:http');
const { randomBytes, timingSafeEqual } = require('node:crypto');

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_CONTEXT_CHARS = 60000;
const MAX_IMAGE_BYTES = 650 * 1024;
const MAX_MESSAGES = 60;
const ROLES = new Set(['system', 'user', 'assistant']);

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

function cleanMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    throw Object.assign(new Error('Between 1 and 60 messages are required.'), { status: 422, code: 'invalid_messages' });
  }
  let chars = 0;
  return messages.map((message) => {
    const role = String(message?.role || '');
    if (!ROLES.has(role)) {
      throw Object.assign(new Error('Unsupported message role.'), { status: 422, code: 'invalid_messages' });
    }
    let content = message?.content;
    if (typeof content === 'string') {
      if (!content.trim() || content.length > 30000) {
        throw Object.assign(new Error('Message content is empty or too long.'), { status: 422, code: 'invalid_messages' });
      }
      chars += content.length;
    } else if (Array.isArray(content) && content.length >= 1 && content.length <= 3) {
      let hasText = false;
      let hasImage = false;
      const parts = [];
      for (const part of content) {
        if (part?.type === 'text' && typeof part.text === 'string' && part.text.length <= 30000) {
          chars += part.text.length;
          hasText ||= !!part.text.trim();
          parts.push({ type: 'text', text: part.text });
          continue;
        }
        const url = part?.type === 'image_url' ? part.image_url?.url : '';
        const match = typeof url === 'string' && url.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
        if (match && !hasImage) {
          const image = Buffer.from(match[2], 'base64');
          if (!image.length || image.length > MAX_IMAGE_BYTES || image.toString('base64').replace(/=+$/, '') !== match[2].replace(/=+$/, '')) {
            throw Object.assign(new Error('Screenshot is too large or invalid.'), { status: 413, code: 'invalid_image' });
          }
          hasImage = true;
          parts.push({ type: 'image_url', image_url: { url: `data:image/${match[1]};base64,${image.toString('base64')}` } });
          continue;
        }
        throw Object.assign(new Error('Unsupported AI message content.'), { status: 422, code: 'invalid_messages' });
      }
      if (!hasText || !hasImage) {
        throw Object.assign(new Error('Image messages need text and one screenshot.'), { status: 422, code: 'invalid_messages' });
      }
      content = parts;
    } else {
      throw Object.assign(new Error('Message content is invalid.'), { status: 422, code: 'invalid_messages' });
    }
    if (chars > MAX_CONTEXT_CHARS) {
      throw Object.assign(new Error('Conversation context is larger than the AI gateway accepts.'), { status: 413, code: 'context_too_large' });
    }
    if (typeof content === 'string' && !content.trim()) {
      throw Object.assign(new Error('Message content is empty or too long.'), { status: 422, code: 'invalid_messages' });
    }
    return { role, content };
  });
}

/**
 * @param {object} options
 * @param {{ aiChat: Function, aiOptions: Function }} options.service ActivationService (or compatible fake)
 * @param {string} [options.key] shared secret the worker must send in x-scout-worker
 */
function createAiBridge({ service, key = randomBytes(32).toString('hex'), logger = console } = {}) {
  if (!service || typeof service.aiChat !== 'function') throw new Error('The AI bridge needs an activation service.');

  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (!safeEqual(req.headers['x-scout-worker'], key)) {
        return sendJson(res, 403, { error: { code: 'forbidden', message: 'Worker authentication failed.' } });
      }
      const host = String(req.headers.host || '');
      if (!/^127\.0\.0\.1:\d+$/.test(host)) {
        return sendJson(res, 403, { error: { code: 'forbidden', message: 'Loopback access only.' } });
      }
      const pathname = (req.url || '').split('?')[0];
      if (pathname === '/health' && req.method === 'GET') {
        return sendJson(res, 200, { status: 'ok' });
      }
      if (pathname === '/ai/options' && req.method === 'POST') {
        const result = await service.aiOptions();
        return sendJson(res, 200, result?.data ?? result ?? null);
      }
      if (pathname !== '/ai/chat' || req.method !== 'POST') {
        return sendJson(res, 404, { error: { code: 'not_found', message: 'Unknown bridge route.' } });
      }
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          return sendJson(res, 413, { error: { code: 'context_too_large', message: 'The conversation context is larger than the AI gateway accepts.' } });
        }
        chunks.push(chunk);
      }
      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        return sendJson(res, 400, { error: { code: 'invalid_json', message: 'Malformed bridge request.' } });
      }
      const messages = cleanMessages(payload.messages);
      const maxTokens = Number.isFinite(Number(payload.max_tokens))
        ? Math.min(8192, Math.max(16, Math.round(Number(payload.max_tokens))))
        : undefined;
      const temperature = Number.isFinite(Number(payload.temperature))
        ? Math.min(2, Math.max(0, Number(payload.temperature)))
        : undefined;
      const model = typeof payload.model === 'string' && payload.model.length <= 160 ? payload.model : undefined;
      const result = await service.aiChat({ messages, model, maxTokens, temperature });
      if (!result || typeof result.content !== 'string') {
        return sendJson(res, 502, { error: { code: 'ai_empty_response', message: 'Scoutdesk AI returned no text.' } });
      }
      return sendJson(res, 200, {
        content: result.content,
        model: result.model || null,
        provider: result.provider || null,
        usage: result.usage || null,
      });
    } catch (error) {
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 503;
      const code = error?.code || 'ai_gateway_unavailable';
      const message = status === 503
        ? 'Scoutdesk AI is unavailable right now. Check your internet connection, licence and AI assignment, then try again.'
        : String(error?.message || 'The AI request was refused.');
      if (status >= 500) logger.warn?.('AI bridge error', code);
      return sendJson(res, status, { error: { code, message }, code, message });
    }
  });

  let started = null;
  function start() {
    if (started) return started;
    started = new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        resolve({ url: `http://127.0.0.1:${address.port}`, key });
      });
    });
    return started;
  }

  function close() {
    return new Promise((resolve) => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  }

  return { start, close, key, server };
}

module.exports = { createAiBridge, cleanMessages, MAX_CONTEXT_CHARS };
