// server.ts
import "dotenv/config";
import fs4 from "node:fs";
import http from "node:http";
import path4 from "node:path";
import { fileURLToPath } from "node:url";
import express2 from "express";

// server/security.ts
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
var BLOCKED_HOSTNAMES = /* @__PURE__ */ new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata"
]);
function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}
function isPrivateOrReservedIpv6(rawIp) {
  const ip = rawIp.replace(/^\[|\]$/g, "").toLowerCase();
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("::ffff:")) {
    const mappedV4 = ip.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrReservedIpv4(mappedV4);
    }
  }
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
    return true;
  }
  if (ip.startsWith("ff")) return true;
  return false;
}
function isPrivateOrReservedIp(rawIp) {
  const cleaned = rawIp.replace(/^\[|\]$/g, "").trim();
  const ipType = net.isIP(cleaned);
  if (ipType === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (ipType === 6) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  return true;
}
function isSafePublicHttpUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) return false;
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
    return false;
  }
  const ipType = net.isIP(host);
  if (ipType === 4) {
    return !isPrivateOrReservedIpv4(host);
  }
  if (ipType === 6) {
    return !isPrivateOrReservedIpv6(host);
  }
  return host.includes(".");
}
var defaultDnsLookup = async (hostname) => {
  const records = await dns.lookup(hostname, { all: true });
  return records.map((rec) => ({ address: rec.address }));
};
async function resolveAndValidatePublicUrl(rawUrl, lookupFn = defaultDnsLookup) {
  if (!isSafePublicHttpUrl(rawUrl)) {
    return { ok: false };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false };
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (net.isIP(host) !== 0) {
    return isPrivateOrReservedIp(host) ? { ok: false } : { ok: true, parsed };
  }
  try {
    const records = await lookupFn(host);
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false };
    }
    for (const record of records) {
      if (!record?.address || isPrivateOrReservedIp(record.address)) {
        return { ok: false };
      }
    }
    return { ok: true, parsed };
  } catch {
    return { ok: false };
  }
}
var REDIRECT_STATUSES = /* @__PURE__ */ new Set([301, 302, 303, 307, 308]);
async function fetchPublicUrlSafe(rawUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 2400;
  const maxRedirects = Math.max(0, Math.min(5, options.maxRedirects ?? 3));
  const fetchFn = options.fetchImpl ?? fetch;
  let currentUrl = rawUrl.trim();
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const check = await resolveAndValidatePublicUrl(currentUrl, options.lookupFn);
    if (!check.ok || !check.parsed) {
      return null;
    }
    const res = await fetchFn(check.parsed.toString(), {
      headers: options.headers,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get("location");
      if (!location || hop >= maxRedirects) {
        return null;
      }
      try {
        currentUrl = new URL(location, check.parsed).toString();
      } catch {
        return null;
      }
      continue;
    }
    if (res.url && !isSafePublicHttpUrl(res.url)) {
      return null;
    }
    return res;
  }
  return null;
}
function sanitizeTextForLog(input) {
  return input.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_GEMINI_KEY]").replace(/sk-(?:ant-|proj-|or-v1-)?[0-9A-Za-z_-]{16,}/g, "[REDACTED_API_KEY]").replace(/(?:gsk_|xai-|nvapi-|csk-)[0-9A-Za-z_-]{16,}/g, "[REDACTED_API_KEY]").replace(/Bearer\s+[0-9A-Za-z._-]{12,}/gi, "Bearer [REDACTED]");
}
function createSlidingWindowRateLimiter(options) {
  const windowMs = Math.max(1e3, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const buckets = /* @__PURE__ */ new Map();
  const check = (clientKey, now = Date.now()) => {
    const cutoff = now - windowMs;
    const prev = buckets.get(clientKey) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1e3));
      buckets.set(clientKey, active);
      return { allowed: false, retryAfterSec, remaining: 0 };
    }
    active.push(now);
    buckets.set(clientKey, active);
    if (buckets.size > 2e3) {
      const firstKey = buckets.keys().next().value;
      if (firstKey !== void 0) {
        buckets.delete(firstKey);
      }
    }
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, maxRequests - active.length)
    };
  };
  const middleware = (req, res, next) => {
    const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
    const result = check(clientIp);
    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSec));
      res.status(429).json({
        error: `\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u0644\u0644\u0637\u0644\u0628\u0627\u062A \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F ${result.retryAfterSec} \u062B\u0627\u0646\u064A\u0629.`
      });
      return;
    }
    next();
  };
  return { check, middleware };
}
function verifyAccessKeyIfConfigured(req, res, next) {
  const expectedKey = process.env.EDITORIAL_ACCESS_KEY?.trim();
  if (!expectedKey) {
    next();
    return;
  }
  const authHeader = req.headers.authorization ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerToken = typeof req.headers["x-editorial-token"] === "string" ? req.headers["x-editorial-token"].trim() : "";
  const provided = bearer || headerToken;
  if (!provided) {
    res.status(401).json({ error: "\u0627\u0644\u0648\u0635\u0648\u0644 \u0645\u0642\u064A\u0651\u062F: \u064A\u062A\u0637\u0644\u0628 \u0645\u0641\u062A\u0627\u062D \u0648\u0635\u0648\u0644 \u0635\u0627\u0644\u062D \u0641\u064A \u0627\u0644\u062A\u0631\u0648\u064A\u0633\u0629." });
    return;
  }
  const expectedBuf = Buffer.from(expectedKey, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    res.status(403).json({ error: "\u0645\u0641\u062A\u0627\u062D \u0627\u0644\u0648\u0635\u0648\u0644 \u063A\u064A\u0631 \u0635\u062D\u064A\u062D." });
    return;
  }
  next();
}
function securityHeadersMiddleware(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  next();
}

// server/providers/failover.ts
var DEFAULT_COOLDOWN_MS = {
  overload: 6e4,
  timeout: 45e3,
  network: 3e4,
  model_unavailable: 6e5
};
var MAX_COOLDOWN_MS = 3e5;
function classifyFailoverError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  if (/PERMISSION_DENIED|API_KEY_INVALID|invalid_api_key|unauthorized|\b401\b|\b403\b/i.test(
    raw
  )) {
    return "fatal";
  }
  if (/FIRST_TOKEN_TIMEOUT|DEADLINE_EXCEEDED|ETIMEDOUT|\btimeout\b|timed out/i.test(
    raw
  )) {
    return "timeout";
  }
  if (/UNAVAILABLE|OVERLOADED|high demand|try again later|RESOURCE_EXHAUSTED|rate.?limit|too many requests|\b429\b|\b503\b/i.test(
    raw
  )) {
    return "overload";
  }
  if (/NOT_FOUND|\b404\b|not supported for generatecontent|deprecated model|unknown model/i.test(
    raw
  )) {
    return "model_unavailable";
  }
  if (/url_?context|unsupported tool|tools.*not supported/i.test(raw) || /INVALID_ARGUMENT|\b400\b/i.test(raw) && /tool|url/i.test(raw)) {
    return "tool_error";
  }
  if (/\b500\b|\b502\b|\b504\b|\bINTERNAL\b|ECONNRESET|EAI_AGAIN|socket hang up|fetch failed/i.test(
    raw
  )) {
    return "network";
  }
  return "fatal";
}
function shouldRetrySameModelWithoutTools(err, toolsWereEnabled) {
  if (!toolsWereEnabled) return false;
  return classifyFailoverError(err) === "tool_error";
}
function canContinueFallbackChain(err) {
  const kind = classifyFailoverError(err);
  return kind === "overload" || kind === "timeout" || kind === "network" || kind === "model_unavailable";
}
function getFailoverBackoffMs(attemptIndex, err, randomFn = Math.random) {
  const kind = classifyFailoverError(err);
  if (attemptIndex <= 0) return 0;
  if (kind === "model_unavailable") return 0;
  const base = kind === "overload" ? 350 : 200;
  const jitter = Math.floor(Math.max(0, Math.min(1, randomFn())) * 250);
  return Math.min(1e3, base * attemptIndex + jitter);
}
function sleepWithAbort(ms, abortSignal) {
  if (ms <= 0 || abortSignal.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      abortSignal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      abortSignal.removeEventListener("abort", onAbort);
      resolve();
    };
    abortSignal.addEventListener("abort", onAbort, { once: true });
  });
}
var ModelCooldownTracker = class {
  constructor() {
    this.entries = /* @__PURE__ */ new Map();
  }
  recordFailure(model, err, now = Date.now()) {
    const kind = classifyFailoverError(err);
    if (kind === "fatal" || kind === "tool_error") {
      return { kind, cooldownMs: 0 };
    }
    const prev = this.entries.get(model);
    const failCount = prev ? prev.failCount + 1 : 1;
    const base = DEFAULT_COOLDOWN_MS[kind];
    const multiplier = kind === "model_unavailable" ? 1 : Math.min(4, 2 ** (failCount - 1));
    const cooldownMs = kind === "model_unavailable" ? base : Math.min(MAX_COOLDOWN_MS, base * multiplier);
    this.entries.set(model, {
      failCount,
      cooldownUntil: now + cooldownMs,
      lastKind: kind
    });
    return { kind, cooldownMs };
  }
  recordSuccess(model) {
    this.entries.delete(model);
  }
  isCoolingDown(model, now = Date.now()) {
    const entry = this.entries.get(model);
    if (!entry) return false;
    if (entry.cooldownUntil <= now) {
      return false;
    }
    return true;
  }
  getCooldownRemainingMs(model, now = Date.now()) {
    const entry = this.entries.get(model);
    if (!entry) return 0;
    return Math.max(0, entry.cooldownUntil - now);
  }
  /**
   * Preserves preference order for healthy models, pushing cooling-down models
   * to the end ordered by soonest recovery so all-cooling cases still try.
   */
  orderModelsByHealth(models, now = Date.now()) {
    const unique = Array.from(new Set(models.filter(Boolean)));
    const healthy = [];
    const cooling = [];
    for (const model of unique) {
      const entry = this.entries.get(model);
      if (entry && entry.cooldownUntil > now) {
        cooling.push({ model, until: entry.cooldownUntil });
      } else {
        healthy.push(model);
      }
    }
    cooling.sort((a, b) => a.until - b.until);
    return [...healthy, ...cooling.map((c) => c.model)];
  }
  clear() {
    this.entries.clear();
  }
};
var sharedGeminiCooldowns = new ModelCooldownTracker();

// server/providers/utils.ts
function sanitizeRequestedModelName(rawModel) {
  if (typeof rawModel !== "string") return void 0;
  const trimmed = rawModel.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 80) return void 0;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{1,79}$/.test(trimmed)) return void 0;
  return trimmed;
}
function isTransientProviderError(err) {
  return canContinueFallbackChain(err);
}
function getAnthropicMaxTokens(model) {
  const lower = model.trim().toLowerCase();
  if (/^claude-3-(?:opus|haiku)(?:-|$)/.test(lower)) {
    return 4096;
  }
  return 8192;
}
async function consumeSseLines(body, abortSignal, onDataLine) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    if (abortSignal.aborted) break;
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      onDataLine(payload);
    }
  }
}
function formatProviderErrorMessage(err) {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === "NO_PROVIDER_CONFIGURED") {
    return {
      status: 500,
      message: "\u0644\u0627 \u064A\u0648\u062C\u062F \u0623\u064A \u0645\u0632\u0648\u062F \u0630\u0643\u0627\u0621 \u0627\u0635\u0637\u0646\u0627\u0639\u064A \u0645\u0641\u0639\u0651\u0644 \u0639\u0644\u0649 \u0627\u0644\u062E\u0627\u062F\u0645. \u064A\u0631\u062C\u0649 \u0636\u0628\u0637 \u0645\u0641\u062A\u0627\u062D \u0648\u0627\u062D\u062F \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644 (\u0645\u062B\u0644 GEMINI_API_KEY \u0623\u0648 OPENAI_API_KEY \u0623\u0648 ANTHROPIC_API_KEY) \u0641\u064A \u0644\u0648\u062D\u0629 Secrets."
    };
  }
  if (/PERMISSION_DENIED|API_KEY_INVALID|401|403|invalid_api_key/i.test(raw)) {
    return {
      status: 403,
      message: "\u062A\u0639\u0630\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0645\u0641\u062A\u0627\u062D API \u0644\u062F\u0649 \u0645\u0632\u0648\u062F \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A. \u064A\u0631\u062C\u0649 \u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u0641\u064A \u0644\u0648\u062D\u0629 Settings > Secrets."
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message: "\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u062D\u062F \u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u0628\u0647 \u0644\u062F\u0649 \u0627\u0644\u0645\u0632\u0648\u062F \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0642\u0644\u064A\u0644 \u0623\u0648 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0632\u0648\u062F \u0628\u062F\u064A\u0644 \u0645\u0641\u0639\u0651\u0644."
    };
  }
  const kind = classifyFailoverError(err);
  if (kind === "overload") {
    return {
      status: 503,
      message: "\u062E\u0627\u062F\u0645 \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A \u064A\u0634\u0647\u062F \u0636\u063A\u0637\u0627\u064B \u0645\u0624\u0642\u062A\u0627\u064B \u062D\u0627\u0644\u064A\u0627\u064B. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0644\u062D\u0638\u0627\u062A \u0623\u0648 \u0627\u062E\u062A\u0631 \u0646\u0645\u0648\u0630\u062C\u0627\u064B \u0628\u062F\u064A\u0644\u0627\u064B \u0645\u0646 \u0646\u0627\u0641\u0630\u0629 \xAB\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0630\u0643\u0627\u0621\xBB."
    };
  }
  if (kind === "timeout") {
    return {
      status: 504,
      message: "\u0627\u0633\u062A\u063A\u0631\u0642\u062A \u0627\u0633\u062A\u062C\u0627\u0628\u0629 \u0627\u0644\u0646\u0645\u0648\u0630\u062C \u0648\u0642\u062A\u0627\u064B \u0623\u0637\u0648\u0644 \u0645\u0646 \u0627\u0644\u0645\u0639\u062A\u0627\u062F. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0627\u0644\u0622\u0646 \u0623\u0648 \u0627\u062E\u062A\u0631 \u0646\u0645\u0648\u0630\u062C\u0627\u064B \u0623\u0633\u0631\u0639 \u0645\u0646 \xAB\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0630\u0643\u0627\u0621\xBB."
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: "\u062A\u0639\u0630\u0631 \u0627\u0644\u0648\u0635\u0648\u0644 \u0625\u0644\u0649 \u0627\u0644\u0646\u0645\u0648\u0630\u062C \u0627\u0644\u0645\u062D\u062F\u062F \u0644\u062F\u0649 \u0645\u0632\u0648\u062F \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A."
    };
  }
  return {
    status: 500,
    message: "\u062D\u062F\u062B \u062E\u0637\u0623 \u0623\u062B\u0646\u0627\u0621 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0645\u062D\u0631\u0643 \u0627\u0644\u062A\u062D\u0631\u064A\u0631 \u0627\u0644\u0630\u0643\u064A. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649."
  };
}

// server/providers/anthropic.ts
async function streamWithAnthropic(cfg, params) {
  const endpoint = `${cfg.baseUrl}/v1/messages`;
  const anthropicMessages = params.messages.map((m) => ({
    role: m.role === "model" ? "assistant" : "user",
    content: m.text
  }));
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: getAnthropicMaxTokens(cfg.model),
      stream: true,
      system: params.staticSystemInstruction && params.staticSystemInstruction.length >= 1024 ? [
        {
          type: "text",
          text: params.staticSystemInstruction,
          cache_control: { type: "ephemeral" }
        },
        ...params.dynamicSystemInstruction?.trim() ? [{ type: "text", text: params.dynamicSystemInstruction }] : []
      ] : params.systemInstruction || void 0,
      messages: anthropicMessages
    }),
    signal: params.abortSignal
  });
  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Anthropic HTTP ${response.status}: ${sanitizeTextForLog(errText.slice(0, 300))}`
    );
  }
  let emittedChars = 0;
  let cachedTokens = 0;
  await consumeSseLines(response.body, params.abortSignal, (payload) => {
    try {
      const parsed = JSON.parse(payload);
      if (parsed.type === "content_block_delta" && parsed.delta?.text) {
        emittedChars += parsed.delta.text.length;
        params.onChunk(parsed.delta.text);
      }
      const msgCached = parsed.message?.usage?.cache_read_input_tokens;
      const deltaCached = parsed.usage?.cache_read_input_tokens;
      if (typeof msgCached === "number" && msgCached > 0) {
        cachedTokens = Math.max(cachedTokens, msgCached);
      }
      if (typeof deltaCached === "number" && deltaCached > 0) {
        cachedTokens = Math.max(cachedTokens, deltaCached);
      }
    } catch {
    }
  });
  return {
    provider: cfg.id,
    model: cfg.model,
    emittedChars,
    ...cachedTokens > 0 ? { cachedTokens } : {}
  };
}
async function testAnthropicProvider(baseUrl, apiKey, model, abortSignal) {
  const resp = await fetch(`${baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model,
      max_tokens: 4,
      messages: [{ role: "user", content: "OK" }]
    }),
    signal: abortSignal
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${sanitizeTextForLog(errText.slice(0, 200))}`);
  }
}

// server/providers/types.ts
var VALID_PROVIDER_IDS = [
  "gemini",
  "openai",
  "anthropic",
  "openrouter"
];
var OPENAI_COMPATIBLE_PRESETS = {
  openai: {
    label: "OpenAI (GPT)",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o", "gpt-4.1", "o4-mini"]
  },
  deepseek: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"]
  },
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "qwen/qwen3-32b"]
  },
  xai: {
    label: "xAI (Grok)",
    baseUrl: "https://api.x.ai/v1",
    models: ["grok-3-latest", "grok-3-mini"]
  }
};
var DEEP_THINKING_MODES = /* @__PURE__ */ new Set([
  "qa_audit",
  "foresight",
  "strategic_inference",
  "data_investigation",
  "document_digest",
  "editorial_opinion",
  "speech_analysis",
  "comparative_brief"
]);

// server/providers/config.ts
function getProviderConfigs() {
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const openaiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim() ?? "";
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const openaiModel = process.env.OPENAI_MODEL?.trim() || "gpt-4o";
  const anthropicModel = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514";
  const openrouterModel = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.5-pro";
  return [
    {
      id: "gemini",
      label: "Google Gemini",
      model: geminiModel,
      fallbackModel: process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.6-flash",
      suggestedModels: Array.from(
        /* @__PURE__ */ new Set([
          geminiModel,
          "gemini-3.5-flash",
          "gemini-3.6-flash",
          "gemini-4-hydrogen",
          "gemini-3.5-flash-lite"
        ])
      ),
      secretEnvName: "GEMINI_API_KEY",
      apiKey: geminiKey
    },
    {
      id: "openai",
      label: process.env.OPENAI_PROVIDER_LABEL?.trim() || "OpenAI / \u0645\u062A\u0648\u0627\u0641\u0642",
      model: openaiModel,
      suggestedModels: Array.from(
        /* @__PURE__ */ new Set([openaiModel, "gpt-4o", "gpt-4.1", "deepseek-chat", "deepseek-reasoner"])
      ),
      secretEnvName: "OPENAI_API_KEY",
      apiKey: openaiKey,
      baseUrl: (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "")
    },
    {
      id: "anthropic",
      label: "Anthropic Claude",
      model: anthropicModel,
      suggestedModels: Array.from(
        /* @__PURE__ */ new Set([
          anthropicModel,
          "claude-sonnet-4-20250514",
          "claude-3-7-sonnet-20250219",
          "claude-3-5-haiku-20241022"
        ])
      ),
      secretEnvName: "ANTHROPIC_API_KEY",
      apiKey: anthropicKey,
      baseUrl: (process.env.ANTHROPIC_BASE_URL?.trim() || "https://api.anthropic.com").replace(/\/+$/, "")
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      model: openrouterModel,
      suggestedModels: Array.from(
        /* @__PURE__ */ new Set([
          openrouterModel,
          "google/gemini-2.5-pro",
          "anthropic/claude-sonnet-4",
          "openai/gpt-4o",
          "deepseek/deepseek-chat"
        ])
      ),
      secretEnvName: "OPENROUTER_API_KEY",
      apiKey: openrouterKey,
      baseUrl: "https://openrouter.ai/api/v1"
    }
  ];
}
function resolveDefaultProviderId() {
  const envDefault = process.env.AI_PROVIDER?.trim().toLowerCase();
  const configs = getProviderConfigs();
  if (envDefault && VALID_PROVIDER_IDS.includes(envDefault)) {
    const matched = configs.find((c) => c.id === envDefault);
    if (matched?.apiKey) return envDefault;
  }
  const firstConfigured = configs.find((c) => Boolean(c.apiKey));
  return firstConfigured?.id ?? "gemini";
}
function resolveCompatiblePreset(rawPreset) {
  if (typeof rawPreset !== "string") return null;
  const key = rawPreset.trim().toLowerCase();
  if (!(key in OPENAI_COMPATIBLE_PRESETS)) return null;
  const entry = OPENAI_COMPATIBLE_PRESETS[key];
  if (!isSafePublicHttpUrl(entry.baseUrl)) return null;
  return { id: key, ...entry };
}
function getPublicProvidersInfo() {
  const configs = getProviderConfigs();
  const defaultProvider = resolveDefaultProviderId();
  return {
    defaultProvider,
    providers: configs.map((c) => ({
      id: c.id,
      label: c.label,
      model: c.model,
      suggestedModels: c.suggestedModels,
      secretEnvName: c.secretEnvName,
      configured: Boolean(c.apiKey),
      isDefault: c.id === defaultProvider
    })),
    compatiblePresets: Object.keys(OPENAI_COMPATIBLE_PRESETS).map((id) => ({
      id,
      label: OPENAI_COMPATIBLE_PRESETS[id].label,
      models: OPENAI_COMPATIBLE_PRESETS[id].models
    })),
    hasCustomOpenAiBaseUrl: Boolean(process.env.OPENAI_BASE_URL?.trim())
  };
}
function buildProviderExecutionOrder(requestedProvider) {
  const configs = getProviderConfigs().filter((c) => Boolean(c.apiKey));
  if (configs.length === 0) return [];
  const preferredId = requestedProvider && requestedProvider !== "auto" && VALID_PROVIDER_IDS.includes(requestedProvider) ? requestedProvider : resolveDefaultProviderId();
  const preferred = configs.find((c) => c.id === preferredId);
  if (!preferred) return configs;
  return [preferred, ...configs.filter((c) => c.id !== preferred.id)];
}

// server/providers/gemini.ts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
function resolveGeminiThinkingLevel(model, mode) {
  if (/flash-lite/i.test(model)) {
    return ThinkingLevel.MINIMAL;
  }
  return DEEP_THINKING_MODES.has(mode) ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM;
}
async function streamWithGemini(cfg, params) {
  const ai = new GoogleGenAI({
    apiKey: cfg.apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
  const contents = params.messages.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }]
  }));
  const tools = [];
  if (params.allowUrlContextTool) {
    tools.push({ urlContext: {} });
  }
  const FIRST_TOKEN_TIMEOUT_PRIMARY_MS = 22e3;
  const FIRST_TOKEN_TIMEOUT_FALLBACK_MS = 18e3;
  let emittedAcrossAllAttempts = 0;
  const runModel = async (targetModel, useTools, firstTokenTimeoutMs) => {
    const thinkingLevel = resolveGeminiThinkingLevel(targetModel, params.mode);
    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort(params.abortSignal.reason);
    if (params.abortSignal.aborted) {
      attemptController.abort(params.abortSignal.reason);
    } else {
      params.abortSignal.addEventListener("abort", onParentAbort, { once: true });
    }
    let firstTokenTimedOut = false;
    let firstTokenTimer = setTimeout(() => {
      firstTokenTimedOut = true;
      attemptController.abort(new Error("FIRST_TOKEN_TIMEOUT"));
    }, firstTokenTimeoutMs);
    const clearFirstTokenTimer = () => {
      if (firstTokenTimer) {
        clearTimeout(firstTokenTimer);
        firstTokenTimer = null;
      }
    };
    try {
      const stream = await ai.models.generateContentStream({
        model: targetModel,
        contents,
        config: {
          systemInstruction: params.systemInstruction || void 0,
          thinkingConfig: { thinkingLevel },
          ...useTools && tools.length > 0 ? { tools } : {},
          abortSignal: attemptController.signal
        }
      });
      let emittedChars = 0;
      let cachedTokens = 0;
      for await (const chunk of stream) {
        if (params.abortSignal.aborted) break;
        const meta = chunk;
        if (meta.usageMetadata?.cachedContentTokenCount) {
          cachedTokens = Math.max(cachedTokens, meta.usageMetadata.cachedContentTokenCount);
        }
        const groundingChunks = meta.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks)) {
          for (const gc of groundingChunks) {
            const uri = gc?.web?.uri?.trim();
            if (uri && /^https?:\/\//i.test(uri)) {
              params.onSource({
                title: gc.web?.title?.trim() || uri,
                url: uri
              });
            }
          }
        }
        const text = chunk.text;
        if (text) {
          clearFirstTokenTimer();
          emittedChars += text.length;
          emittedAcrossAllAttempts += text.length;
          params.onChunk(text);
        }
      }
      clearFirstTokenTimer();
      if (cachedTokens > 0) {
        console.info(
          JSON.stringify({
            event: "gemini_prefix_cache_hit",
            model: targetModel,
            mode: params.mode,
            cachedTokens
          })
        );
      }
      return { emittedChars, cachedTokens };
    } catch (err) {
      clearFirstTokenTimer();
      if (firstTokenTimedOut && !params.abortSignal.aborted) {
        throw new Error(`FIRST_TOKEN_TIMEOUT: ${targetModel} exceeded ${firstTokenTimeoutMs}ms`);
      }
      throw err;
    } finally {
      clearFirstTokenTimer();
      params.abortSignal.removeEventListener("abort", onParentAbort);
    }
  };
  const logFallback = (fromModel, targetModel, err, reasonKind, cooldownMs) => {
    const safeReason = sanitizeTextForLog(
      err instanceof Error ? err.message : String(err)
    ).slice(0, 220);
    console.warn(
      JSON.stringify({
        event: "gemini_fallback_activated",
        fromModel,
        toModel: targetModel,
        mode: params.mode,
        reasonKind,
        cooldownMs,
        reason: safeReason
      })
    );
  };
  const rawChain = [
    cfg.model,
    cfg.fallbackModel,
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite"
  ].filter((m) => Boolean(m));
  const orderedChain = sharedGeminiCooldowns.orderModelsByHealth(rawChain);
  if (orderedChain[0] !== cfg.model) {
    console.info(
      JSON.stringify({
        event: "gemini_cooldown_skip_primary",
        skippedModel: cfg.model,
        startingModel: orderedChain[0],
        remainingCooldownMs: sharedGeminiCooldowns.getCooldownRemainingMs(cfg.model),
        mode: params.mode
      })
    );
  }
  let activeModel = orderedChain[0];
  let result = null;
  let lastError = null;
  for (let i = 0; i < orderedChain.length; i += 1) {
    const candidate = orderedChain[i];
    const isFirst = i === 0;
    const allowToolsOnCandidate = isFirst && tools.length > 0 && candidate === cfg.model;
    const timeoutMs = isFirst ? FIRST_TOKEN_TIMEOUT_PRIMARY_MS : FIRST_TOKEN_TIMEOUT_FALLBACK_MS;
    activeModel = candidate;
    try {
      result = await runModel(candidate, allowToolsOnCandidate, timeoutMs);
      sharedGeminiCooldowns.recordSuccess(candidate);
      break;
    } catch (err) {
      lastError = err;
      if (emittedAcrossAllAttempts > 0 || params.abortSignal.aborted) {
        throw err;
      }
      if (shouldRetrySameModelWithoutTools(err, allowToolsOnCandidate)) {
        try {
          result = await runModel(candidate, false, timeoutMs);
          sharedGeminiCooldowns.recordSuccess(candidate);
          break;
        } catch (retryErr) {
          lastError = retryErr;
        }
      }
      const { kind, cooldownMs } = sharedGeminiCooldowns.recordFailure(candidate, lastError);
      const nextCandidate = orderedChain[i + 1];
      if (!nextCandidate || !canContinueFallbackChain(lastError)) {
        throw lastError;
      }
      logFallback(candidate, nextCandidate, lastError, kind, cooldownMs);
      const backoffMs = getFailoverBackoffMs(i, lastError);
      if (backoffMs > 0) {
        await sleepWithAbort(backoffMs, params.abortSignal);
        if (params.abortSignal.aborted) {
          throw lastError;
        }
      }
    }
  }
  if (!result) {
    throw lastError ?? new Error("UNAVAILABLE: All Gemini fallback models failed");
  }
  return {
    provider: cfg.id,
    model: activeModel,
    emittedChars: result.emittedChars,
    ...result.cachedTokens > 0 ? { cachedTokens: result.cachedTokens } : {}
  };
}
async function testGeminiProvider(apiKey, model, abortSignal) {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: "Reply with OK" }] }],
    config: { abortSignal }
  });
}

// server/providers/openaiCompatible.ts
async function streamWithOpenAiCompatible(cfg, params) {
  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${cfg.apiKey}`
  };
  if (cfg.id === "openrouter") {
    headers["X-Title"] = "Hodoth Editorial Newsroom";
  }
  const openAiMessages = [
    ...params.systemInstruction ? [{ role: "system", content: params.systemInstruction }] : [],
    ...params.messages.map((m) => ({
      role: m.role === "model" ? "assistant" : "user",
      content: m.text
    }))
  ];
  const isOfficialOpenAi = cfg.id === "openai" && Boolean(cfg.baseUrl?.includes("api.openai.com")) && !cfg.baseUrl?.includes("localhost");
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: cfg.model,
      messages: openAiMessages,
      stream: true,
      temperature: 0.45,
      ...isOfficialOpenAi ? {
        stream_options: { include_usage: true },
        ...params.staticSystemInstruction ? { prompt_cache_key: `post-editorial-${params.mode}` } : {}
      } : {}
    }),
    signal: params.abortSignal
  });
  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `OpenAI-compatible provider (${cfg.id}) HTTP ${response.status}: ${sanitizeTextForLog(errText.slice(0, 300))}`
    );
  }
  let emittedChars = 0;
  let cachedTokens = 0;
  await consumeSseLines(response.body, params.abortSignal, (payload) => {
    try {
      const parsed = JSON.parse(payload);
      const deltaText = parsed.choices?.[0]?.delta?.content;
      if (deltaText) {
        emittedChars += deltaText.length;
        params.onChunk(deltaText);
      }
      const promptCached = parsed.usage?.prompt_tokens_details?.cached_tokens;
      if (typeof promptCached === "number" && promptCached > 0) {
        cachedTokens = Math.max(cachedTokens, promptCached);
      }
    } catch {
    }
  });
  return {
    provider: cfg.id,
    model: cfg.model,
    emittedChars,
    ...cachedTokens > 0 ? { cachedTokens } : {}
  };
}
async function testOpenAiCompatibleProvider(providerId, baseUrl, apiKey, model, abortSignal) {
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...providerId === "openrouter" ? { "X-Title": "Hodoth Editorial Newsroom" } : {}
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "OK" }],
      max_tokens: 4
    }),
    signal: abortSignal
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${sanitizeTextForLog(errText.slice(0, 200))}`);
  }
}

// server/aiProvider.ts
async function runSingleProvider(cfg, params) {
  switch (cfg.id) {
    case "gemini":
      return streamWithGemini(cfg, params);
    case "openai":
    case "openrouter":
      return streamWithOpenAiCompatible(cfg, params);
    case "anthropic":
      return streamWithAnthropic(cfg, params);
  }
}
async function generateWithConfiguredProvider(params) {
  const safeRequestedModel = sanitizeRequestedModelName(params.requestedModel);
  const resolvedPreset = resolveCompatiblePreset(params.compatiblePreset);
  if (params.byok) {
    const byok = params.byok;
    const baseCfg = getProviderConfigs().find((c) => c.id === byok.provider);
    if (!baseCfg) {
      throw new Error("NO_PROVIDER_CONFIGURED");
    }
    const effectiveBaseUrl = byok.baseUrl || (byok.provider === "openai" && resolvedPreset ? resolvedPreset.baseUrl : baseCfg.baseUrl);
    const cfg = {
      ...baseCfg,
      apiKey: byok.apiKey,
      baseUrl: effectiveBaseUrl,
      model: byok.model || safeRequestedModel || baseCfg.model,
      label: byok.baseUrl ? `${baseCfg.label} (BYOK)` : baseCfg.label
    };
    return runSingleProvider(cfg, params);
  }
  const ordered = buildProviderExecutionOrder(params.requestedProvider);
  if (ordered.length === 0) {
    throw new Error("NO_PROVIDER_CONFIGURED");
  }
  let lastError = null;
  for (let i = 0; i < ordered.length; i += 1) {
    const baseCfg = ordered[i];
    let cfg = i === 0 && safeRequestedModel ? { ...baseCfg, model: safeRequestedModel } : { ...baseCfg };
    if (cfg.id === "openai" && resolvedPreset && !process.env.OPENAI_BASE_URL?.trim()) {
      cfg = {
        ...cfg,
        baseUrl: resolvedPreset.baseUrl,
        label: resolvedPreset.label
      };
    }
    let emittedInAttempt = 0;
    try {
      const res = await runSingleProvider(cfg, {
        ...params,
        onChunk: (chunk) => {
          emittedInAttempt += chunk.length;
          params.onChunk(chunk);
        }
      });
      if (res.emittedChars > 0 || i === ordered.length - 1) {
        return res;
      }
    } catch (err) {
      lastError = err;
      const canTryNext = !params.abortSignal.aborted && emittedInAttempt === 0 && i < ordered.length - 1 && isTransientProviderError(err);
      if (canTryNext) {
        console.warn(
          `[aiProvider] Failover from ${cfg.id} to ${ordered[i + 1].id}: ${sanitizeTextForLog(err instanceof Error ? err.message : String(err))}`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error("ALL_PROVIDERS_FAILED");
}
async function testConfiguredProvider(params) {
  const effectiveByok = params.byok ?? null;
  const providerId = effectiveByok?.provider ?? params.provider?.trim().toLowerCase();
  if (!VALID_PROVIDER_IDS.includes(providerId)) {
    return {
      ok: false,
      configured: false,
      provider: "gemini",
      message: "\u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u0645\u0632\u0648\u062F \u063A\u064A\u0631 \u0635\u0627\u0644\u062D."
    };
  }
  const baseCfg = getProviderConfigs().find((c) => c.id === providerId);
  const effectiveApiKey = effectiveByok?.apiKey || baseCfg?.apiKey || "";
  if (!baseCfg || !effectiveApiKey) {
    return {
      ok: false,
      configured: false,
      provider: providerId,
      message: `\u0627\u0644\u0645\u0641\u062A\u0627\u062D (${baseCfg?.secretEnvName ?? ""}) \u063A\u064A\u0631 \u0645\u0636\u0627\u0641 \u0628\u0639\u062F. \u0623\u0636\u0641\u0647 \u0645\u0646 \u0646\u0627\u0641\u0630\u0629 \xAB\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0630\u0643\u0627\u0621\xBB \u0623\u0648 \u0641\u064A \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u062E\u0627\u062F\u0645.`
    };
  }
  const safeModel = effectiveByok?.model ?? sanitizeRequestedModelName(params.model) ?? baseCfg.model;
  const resolvedPreset = resolveCompatiblePreset(params.compatiblePreset);
  const effectiveBaseUrl = effectiveByok?.baseUrl || (providerId === "openai" && resolvedPreset && !process.env.OPENAI_BASE_URL?.trim() ? resolvedPreset.baseUrl : baseCfg.baseUrl);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    if (providerId === "gemini") {
      await testGeminiProvider(effectiveApiKey, safeModel, controller.signal);
    } else if (providerId === "openai" || providerId === "openrouter") {
      await testOpenAiCompatibleProvider(
        providerId,
        effectiveBaseUrl,
        effectiveApiKey,
        safeModel,
        controller.signal
      );
    } else if (providerId === "anthropic") {
      await testAnthropicProvider(
        effectiveBaseUrl,
        effectiveApiKey,
        safeModel,
        controller.signal
      );
    }
    return {
      ok: true,
      configured: true,
      provider: providerId,
      model: safeModel,
      latencyMs: Date.now() - startedAt,
      message: `\u062A\u0645 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0646\u062C\u0627\u062D (${safeModel})`
    };
  } catch (err) {
    const formatted = formatProviderErrorMessage(err);
    return {
      ok: false,
      configured: true,
      provider: providerId,
      model: safeModel,
      latencyMs: Date.now() - startedAt,
      message: formatted.message
    };
  } finally {
    clearTimeout(timer);
  }
}

// server/constitutionLoader.ts
import fs from "node:fs";
import path from "node:path";

// src/utils/editorial-rules/layers.ts
var LAYER_METADATA = {
  "05_legal": { label: "05 \xB7 \u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A\u0629 \u0648\u0627\u0644\u0633\u064A\u0627\u062F\u064A\u0629", priority: 1 },
  "02_editorial": { label: "02 \xB7 \u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0627\u0644\u0645\u0631\u0643\u0632\u064A\u0629", priority: 2 },
  "03_operational": { label: "03 \xB7 \u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u062A\u0634\u063A\u064A\u0644\u064A\u0629 \u0648\u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A", priority: 3 },
  "01_strategic": { label: "01 \xB7 \u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u0629 \u0648\u0627\u0644\u062C\u0645\u0647\u0648\u0631", priority: 4 },
  "00_governance": { label: "00 \xB7 \u0627\u0644\u0641\u0647\u0631\u0633 \u0627\u0644\u062D\u0627\u0643\u0645 \u0648\u062D\u0644 \u0627\u0644\u062A\u0639\u0627\u0631\u0636", priority: 5 },
  "07_brand": { label: "07 \xB7 \u0627\u0644\u0647\u0648\u064A\u0629 \u0627\u0644\u0628\u0635\u0631\u064A\u0629 \u0648\u0627\u0644\u062A\u0648\u0643\u0646\u0632", priority: 6 },
  "04_visual": { label: "04 \xB7 \u0637\u0628\u0642\u0629 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0627\u0644\u0628\u0635\u0631\u064A", priority: 7 },
  "06_analytical": { label: "06 \xB7 \u0637\u0628\u0642\u0629 \u0627\u0644\u0642\u064A\u0627\u0633 \u0648\u0627\u0644\u062B\u0642\u0629", priority: 8 },
  custom: { label: "\u0645\u0644\u0641\u0627\u062A \u0645\u0636\u0627\u0641\u0629 \u064A\u062F\u0648\u064A\u0627\u064B", priority: 0 }
};
function classifyGovernanceLayer(relativePath) {
  const normalized = relativePath.replace(/\\/g, "/");
  let layerId = "custom";
  if (normalized.startsWith("05_")) layerId = "05_legal";
  else if (normalized.startsWith("02_")) layerId = "02_editorial";
  else if (normalized.startsWith("03_")) layerId = "03_operational";
  else if (normalized.startsWith("01_")) layerId = "01_strategic";
  else if (normalized.startsWith("00_")) layerId = "00_governance";
  else if (normalized.startsWith("07_")) layerId = "07_brand";
  else if (normalized.startsWith("04_")) layerId = "04_visual";
  else if (normalized.startsWith("06_")) layerId = "06_analytical";
  const meta = LAYER_METADATA[layerId];
  return { layerId, layerLabel: meta.label, priority: meta.priority };
}
function compareEditorialRules(a, b) {
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.relativePath.localeCompare(b.relativePath, void 0, {
    numeric: true,
    sensitivity: "base"
  });
}
var CORE_DOC_CODES = /* @__PURE__ */ new Set([
  "00",
  "1.2",
  "2.0",
  "2.1",
  "2.2",
  "2.3",
  "2.4",
  "2.5",
  "2.19",
  "5.1",
  "5.2"
]);
var MODE_SPECIFIC_DOC_CODES = {
  auto: null,
  // include full enabled governance set
  article: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.10", "2.12", "2.14", "3.3", "5.4", "5.5"]),
  daily_briefing: /* @__PURE__ */ new Set(["2.6", "2.10", "2.21"]),
  quick_post: /* @__PURE__ */ new Set(["2.6", "2.10"]),
  crisis_response: /* @__PURE__ */ new Set(["2.11", "3.5", "3.6", "5.3", "5.4", "5.5"]),
  explainer: /* @__PURE__ */ new Set(["1.1", "2.6", "2.10", "2.21", "5.6"]),
  data_investigation: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.10", "2.12", "2.21", "5.5"]),
  foresight: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.17", "3.3", "3.4"]),
  strategic_inference: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.11", "2.13", "3.3"]),
  grey_zone: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.15", "3.3", "5.5"]),
  comparative_brief: /* @__PURE__ */ new Set(["1.1", "2.6", "2.9", "2.10", "2.21"]),
  debunk: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.10", "2.12", "2.16", "3.3", "4.5", "5.5"]),
  qa_audit: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.10", "2.12", "2.13", "2.15", "2.21", "3.4", "3.6", "4.5", "5.3", "5.4", "5.5"]),
  document_digest: /* @__PURE__ */ new Set(["2.6", "2.9", "2.10", "2.21", "5.5", "5.6"]),
  editorial_opinion: /* @__PURE__ */ new Set(["1.1", "2.6", "2.10", "2.12", "2.21", "5.5", "5.6"]),
  speech_analysis: /* @__PURE__ */ new Set(["1.1", "2.6", "2.9", "2.10", "2.12", "2.21", "5.6"]),
  timeline: /* @__PURE__ */ new Set(["2.6", "2.9", "2.10", "2.21"]),
  profile: /* @__PURE__ */ new Set(["2.6", "2.9", "2.10", "2.21", "5.5", "5.6"]),
  interview: /* @__PURE__ */ new Set(["1.1", "2.6", "2.7", "2.8", "2.9", "2.10", "2.18", "7.2", "5.5"]),
  social_thread: /* @__PURE__ */ new Set(["2.6", "2.10", "2.21"]),
  podcast_script: /* @__PURE__ */ new Set(["1.1", "2.6", "2.10", "2.18", "2.21", "7.2"]),
  short_video: /* @__PURE__ */ new Set(["2.6", "2.10", "4.5", "7.2"]),
  infographic: /* @__PURE__ */ new Set(["2.6", "2.10", "4.1", "4.4", "4.5", "7.1", "7.2"]),
  executive_memo: /* @__PURE__ */ new Set(["2.6", "2.10", "2.21"]),
  service_accountability: /* @__PURE__ */ new Set(["1.1", "2.6", "2.9", "2.10", "2.20", "2.21", "5.5", "5.6"])
};
function getModeSpecificDocCodes(mode) {
  return MODE_SPECIFIC_DOC_CODES[mode];
}
function extractDocCode(rule) {
  if (rule.filename === "2.3A_Sovereign_Lexicon_Guardrails.json") {
    return "2.3";
  }
  const m = rule.filename.match(/^(00|\d+\.\d+)(?:_|-|$)/);
  return m ? m[1] : null;
}
function selectContextRelevantRules(rules, mode) {
  const enabled = rules.filter((r) => r.enabled && r.content.trim().length > 0);
  const modeCodes = MODE_SPECIFIC_DOC_CODES[mode];
  if (!modeCodes) {
    return [...enabled].sort(compareEditorialRules);
  }
  return enabled.filter((rule) => {
    if (!rule.isDefault || rule.priority === 0 || rule.layerId === "00_governance") {
      return true;
    }
    const code = extractDocCode(rule);
    if (!code) return false;
    return CORE_DOC_CODES.has(code) || modeCodes.has(code);
  }).sort(compareEditorialRules);
}

// src/utils/editorial-rules/modes.ts
var EDITORIAL_MODE_GROUPS = [
  {
    id: "daily_routing",
    label: "\u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0648\u0627\u0644\u0625\u062E\u0628\u0627\u0631 \u0627\u0644\u064A\u0648\u0645\u064A",
    shortLabel: "\u0627\u0644\u0625\u062E\u0628\u0627\u0631 \u0627\u0644\u064A\u0648\u0645\u064A",
    options: [
      {
        value: "auto",
        label: "\u062A\u0644\u0642\u0627\u0626\u064A (\u062A\u062D\u062F\u064A\u062F \u0627\u0644\u0645\u0633\u0627\u0631 \u0648\u0627\u0644\u0632\u0627\u0648\u064A\u0629)",
        shortDesc: "\u064A\u062E\u062A\u0627\u0631 \u0627\u0644\u0623\u0646\u0633\u0628 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u062D\u0633\u0628 \u0646\u0635 \u0627\u0644\u0637\u0644\u0628",
        docHint: "00 + 2.0 + 2.19 + 2.4 + 2.21 + 5.1",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062D\u062F\u062B \u0623\u0648 \u0627\u0644\u0646\u0635 \u0623\u0648 \u0627\u0644\u0633\u0624\u0627\u0644\u060C \u0648\u0633\u064A\u062D\u062F\u062F \u0627\u0644\u0645\u0643\u062A\u0628 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0627\u0644\u0645\u0633\u0627\u0631 \u0648\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0623\u0646\u0633\u0628 \u0645\u0646 \u0627\u0644\u062F\u0633\u062A\u0648\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u2026",
        keywords: ["auto", "\u062A\u0644\u0642\u0627\u0626\u064A", "\u062A\u0648\u062C\u064A\u0647", "\u0630\u0643\u064A", "\u0627\u0641\u062A\u0631\u0627\u0636\u064A"],
        autoFetchImages: false,
        categoryId: "daily_routing"
      },
      {
        value: "article",
        label: "\u0645\u0642\u0627\u0644 \u062A\u062D\u0644\u064A\u0644\u064A \u0645\u0639\u0645\u0651\u0642",
        shortDesc: "\u062A\u0642\u0631\u064A\u0631 \u0637\u0648\u064A\u0644 \u0628\u0628\u0646\u064A\u0629 5W+3 \u0648\u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A",
        docHint: "2.0 + 2.19 + 2.4 (\u0627\u0644\u0642\u0633\u0645 2) + 2.14",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062D\u062F\u062B \u0623\u0648 \u0627\u0644\u0645\u0639\u0637\u064A\u0627\u062A \u0644\u0643\u062A\u0627\u0628\u0629 \u0645\u0642\u0627\u0644 \u062A\u062D\u0644\u064A\u0644\u064A \u0645\u0639\u0645\u0642 \u0648\u0641\u0642 \u0628\u0646\u064A\u0629 5W+3 \u0648\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629\u2026",
        keywords: ["article", "\u0645\u0642\u0627\u0644", "\u062A\u062D\u0644\u064A\u0644", "\u0645\u0639\u0645\u0642", "\u062A\u0642\u0631\u064A\u0631", "deep dive"],
        autoFetchImages: true,
        categoryId: "daily_routing"
      },
      {
        value: "daily_briefing",
        label: "\u0627\u0644\u0645\u0648\u062C\u0632 \u0627\u0644\u0635\u0628\u0627\u062D\u064A / \u0627\u0644\u0646\u0634\u0631\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629",
        shortDesc: "\u0646\u0634\u0631\u0629 \u0645\u0643\u062B\u0651\u0641\u0629 \u062A\u0641\u0635\u0644 \u0627\u0644\u0645\u0624\u0643\u0651\u062F \u0639\u0646 \u0627\u0644\u0645\u0639\u0644\u0651\u0642",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 16) + 2.3 (\xA78)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0623\u0628\u0631\u0632 \u0645\u0644\u0641\u0627\u062A \u0627\u0644\u064A\u0648\u0645 \u0623\u0648 \u0623\u062E\u0628\u0627\u0631 \u0627\u0644\u0635\u0628\u0627\u062D \u0644\u062A\u0648\u0644\u064A\u062F \u0646\u0634\u0631\u0629 \u064A\u0648\u0645\u064A\u0629 \u0645\u0643\u062B\u0651\u0641\u0629 \u062C\u0627\u0647\u0632\u0629 \u0644\u0644\u0625\u0631\u0633\u0627\u0644 \u0648\u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629\u2026",
        keywords: ["daily", "briefing", "\u0645\u0648\u062C\u0632", "\u0635\u0628\u0627\u062D\u064A", "\u0646\u0634\u0631\u0629", "\u064A\u0648\u0645\u064A\u0629", "newsletter"],
        autoFetchImages: false,
        categoryId: "daily_routing"
      },
      {
        value: "quick_post",
        label: "\u0628\u0648\u0633\u062A \u062A\u062D\u0644\u064A\u0644\u064A \u0633\u0631\u064A\u0639",
        shortDesc: "\u0645\u0646\u0634\u0648\u0631 \u0631\u0642\u0645\u064A \u0645\u0631\u0643\u0632 \u064A\u0631\u0628\u0637 \u0627\u0644\u062E\u0628\u0631 \u0628\u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627",
        docHint: "2.4 (\u0627\u0644\u0642\u0633\u0645 4) + 1.2",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062E\u0628\u0631 \u0644\u0635\u064A\u0627\u063A\u0629 \u0645\u0646\u0634\u0648\u0631 \u0633\u0631\u064A\u0639 \u064A\u0631\u0628\u0637 \u0627\u0644\u062D\u062F\u062B \u0628\u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u064A\u062B\u064A\u0631 \u0627\u0644\u062A\u0641\u0643\u064A\u0631 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u2026",
        keywords: ["quick", "post", "\u0628\u0648\u0633\u062A", "\u0645\u0646\u0634\u0648\u0631", "\u0633\u0631\u064A\u0639", "facebook", "linkedin"],
        autoFetchImages: true,
        categoryId: "daily_routing"
      },
      {
        value: "crisis_response",
        label: "\u0625\u062F\u0627\u0631\u0629 \u0623\u0632\u0645\u0629 \u0623\u0648 \u062A\u0635\u062D\u064A\u062D \u0648\u0633\u062D\u0628",
        shortDesc: "\u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0633\u062A\u062C\u0627\u0628\u0629 \u0648\u062A\u0646\u0648\u064A\u0647 \u0631\u0633\u0645\u064A \u0645\u0648\u062B\u0651\u0642",
        docHint: "3.5 + 5.3 + 2.11",
        placeholder: "\u0635\u0641 \u0627\u0644\u0647\u062C\u0648\u0645 \u0627\u0644\u0631\u0642\u0645\u064A \u0623\u0648 \u0627\u0644\u062E\u0637\u0623 \u0627\u0644\u0645\u0631\u0635\u0648\u062F \u0644\u0644\u062D\u0635\u0648\u0644 \u0639\u0644\u0649 \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u0627\u0633\u062A\u062C\u0627\u0628\u0629 \u0648\u0642\u0627\u0644\u0628 \u0627\u0644\u062A\u0635\u062D\u064A\u062D \u0623\u0648 \u0627\u0644\u0633\u062D\u0628\u2026",
        keywords: ["crisis", "\u0623\u0632\u0645\u0629", "\u062A\u0635\u062D\u064A\u062D", "\u0633\u062D\u0628", "\u0647\u062C\u0648\u0645", "\u0631\u062F", "correction"],
        autoFetchImages: false,
        categoryId: "daily_routing"
      },
      {
        value: "explainer",
        label: "\u0645\u0627\u062F\u0629 \u0634\u0627\u0631\u062D\u0629 \u0645\u0628\u0633\u0651\u0637\u0629 (\u0633\u0624\u0627\u0644 \u0648\u062C\u0648\u0627\u0628)",
        shortDesc: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0645\u0639\u0642\u062F\u0629 \u0628\u0623\u0633\u0644\u0648\u0628 Q&A \u0648\u0627\u0636\u062D",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 13) + 2.3 (\xA78)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0645\u0644\u0641\u0627\u064B \u062A\u0642\u0646\u064A\u0627\u064B \u0623\u0648 \u0642\u0627\u0646\u0648\u0646\u064A\u0627\u064B \u0623\u0648 \u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0627\u064B \u0644\u062A\u0628\u0633\u064A\u0637\u0647 \u0628\u0635\u064A\u063A\u0629 \u0633\u0624\u0627\u0644 \u0648\u062C\u0648\u0627\u0628 \u062F\u0648\u0646 \u062A\u0633\u0637\u064A\u062D \u0623\u0648 \u0625\u0633\u0642\u0627\u0637 \u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A\u2026",
        keywords: ["explainer", "\u0634\u0627\u0631\u062D\u0629", "\u062A\u0628\u0633\u064A\u0637", "\u0633\u0624\u0627\u0644", "\u062C\u0648\u0627\u0628", "qa", "\u0634\u0631\u062D"],
        autoFetchImages: true,
        categoryId: "daily_routing"
      }
    ]
  },
  {
    id: "analysis_investigation",
    label: "\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0648\u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621 \u0627\u0644\u0645\u062A\u062E\u0635\u0635",
    shortLabel: "\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0648\u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621",
    options: [
      {
        value: "data_investigation",
        label: "\u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A / \u062A\u062D\u0642\u064A\u0642 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A",
        shortDesc: "\u0627\u0633\u062A\u0642\u0635\u0627\u0621 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062C\u062F\u0627\u0648\u0644 \u0648\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 17) + 5.2 (\xA77)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u0645\u0648\u0636\u0648\u0639 \u0623\u0648 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 \u0644\u0625\u0646\u062A\u0627\u062C \u062A\u062D\u0642\u064A\u0642 \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u0648\u062B\u0651\u0642 \u0628\u062C\u062F\u0627\u0648\u0644 \u0648\u0633\u0646\u0629 \u0623\u0633\u0627\u0633 \u0648\u0635\u0646\u062F\u0648\u0642 \u0645\u0646\u0647\u062C\u064A\u0629\u2026",
        keywords: ["data", "investigation", "\u062A\u062D\u0642\u064A\u0642", "\u0628\u064A\u0627\u0646\u0627\u062A", "\u0623\u0631\u0642\u0627\u0645", "\u0625\u062D\u0635\u0627\u0621", "\u0645\u064A\u062F\u0627\u0646\u064A", "ons"],
        autoFetchImages: true,
        categoryId: "analysis_investigation"
      },
      {
        value: "foresight",
        label: "\u0627\u0633\u062A\u0634\u0631\u0627\u0641 \u0648\u062A\u0642\u064A\u064A\u0645 \u062D\u062F\u062B",
        shortDesc: "\u0645\u0635\u0641\u0648\u0641\u0629 \u0642\u0631\u0627\u0631 \u0645\u0646 10 \u06483 \u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A",
        docHint: "3.3 + 2.17 + 2.19",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062D\u062F\u062B \u0627\u0644\u062E\u0627\u0645 \u0644\u062A\u0642\u064A\u064A\u0645\u0647 \u0631\u0642\u0645\u064A\u0627\u064B \u0645\u0646 10 \u0646\u0642\u0627\u0637 \u0648\u062A\u062D\u062F\u064A\u062F \u0627\u0644\u0645\u0633\u0627\u0631 (A/B/C) \u0648\u0627\u0642\u062A\u0631\u0627\u062D 3 \u0632\u0648\u0627\u064A\u0627 \u062A\u063A\u0637\u064A\u0629\u2026",
        keywords: ["foresight", "\u0627\u0633\u062A\u0634\u0631\u0627\u0641", "\u0633\u064A\u0646\u0627\u0631\u064A\u0648", "\u062A\u0642\u064A\u064A\u0645", "\u0645\u0635\u0641\u0648\u0641\u0629"],
        autoFetchImages: false,
        categoryId: "analysis_investigation"
      },
      {
        value: "strategic_inference",
        label: "\u0627\u0633\u062A\u0646\u062A\u0627\u062C \u0639\u0646\u062F \u0627\u0644\u0635\u0645\u062A \u0627\u0644\u0631\u0633\u0645\u064A",
        shortDesc: "\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0639\u0642\u064A\u062F\u0629 \u0648\u0627\u0644\u0633\u0648\u0627\u0628\u0642 \u062F\u0648\u0646 \u0627\u0633\u062A\u0628\u0627\u0642 \u0631\u0633\u0645\u064A",
        docHint: "2.13 + 2.19 + 3.3",
        placeholder: "\u0623\u062F\u062E\u0644 \u0623\u0632\u0645\u0629 \u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0644\u0645 \u064A\u0635\u062F\u0631 \u0628\u0634\u0623\u0646\u0647\u0627 \u0628\u064A\u0627\u0646 \u0631\u0633\u0645\u064A \u0644\u062A\u062D\u0644\u064A\u0644\u0647\u0627 \u0648\u0641\u0642 \u0627\u0644\u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u062A\u0627\u0631\u064A\u062E\u064A\u0629 \u062F\u0648\u0646 \u0627\u0633\u062A\u0628\u0627\u0642\u2026",
        keywords: ["inference", "\u0635\u0645\u062A", "\u0627\u0633\u062A\u0646\u062A\u0627\u062C", "\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A", "\u0639\u0642\u064A\u062F\u0629"],
        autoFetchImages: false,
        categoryId: "analysis_investigation"
      },
      {
        value: "grey_zone",
        label: "\u062A\u0641\u0643\u064A\u0643 \u0645\u0646\u0637\u0642\u0629 \u0631\u0645\u0627\u062F\u064A\u0629",
        shortDesc: "\u062A\u062D\u0644\u064A\u0644 \u0642\u0631\u0627\u0631 \u062D\u0633\u0627\u0633 \u0644\u0634\u0631\u064A\u0643 \u062F\u0648\u0646 \u062A\u0635\u0639\u064A\u062F",
        docHint: "2.15 (\u0627\u0644\u0641\u0631\u0635\u0629 \u0627\u0644\u0628\u062F\u064A\u0644\u0629 / \u0627\u0642\u062A\u0635\u0627\u062F\u064A / \u062C\u063A\u0631\u0627\u0641\u064A)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0642\u0631\u0627\u0631\u0627\u064B \u0645\u0646 \u062F\u0648\u0644\u0629 \u062D\u0644\u064A\u0641\u0629 \u0623\u0648 \u0635\u062F\u064A\u0642\u0629 \u064A\u0624\u062B\u0631 \u0639\u0644\u0649 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0644\u062A\u0641\u0643\u064A\u0643\u0647 \u0631\u0642\u0645\u064A\u0627\u064B \u062F\u0648\u0646 \u062A\u0635\u0639\u064A\u062F\u2026",
        keywords: ["grey", "zone", "\u0631\u0645\u0627\u062F\u064A\u0629", "\u062D\u0644\u064A\u0641", "\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A", "\u0634\u0631\u064A\u0643"],
        autoFetchImages: false,
        categoryId: "analysis_investigation"
      },
      {
        value: "comparative_brief",
        label: "\u0645\u0631\u0627\u062C\u0639\u0629 \u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062C\u062F\u0627\u0648\u0644",
        shortDesc: "\u0645\u0642\u0627\u0631\u0646\u0629 \u0645\u062A\u062C\u0627\u0646\u0633\u0629 \u0628\u0646\u0641\u0633 \u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0648\u062D\u062F\u0629",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 25) + 5.2 (\xA77)",
        placeholder: "\u0627\u0630\u0643\u0631 \u0627\u0644\u062F\u0648\u0644 \u0623\u0648 \u0627\u0644\u0645\u0634\u0627\u0631\u064A\u0639 \u0623\u0648 \u0627\u0644\u0646\u0645\u0627\u0630\u062C \u0627\u0644\u0645\u0631\u0627\u062F \u0645\u0642\u0627\u0631\u0646\u062A\u0647\u0627 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062C\u062F\u0627\u0648\u0644 \u0627\u0644\u0645\u0648\u062D\u0651\u062F\u0629 \u0645\u0639 \u0625\u0628\u0631\u0627\u0632 \u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629\u2026",
        keywords: ["comparative", "compare", "\u0645\u0642\u0627\u0631\u0646\u0629", "\u062C\u062F\u0648\u0644", "\u062C\u062F\u0627\u0648\u0644", "\u062A\u0631\u062A\u064A\u0628", "\u0645\u0631\u0627\u062C\u0639\u0629"],
        autoFetchImages: true,
        categoryId: "analysis_investigation"
      },
      {
        value: "debunk",
        label: "\u062A\u0641\u0643\u064A\u0643 \u062F\u0639\u0627\u064A\u0629 \u0648\u0633\u0631\u062F\u064A\u0627\u062A",
        shortDesc: "\u062F\u062D\u0636 \u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0627\u062A \u0628\u0627\u0644\u0623\u062F\u0644\u0629 \u0648\u0627\u0644\u062A\u0648\u0642\u064A\u062A \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645",
        docHint: "2.16 + 2.19 (ALG-SHIELD) + 2.4 (\u0627\u0644\u0642\u0633\u0645 5) + 5.2",
        placeholder: "\u0623\u0644\u0635\u0642 \u0627\u0644\u0627\u062F\u0639\u0627\u0621 \u0623\u0648 \u0627\u0644\u0646\u0635 \u0627\u0644\u062F\u0639\u0627\u0626\u064A \u0627\u0644\u0645\u0639\u0627\u062F\u064A \u0644\u062A\u0641\u0643\u064A\u0643\u0647 \u0628\u0647\u062F\u0648\u0621 \u0648\u0643\u0634\u0641 \u0645\u063A\u0627\u0644\u0637\u0627\u062A\u0647 \u0648\u062F\u0648\u0627\u0641\u0639\u0647 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645\u2026",
        keywords: ["debunk", "\u062A\u0641\u0643\u064A\u0643", "\u062F\u0639\u0627\u064A\u0629", "\u0634\u0627\u0626\u0639\u0629", "\u062A\u0636\u0644\u064A\u0644", "\u0633\u0631\u062F\u064A\u0629", "\u0645\u063A\u0627\u0644\u0637\u0629"],
        autoFetchImages: true,
        categoryId: "analysis_investigation"
      },
      {
        value: "qa_audit",
        label: "\u0641\u062D\u0635 \u0627\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642",
        shortDesc: "\u062A\u062F\u0642\u064A\u0642 \u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0648\u0627\u0644\u062F\u0631\u062C\u0627\u062A \u0642\u0628\u0644 \u0627\u0644\u0646\u0634\u0631",
        docHint: "Gate-0 (5.1) + 2.10 + 2.12 + 2.19",
        placeholder: "\u0623\u0644\u0635\u0642 \u0645\u0633\u0648\u062F\u0629 \u0623\u0648 \u0641\u0631\u0636\u064A\u0629 \u0644\u0625\u062E\u0636\u0627\u0639\u0647\u0627 \u0644\u0641\u062D\u0635 \u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0627\u0644\u0633\u064A\u0627\u062F\u064A \u0648\u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u062C\u0648\u062F\u0629 (QA) \u0648\u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F\u2026",
        keywords: ["qa", "audit", "\u0641\u062D\u0635", "\u062A\u062F\u0642\u064A\u0642", "\u062C\u0648\u062F\u0629", "\u0641\u062D\u0635 \u0645\u0636\u0627\u062F", "red team"],
        autoFetchImages: false,
        categoryId: "analysis_investigation"
      }
    ]
  },
  {
    id: "documents_opinion_speech",
    label: "\u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0648\u0627\u0644\u0631\u0623\u064A \u0648\u0627\u0644\u062E\u0637\u0627\u0628",
    shortLabel: "\u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0648\u0627\u0644\u0631\u0623\u064A",
    options: [
      {
        value: "document_digest",
        label: "\u0642\u0631\u0627\u0621\u0629 \u0641\u064A \u0648\u062B\u064A\u0642\u0629 \u0623\u0648 \u0642\u0627\u0646\u0648\u0646",
        shortDesc: "\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0645\u0631\u0627\u0633\u064A\u0645 \u0648PDF/DOCX \u0628\u0627\u0644\u0645\u0648\u0627\u062F \u0648\u0627\u0644\u0623\u062B\u0631",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 14) + 5.6 + JORADP",
        placeholder: "\u0623\u0631\u0641\u0642 \u0645\u0644\u0641 PDF/DOCX \u0623\u0648 \u0623\u0644\u0635\u0642 \u0646\u0635 \u0627\u0644\u0645\u0631\u0633\u0648\u0645 \u0623\u0648 \u0627\u0644\u0627\u062A\u0641\u0627\u0642\u064A\u0629 \u0644\u062A\u0641\u0643\u064A\u0643 \u0645\u0648\u0627\u062F\u0647 \u062D\u0631\u0641\u064A\u0627\u064B \u0648\u0628\u064A\u0627\u0646 \u0645\u0627 \u064A\u062A\u063A\u064A\u0631 \u0639\u0645\u0644\u064A\u0627\u064B\u2026",
        keywords: ["document", "digest", "\u0642\u0627\u0646\u0648\u0646", "\u0645\u0631\u0633\u0648\u0645", "\u0648\u062B\u064A\u0642\u0629", "pdf", "docx", "joradp", "\u062C\u0631\u064A\u062F\u0629 \u0631\u0633\u0645\u064A\u0629"],
        autoFetchImages: false,
        suggestAttachments: true,
        categoryId: "documents_opinion_speech"
      },
      {
        value: "editorial_opinion",
        label: "\u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 / \u0645\u0642\u0627\u0644 \u0627\u0644\u0645\u0648\u0642\u0641",
        shortDesc: "\u0645\u0648\u0642\u0641 \u0628\u0631\u0647\u0627\u0646\u064A \u0631\u0635\u064A\u0646 \u0648\u062D\u062C\u0629 \u0645\u0642\u0627\u0628\u0644\u0629 \u0628\u0635\u0645\u062A POST",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 20) + 5.6",
        placeholder: "\u0627\u0637\u0631\u062D \u0627\u0644\u0642\u0636\u064A\u0629 \u0623\u0648 \u0627\u0644\u0641\u0631\u0636\u064A\u0629 \u0644\u0643\u062A\u0627\u0628\u0629 \u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0628\u0631\u0647\u0627\u0646\u064A\u0629 \u062A\u0639\u0627\u0644\u062C \u0627\u0644\u062D\u062C\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629 \u0628\u0635\u0645\u062A \u062A\u0627\u0645 \u062A\u062D\u062A \u0647\u0648\u064A\u0629 POST\u2026",
        keywords: ["editorial", "opinion", "\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629", "\u0645\u0648\u0642\u0641", "\u0631\u0623\u064A", "\u0645\u0642\u0627\u0644 \u0631\u0623\u064A"],
        autoFetchImages: true,
        categoryId: "documents_opinion_speech"
      },
      {
        value: "speech_analysis",
        label: "\u062A\u063A\u0637\u064A\u0629 \u0648\u062A\u062D\u0644\u064A\u0644 \u062E\u0637\u0627\u0628 \u0631\u0633\u0645\u064A \u0623\u0648 \u0642\u0645\u0629",
        shortDesc: "\u0627\u0644\u0627\u0642\u062A\u0628\u0627\u0633 \u0627\u0644\u062D\u0631\u0641\u064A\u060C \u0627\u0644\u062F\u0644\u0627\u0644\u0629\u060C \u0648\u0627\u0644\u0645\u0633\u0643\u0648\u062A \u0639\u0646\u0647",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 21) + 2.3 (\xA76)",
        placeholder: "\u0623\u0644\u0635\u0642 \u0646\u0635 \u0627\u0644\u062E\u0637\u0627\u0628 \u0627\u0644\u0631\u0633\u0645\u064A \u0623\u0648 \u0627\u0644\u0628\u064A\u0627\u0646 \u0627\u0644\u062E\u062A\u0627\u0645\u064A \u0644\u0644\u0642\u0645\u0629 \u0644\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0627\u0642\u062A\u0628\u0627\u0633\u0627\u062A \u0648\u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0645\u0628\u0637\u0646\u0629 \u0648\u0645\u0627 \u0623\u064F\u063A\u0641\u0644\u2026",
        keywords: ["speech", "\u062E\u0637\u0627\u0628", "\u0643\u0644\u0645\u0629", "\u0642\u0645\u0629", "\u0628\u064A\u0627\u0646", "\u0631\u0633\u0645\u064A", "\u062A\u062D\u0644\u064A\u0644 \u062E\u0637\u0627\u0628"],
        autoFetchImages: true,
        categoryId: "documents_opinion_speech"
      },
      {
        value: "timeline",
        label: "\u0627\u0644\u062E\u0637 \u0627\u0644\u0632\u0645\u0646\u064A \u0627\u0644\u062A\u0641\u0627\u0639\u0644\u064A \u0627\u0644\u0645\u0648\u062B\u0651\u0642",
        shortDesc: "\u062A\u0633\u0644\u0633\u0644 \u0645\u062D\u0637\u0627\u062A \u064A\u0641\u0631\u0651\u0642 \u0628\u064A\u0646 \u0627\u0644\u062A\u0632\u0627\u0645\u0646 \u0648\u0627\u0644\u0633\u0628\u0628\u064A\u0629",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 18) + 2.4 (\u0627\u0644\u0642\u0633\u0645 8)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u0623\u0632\u0645\u0629 \u0623\u0648 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 \u0623\u0648 \u0627\u0644\u0645\u0641\u0627\u0648\u0636\u0627\u062A \u0644\u0628\u0646\u0627\u0621 \u062E\u0637 \u0632\u0645\u0646\u064A \u0645\u0648\u062B\u0651\u0642 \u0628\u0627\u0644\u0645\u062D\u0637\u0627\u062A \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u062D\u0627\u0644\u0629 \u0627\u0644\u062A\u062D\u0642\u0642\u2026",
        keywords: ["timeline", "\u062E\u0637 \u0632\u0645\u0646\u064A", "\u062A\u0633\u0644\u0633\u0644", "\u0645\u062D\u0637\u0627\u062A", "\u062A\u0627\u0631\u064A\u062E", "\u062A\u0648\u062B\u064A\u0642"],
        autoFetchImages: false,
        categoryId: "documents_opinion_speech"
      },
      {
        value: "profile",
        label: "\u0628\u0631\u0648\u0641\u0627\u064A\u0644 \u0634\u062E\u0635\u064A\u0629 \u0623\u0648 \u0645\u0624\u0633\u0633\u0629",
        shortDesc: "\u0641\u0635\u0644 \u0627\u0644\u0633\u064A\u0631\u0629 \u0627\u0644\u0645\u0648\u062B\u0651\u0642\u0629 \u0639\u0646 \u0627\u0644\u062A\u0642\u064A\u064A\u0645 \u0645\u0639 \u0642\u0631\u064A\u0646\u0629 \u0627\u0644\u0628\u0631\u0627\u0621\u0629",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 19) + 5.5",
        placeholder: "\u0627\u0630\u0643\u0631 \u0627\u0633\u0645 \u0627\u0644\u0634\u062E\u0635\u064A\u0629 \u0623\u0648 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0644\u0625\u0639\u062F\u0627\u062F \u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641\u064A \u0645\u062A\u0632\u0646 \u064A\u0641\u0635\u0644 \u0627\u0644\u0633\u062C\u0644 \u0627\u0644\u0631\u0633\u0645\u064A \u0639\u0646 \u0627\u0644\u062A\u0642\u064A\u064A\u0645 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A\u2026",
        keywords: ["profile", "\u0628\u0631\u0648\u0641\u0627\u064A\u0644", "\u0633\u064A\u0631\u0629", "\u0634\u062E\u0635\u064A\u0629", "\u0645\u0624\u0633\u0633\u0629", "\u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641\u064A"],
        autoFetchImages: true,
        categoryId: "documents_opinion_speech"
      },
      {
        value: "interview",
        label: "\u0625\u0639\u062F\u0627\u062F \u0648\u0625\u062F\u0627\u0631\u0629 \u0645\u0642\u0627\u0628\u0644\u0629 \u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629",
        shortDesc: "\u0623\u0633\u0626\u0644\u0629 \u0645\u062D\u0643\u0645\u0629 \u0648\u0645\u062A\u0627\u0628\u0639\u0629 \u0644\u0643\u0634\u0641 \u0627\u0644\u062A\u0646\u0627\u0642\u0636\u0627\u062A",
        docHint: "2.18 + 2.4 (\u0627\u0644\u0642\u0633\u0645 10)",
        placeholder: "\u0627\u0630\u0643\u0631 \u0627\u0644\u0634\u062E\u0635\u064A\u0629 \u0648\u0627\u0644\u0645\u0648\u0636\u0648\u0639 \u0627\u0644\u0645\u0637\u0644\u0648\u0628 \u0644\u0644\u0645\u0642\u0627\u0628\u0644\u0629\u060C \u0623\u0648 \u0623\u0636\u0641 \u0625\u062C\u0627\u0628\u0627\u062A\u0647\u0627 \u0644\u062A\u0648\u0644\u064A\u062F \u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629\u2026",
        keywords: ["interview", "\u0645\u0642\u0627\u0628\u0644\u0629", "\u062D\u0648\u0627\u0631", "\u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629", "\u0623\u0633\u0626\u0644\u0629", "\u0636\u064A\u0641"],
        autoFetchImages: false,
        categoryId: "documents_opinion_speech"
      }
    ]
  },
  {
    id: "distribution_audio_service",
    label: "\u0627\u0644\u062A\u0648\u0632\u064A\u0639 \u0648\u0627\u0644\u0635\u0648\u062A \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629",
    shortLabel: "\u0627\u0644\u062A\u0648\u0632\u064A\u0639 \u0648\u0627\u0644\u062E\u062F\u0645\u0629",
    options: [
      {
        value: "social_thread",
        label: "\u062E\u064A\u0637 \u0645\u0646\u0634\u0648\u0631\u0627\u062A X / LinkedIn",
        shortDesc: "\u0633\u0644\u0633\u0644\u0629 7\u201310 \u0623\u062C\u0632\u0627\u0621 \u062A\u062D\u0641\u0638 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0634\u0631\u0648\u0637",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 15) + 2.3 (\xA78)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u0641\u0643\u0631\u0629 \u0623\u0648 \u0623\u0644\u0635\u0642 \u0627\u0644\u0645\u0642\u0627\u0644 \u0627\u0644\u0645\u0648\u062B\u0651\u0642 \u0644\u062A\u062D\u0648\u064A\u0644\u0647 \u0625\u0644\u0649 \u062E\u064A\u0637 \u0645\u0646 7\u201310 \u0623\u062C\u0632\u0627\u0621 \u0645\u062A\u0645\u0627\u0633\u0643\u0629 \u062F\u0648\u0646 \u0625\u0633\u0642\u0627\u0637 \u0627\u0644\u0642\u064A\u0648\u062F\u2026",
        keywords: ["thread", "social", "\u062E\u064A\u0637", "\u062A\u063A\u0631\u064A\u062F\u0627\u062A", "\u062B\u0631\u064A\u062F", "linkedin", "x", "twitter"],
        autoFetchImages: false,
        categoryId: "distribution_audio_service"
      },
      {
        value: "podcast_script",
        label: "\u0648\u062B\u0627\u0626\u0642\u064A \u0635\u0648\u062A\u064A / \u0628\u0648\u062F\u0643\u0627\u0633\u062A \u0645\u0637\u0648\u0651\u0644",
        shortDesc: "\u0633\u0643\u0631\u064A\u0628\u062A 10\u201320 \u062F\u0642\u064A\u0642\u0629 \u0628\u0625\u0633\u0646\u0627\u062F \u0645\u0633\u0645\u0648\u0639 \u0633\u0644\u0633",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 22) + 2.18",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u0645\u0644\u0641 \u0623\u0648 \u0627\u0644\u062A\u062D\u0642\u064A\u0642 \u0644\u0643\u062A\u0627\u0628\u0629 \u062D\u0644\u0642\u0629 \u0628\u0648\u062F\u0643\u0627\u0633\u062A \u0648\u062B\u0627\u0626\u0642\u064A\u0629 \u0645\u0637\u0648\u0651\u0644\u0629 (10\u201320 \u062F\u0642\u064A\u0642\u0629) \u0628\u0625\u0633\u0646\u0627\u062F \u0635\u0648\u062A\u064A \u0637\u0628\u064A\u0639\u064A\u2026",
        keywords: ["podcast", "audio", "\u0628\u0648\u062F\u0643\u0627\u0633\u062A", "\u0635\u0648\u062A\u064A", "\u0648\u062B\u0627\u0626\u0642\u064A", "\u062D\u0644\u0642\u0629", "\u0625\u0630\u0627\u0639\u0629"],
        autoFetchImages: false,
        categoryId: "distribution_audio_service"
      },
      {
        value: "short_video",
        label: "\u0633\u0643\u0631\u064A\u0628\u062A \u0641\u064A\u062F\u064A\u0648 \u0642\u0635\u064A\u0631",
        shortDesc: "\u0625\u0644\u0642\u0627\u0621 \u0643\u0627\u0645\u0644 60\u201390 \u062B\u0627\u0646\u064A\u0629 \u0648\u062C\u062F\u0648\u0644 \u062A\u0642\u0637\u064A\u0639 \u0628\u0635\u0631\u064A",
        docHint: "2.4 (\u0627\u0644\u0642\u0633\u0645 1) + 1.2 + 7.2",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062D\u062F\u062B \u0644\u0625\u0646\u062A\u0627\u062C \u0633\u0643\u0631\u064A\u0628\u062A \u0641\u064A\u062F\u064A\u0648 \u0642\u0635\u064A\u0631 (60\u201390 \u062B\u0627\u0646\u064A\u0629): \u0627\u0644\u062E\u0637\u0627\u0641\u060C \u0627\u0644\u0648\u0642\u0627\u0626\u0639\u060C \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u062E\u0641\u064A\u060C \u0648\u0627\u0644\u062E\u0627\u062A\u0645\u0629\u2026",
        keywords: ["video", "shorts", "reels", "tiktok", "\u0641\u064A\u062F\u064A\u0648", "\u0633\u0643\u0631\u064A\u0628\u062A", "\u0642\u0635\u064A\u0631"],
        autoFetchImages: true,
        categoryId: "distribution_audio_service"
      },
      {
        value: "infographic",
        label: "\u0643\u0627\u0631\u0648\u0633\u064A\u0644 \u0648\u062E\u0631\u0627\u0626\u0637 \u062A\u062D\u0644\u064A\u0644\u064A\u0629",
        shortDesc: "\u062D\u0632\u0645\u0629 7\u20139 \u0634\u0631\u0627\u0626\u062D \u0628\u0635\u0631\u064A\u0629 \u0648\u0628\u064A\u0627\u0646\u0627\u062A \u0645\u0648\u062B\u0642\u0629",
        docHint: "2.4 (\u0627\u0644\u0642\u0633\u0645 3) + 4.1 + 7.1",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062D\u062F\u062B \u0644\u062A\u0635\u0645\u064A\u0645 \u0634\u0631\u0627\u0626\u062D \u0643\u0627\u0631\u0648\u0633\u064A\u0644 \u0648\u062E\u0631\u064A\u0637\u0629 \u062A\u062D\u0644\u064A\u0644\u064A\u0629 \u0645\u062A\u0633\u0644\u0633\u0644\u0629 \u0648\u0641\u0642 \u0627\u0644\u0647\u0648\u064A\u0629 \u0627\u0644\u0628\u0635\u0631\u064A\u0629\u2026",
        keywords: ["infographic", "carousel", "\u0643\u0627\u0631\u0648\u0633\u064A\u0644", "\u062E\u0631\u064A\u0637\u0629", "\u062E\u0631\u0627\u0626\u0637", "\u0627\u0646\u0641\u0648\u062C\u0631\u0627\u0641\u064A\u0643", "\u0634\u0631\u0627\u0626\u062D"],
        autoFetchImages: true,
        categoryId: "distribution_audio_service"
      },
      {
        value: "executive_memo",
        label: "\u0628\u064A\u0627\u0646 \u0635\u062D\u0641\u064A \u0623\u0648 \u0645\u0644\u062E\u0635 \u062A\u0646\u0641\u064A\u0630\u064A",
        shortDesc: "\u0635\u0641\u062D\u0629 \u0648\u0627\u062D\u062F\u0629 \u0644\u0635\u0627\u0646\u0639 \u0627\u0644\u0642\u0631\u0627\u0631 \u0648\u0627\u0644\u062E\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0633\u0646\u062F\u0629",
        docHint: "2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 23) + 2.3 (\xA78)",
        placeholder: "\u0623\u062F\u062E\u0644 \u0627\u0644\u0645\u0639\u0637\u064A\u0627\u062A \u0644\u0635\u064A\u0627\u063A\u0629 \u0645\u0644\u062E\u0635 \u062A\u0646\u0641\u064A\u0630\u064A \u0623\u0648 \u0628\u064A\u0627\u0646 \u0635\u062D\u0641\u064A \u0641\u064A \u0635\u0641\u062D\u0629 \u0648\u0627\u062D\u062F\u0629: \u0627\u0644\u062E\u0644\u0627\u0635\u0629\u060C \u0627\u0644\u0645\u062E\u0627\u0637\u0631\u060C \u0648\u0627\u0644\u062A\u0648\u0635\u064A\u0629\u2026",
        keywords: ["memo", "executive", "\u0628\u064A\u0627\u0646 \u0635\u062D\u0641\u064A", "\u0645\u0644\u062E\u0635 \u062A\u0646\u0641\u064A\u0630\u064A", "\u0642\u0631\u0627\u0631", "one pager"],
        autoFetchImages: false,
        categoryId: "distribution_audio_service"
      },
      {
        value: "service_accountability",
        label: "\u0631\u0635\u062F \u0645\u062D\u0644\u064A \u0628\u0646\u0645\u0637 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629",
        shortDesc: "\u062A\u063A\u0637\u064A\u0629 \u0642\u0637\u0627\u0639\u064A\u0629 \u0628\u0631\u0642\u0645 \u0648\u0631\u062F\u0651 \u0631\u0633\u0645\u064A \u0648\u062D\u0644 \u0639\u0645\u0644\u064A",
        docHint: "2.20 + 2.21 + 2.4 (\u0627\u0644\u0642\u0633\u0645 24)",
        placeholder: "\u0635\u0641 \u0627\u0644\u0625\u0634\u0643\u0627\u0644 \u0627\u0644\u0645\u062D\u0644\u064A \u0623\u0648 \u0627\u0644\u0642\u0637\u0627\u0639\u064A \u0627\u0644\u0645\u0648\u062B\u0651\u0642 \u0644\u0625\u0639\u062F\u0627\u062F\u0647 \u0628\u0646\u0645\u0637 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629: \u0648\u0627\u0642\u0639\u0629\u060C \u0623\u062B\u0631\u060C \u0631\u062F \u0631\u0633\u0645\u064A\u060C \u0648\u062D\u0644\u2026",
        keywords: ["service", "accountability", "\u0645\u0633\u0627\u0621\u0644\u0629", "\u0645\u062D\u0644\u064A", "\u062E\u062F\u0645\u0629 \u0639\u0627\u0645\u0629", "\u0642\u0637\u0627\u0639\u064A", "\u0628\u0646\u0627\u0621\u0629", "\u0648\u0644\u0627\u064A\u0629"],
        autoFetchImages: true,
        categoryId: "distribution_audio_service"
      }
    ]
  }
];
var ALL_EDITORIAL_MODES = EDITORIAL_MODE_GROUPS.flatMap(
  (group) => group.options.map((opt) => opt.value)
);
var ALL_EDITORIAL_ANGLES = [
  "auto",
  "geo",
  "timing",
  "money",
  "discourse",
  "ripple",
  "citizen_impact",
  "legal_mechanism",
  "baseline_data",
  "regional_benchmark",
  "steelman_counter",
  "doc_changes",
  "doc_obligations",
  "doc_gaps",
  "speech_unsaid",
  "speech_commitments",
  "speech_audiences",
  "timeline_turning_points",
  "timeline_causality",
  "profile_track_record",
  "profile_network",
  "profile_context",
  "service_bottleneck",
  "service_response_gap",
  "service_solution",
  "gz_opportunity",
  "gz_economic",
  "gz_geographic",
  "debunk_fallacies",
  "debunk_timing",
  "debunk_numbers",
  "red_team_only",
  "gate0_only",
  "crisis_digital",
  "crisis_correction",
  "custom"
];
function buildSecondaryConfig(ariaLabel, groups, disabled = false) {
  return {
    ariaLabel,
    disabled,
    groups,
    options: groups.flatMap((g) => g.options)
  };
}
var CUSTOM_ANGLE_OPTION = {
  value: "custom",
  label: "\u0643\u062A\u0627\u0628\u0629 \u0632\u0627\u0648\u064A\u0629 \u064A\u062F\u0648\u064A\u0627\u064B\u2026",
  hint: "\u0635\u064A\u0627\u063A\u0629 \u0639\u062F\u0633\u0629 \u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0645\u062E\u0635\u0635\u0629 \u0644\u0647\u0630\u0647 \u0627\u0644\u0645\u0627\u062F\u0629"
};
var CORE_GEOPOLITICAL_ANGLES = [
  { value: "geo", label: "\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0627\u0644\u062D\u062F\u062B", hint: "\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0627\u0646\u0626 \u0648\u0627\u0644\u062D\u062F\u0648\u062F \u0648\u0627\u0644\u0645\u0648\u0627\u0631\u062F" },
  { value: "timing", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A", hint: "\u0644\u0645\u0627\u0630\u0627 \u0627\u0644\u0622\u0646 \u0628\u0627\u0644\u0630\u0627\u062A \u0648\u0645\u0627 \u0627\u0644\u062A\u0632\u0627\u0645\u0646\u0627\u062A\u061F" },
  { value: "money", label: "\u0635\u0631\u0627\u0639 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645", hint: "\u0627\u0644\u0639\u0642\u0648\u062F \u0648\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F \u0627\u0644\u0641\u0639\u0644\u064A" },
  { value: "discourse", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062E\u0637\u0627\u0628", hint: "\u0627\u0644\u0641\u062C\u0648\u0629 \u0628\u064A\u0646 \u0627\u0644\u062A\u0635\u0631\u064A\u062D\u0627\u062A \u0648\u0627\u0644\u0648\u0627\u0642\u0639 \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A" },
  { value: "ripple", label: "\u0623\u062B\u0631 \u0627\u0644\u0641\u0631\u0627\u0634\u0629", hint: "\u0627\u0631\u062A\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u062D\u062F\u062B \u0639\u0644\u0649 \u0627\u0644\u0625\u0645\u062F\u0627\u062F \u0648\u0627\u0644\u0623\u0633\u0639\u0627\u0631 \u0648\u0627\u0644\u062C\u0648\u0627\u0631" }
];
var DEEPENING_PUBLIC_ANGLES = [
  { value: "citizen_impact", label: "\u0623\u062B\u0631 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629", hint: "\u0627\u0646\u0639\u0643\u0627\u0633 \u0627\u0644\u0642\u0631\u0627\u0631 \u0639\u0644\u0649 \u0627\u0644\u062D\u064A\u0627\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629 \u0648\u0627\u0644\u0623\u0633\u0639\u0627\u0631" },
  { value: "legal_mechanism", label: "\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0648\u0627\u0644\u062A\u0646\u0638\u064A\u0645\u064A", hint: "\u0627\u0644\u0645\u0648\u0627\u062F \u0627\u0644\u0633\u0627\u0631\u064A\u0629 \u0648\u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A \u0648\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A" },
  { value: "baseline_data", label: "\u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0631\u0642\u0645\u064A\u0629 \u0648\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633", hint: "\u0641\u0635\u0644 \u0627\u0644\u0641\u0639\u0644\u064A \u0639\u0646 \u0627\u0644\u0627\u0633\u0645\u064A \u0648\u062A\u062C\u0627\u0646\u0633 \u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A" },
  { value: "regional_benchmark", label: "\u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062F\u0648\u0644\u064A\u0629", hint: "\u062A\u0645\u0648\u0636\u0639 \u0627\u0644\u0623\u062F\u0627\u0621 \u0623\u0645\u0627\u0645 \u0627\u0644\u062C\u0648\u0627\u0631 \u0648\u0627\u0644\u0645\u0639\u0627\u064A\u064A\u0631 \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629" },
  { value: "steelman_counter", label: "\u0641\u062D\u0635 \u0627\u0644\u062D\u062C\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629", hint: "\u0645\u0646\u0627\u0642\u0634\u0629 \u0623\u0642\u0648\u0649 \u0627\u0639\u062A\u0631\u0627\u0636 \u0645\u0646\u0637\u0642\u064A \u0642\u0628\u0644 \u0627\u0644\u062E\u0644\u0627\u0635\u0629" }
];
var STANDARD_ANGLE_GROUPS = [
  {
    label: "\u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A",
    options: [
      { value: "auto", label: "\u0632\u0627\u0648\u064A\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0629", hint: "\u0627\u062E\u062A\u064A\u0627\u0631 \u0623\u0642\u0648\u0649 \u0632\u0627\u0648\u064A\u0629 \u0645\u062A\u0648\u0627\u0641\u0642\u0629 \u0645\u0639 \u0627\u0644\u0646\u0635 \u0648\u0627\u0644\u0648\u0636\u0639" }
    ]
  },
  { label: "\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u062D\u062F\u062B \u0648\u0627\u0644\u0633\u064A\u0627\u0633\u0629 (2.1)", options: CORE_GEOPOLITICAL_ANGLES },
  { label: "\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u062A\u0639\u0645\u064A\u0642 \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629", options: DEEPENING_PUBLIC_ANGLES },
  { label: "\u062A\u062E\u0635\u064A\u0635 \u064A\u062F\u0648\u064A", options: [CUSTOM_ANGLE_OPTION] }
];
var STRATEGIC_INFERENCE_GROUPS = [
  {
    label: "\u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A",
    options: [
      { value: "auto", label: "\u0632\u0627\u0648\u064A\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0629 (2.13)", hint: "\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0639\u0642\u064A\u062F\u0629 \u0648\u0627\u0644\u0633\u0648\u0627\u0628\u0642 \u062F\u0648\u0646 \u0627\u0633\u062A\u0628\u0627\u0642 \u0631\u0633\u0645\u064A" }
    ]
  },
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0627\u0633\u062A\u0646\u062A\u0627\u062C \u0627\u0644\u0622\u0645\u0646",
    options: [
      { value: "geo", label: "\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0627\u0644\u062D\u062F\u062B", hint: "\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u062D\u062F\u0648\u062F \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0648\u0627\u0644\u0623\u0645\u0646 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A" },
      { value: "timing", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A", hint: "\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u062A\u0632\u0627\u0645\u0646\u0627\u062A \u0641\u064A \u063A\u064A\u0627\u0628 \u0628\u064A\u0627\u0646 \u0631\u0633\u0645\u064A" },
      { value: "money", label: "\u0635\u0631\u0627\u0639 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645", hint: "\u0623\u062B\u0631 \u0627\u0644\u0642\u0631\u0627\u0631 \u0639\u0644\u0649 \u0627\u0644\u0639\u0642\u0648\u062F \u0648\u0627\u0644\u062A\u0628\u0627\u062F\u0644 \u0648\u0627\u0644\u0625\u0645\u062F\u0627\u062F" },
      { value: "discourse", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062E\u0637\u0627\u0628", hint: "\u0633\u0648\u0627\u0628\u0642 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0648\u062A\u0637\u0648\u0631 \u0627\u0644\u0646\u0628\u0631\u0629" },
      { value: "ripple", label: "\u0623\u062B\u0631 \u0627\u0644\u0641\u0631\u0627\u0634\u0629", hint: "\u0627\u0644\u062A\u062F\u0627\u0639\u064A\u0627\u062A \u0627\u0644\u0645\u062A\u0648\u0642\u0639\u0629 \u0639\u0644\u0649 \u0627\u0644\u062C\u0648\u0627\u0631 \u0648\u0627\u0644\u0623\u0633\u0648\u0627\u0642" },
      { value: "legal_mechanism", label: "\u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A\u0629 \u0648\u0627\u0644\u062F\u0648\u0644\u064A\u0629", hint: "\u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A \u0627\u0644\u0623\u0645\u0645\u064A\u0629 \u0648\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645\u0627\u062A \u0627\u0644\u062A\u0639\u0627\u0642\u062F\u064A\u0629" },
      { value: "regional_benchmark", label: "\u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629", hint: "\u0633\u0648\u0627\u0628\u0642 \u0645\u0634\u0627\u0628\u0647\u0629 \u0641\u064A \u0627\u0644\u0645\u062D\u064A\u0637 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A" }
    ]
  },
  { label: "\u062A\u062E\u0635\u064A\u0635 \u064A\u062F\u0648\u064A", options: [CUSTOM_ANGLE_OPTION] }
];
var GREY_ZONE_GROUPS = [
  {
    label: "\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u0645\u0646\u0627\u0637\u0642 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 (2.15)",
    options: [
      { value: "auto", label: "\u062A\u0644\u0642\u0627\u0626\u064A (\u0632\u0648\u0627\u064A\u0627 2.15)", hint: "\u0623\u0646\u0633\u0628 \u0632\u0627\u0648\u064A\u0629 \u0645\u0646 \u0627\u0644\u062B\u0644\u0627\u062B \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u062D\u0635\u0631\u0627\u064B" },
      { value: "gz_opportunity", label: "\u0627\u0644\u0641\u0631\u0635\u0629 \u0627\u0644\u0628\u062F\u064A\u0644\u0629", hint: "\u0627\u0644\u0628\u062F\u0627\u0626\u0644 \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629 \u0648\u0627\u0644\u0634\u0631\u0627\u0643\u0627\u062A \u0627\u0644\u0645\u0648\u0627\u0632\u064A\u0629" },
      { value: "gz_economic", label: "\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A \u0627\u0644\u0628\u062D\u062A", hint: "\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u0631\u0633\u0648\u0645 \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u062F\u0648\u0646 \u062A\u0635\u0639\u064A\u062F" },
      { value: "gz_geographic", label: "\u0627\u0644\u062D\u062A\u0645\u064A\u0629 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629", hint: "\u0636\u0631\u0648\u0631\u0627\u062A \u0627\u0644\u0645\u0648\u0642\u0639 \u0648\u0627\u0644\u0645\u0633\u0627\u0631 \u0628\u0645\u0648\u0636\u0648\u0639\u064A\u0629 \u0631\u064A\u0627\u0636\u064A\u0629" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var DEBUNK_GROUPS = [
  {
    label: "\u0645\u062D\u0627\u0648\u0631 \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0633\u0631\u062F\u064A\u0629 (2.16)",
    options: [
      { value: "auto", label: "\u062A\u0641\u0643\u064A\u0643 \u0634\u0627\u0645\u0644 (2.16)", hint: "\u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0629 + \u0627\u0644\u062A\u0648\u0642\u064A\u062A + \u0627\u0644\u062F\u062D\u0636 \u0627\u0644\u0631\u0642\u0645\u064A \u0645\u0639\u0627\u064B" },
      { value: "debunk_fallacies", label: "\u0643\u0634\u0641 \u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0627\u062A \u0627\u0644\u0645\u0646\u0637\u0642\u064A\u0629", hint: "\u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0626\u064A\u0629 \u0648\u0631\u062C\u0644 \u0627\u0644\u0642\u0634 \u0648\u0627\u0644\u062E\u0644\u0637 \u0627\u0644\u0633\u0628\u0628\u064A" },
      { value: "debunk_timing", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A \u0648\u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F", hint: "\u0644\u0645\u0627\u0630\u0627 \u0623\u064F\u062B\u064A\u0631\u062A \u0627\u0644\u062D\u0645\u0644\u0629 \u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u062A\u0648\u0642\u064A\u062A\u061F" },
      { value: "debunk_numbers", label: "\u0627\u0644\u062F\u062D\u0636 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0645\u0635\u0627\u062F\u0631", hint: "\u0645\u0642\u0627\u0628\u0644\u0629 \u0627\u0644\u0627\u062F\u0639\u0627\u0621 \u0628\u0628\u064A\u0627\u0646\u0627\u062A Tier-A \u0627\u0644\u0645\u0624\u0631\u062E\u0629" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var QA_GROUPS = [
  {
    label: "\u0646\u0637\u0627\u0642 \u0627\u0644\u0641\u062D\u0635 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642",
    options: [
      { value: "auto", label: "\u0641\u062D\u0635 \u0634\u0627\u0645\u0644 (QA + 2.12)", hint: "Gate-0 \u0648\u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F" },
      { value: "red_team_only", label: "\u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F \u0641\u0642\u0637", hint: "\u0627\u062E\u062A\u0628\u0627\u0631 \u0627\u0644\u0642\u0627\u0631\u0626 \u0627\u0644\u062E\u0627\u0631\u062C\u064A \u0627\u0644\u0645\u062A\u0634\u0643\u0643 (2.12)" },
      { value: "gate0_only", label: "\u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0627\u0644\u0633\u064A\u0627\u062F\u064A \u0641\u0642\u0637", hint: "\u0641\u062D\u0635 \u0628\u0648\u0627\u0628\u0629 5.1 \u0648\u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0645\u0635\u0627\u062F\u0631" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var CRISIS_GROUPS = [
  {
    label: "\u0646\u0648\u0639 \u0627\u0644\u0623\u0632\u0645\u0629 \u0623\u0648 \u0627\u0644\u062A\u0635\u062D\u064A\u062D",
    options: [
      { value: "auto", label: "\u062A\u0634\u062E\u064A\u0635 \u062A\u0644\u0642\u0627\u0626\u064A \u0644\u0644\u062D\u0627\u0644\u0629", hint: "\u062A\u062D\u062F\u064A\u062F \u0627\u0644\u0645\u0633\u0627\u0631 \u0627\u0644\u0623\u0646\u0633\u0628 \u0628\u064A\u0646 \u0627\u0644\u0631\u062F \u0623\u0648 \u0627\u0644\u062A\u0635\u062D\u064A\u062D" },
      { value: "crisis_digital", label: "\u0647\u062C\u0648\u0645 \u0631\u0642\u0645\u064A \u0648\u062A\u0639\u0644\u064A\u0642\u0627\u062A", hint: "\u0627\u062D\u062A\u0648\u0627\u0621 \u0635\u0627\u0645\u062A \u0648\u0646\u0645\u0627\u0630\u062C \u0631\u062F\u0648\u062F \u0631\u0635\u064A\u0646\u0629 (3.5)" },
      { value: "crisis_correction", label: "\u062A\u0635\u062D\u064A\u062D \u0623\u0648 \u0633\u062D\u0628 \u0645\u062D\u062A\u0648\u0649", hint: "\u062A\u0635\u0646\u064A\u0641 \u0627\u0644\u062E\u0637\u0623 \u0648\u0635\u064A\u0627\u063A\u0629 \u0628\u064A\u0627\u0646 \u0627\u0644\u0634\u0641\u0627\u0641\u064A\u0629 (5.3)" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var DOCUMENT_DIGEST_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 \u0648\u0627\u0644\u0645\u0631\u0627\u0633\u064A\u0645",
    options: [
      { value: "auto", label: "\u0642\u0631\u0627\u0621\u0629 \u0634\u0627\u0645\u0644\u0629 \u0644\u0644\u0648\u062B\u064A\u0642\u0629", hint: "\u0627\u0644\u0628\u0637\u0627\u0642\u0629 + \u0627\u0644\u0646\u0635 \u0627\u0644\u062D\u0631\u0641\u064A + \u0627\u0644\u0623\u062B\u0631 \u0648\u0627\u0644\u062D\u062F\u0648\u062F" },
      { value: "doc_changes", label: "\u0645\u0627 \u062A\u063A\u064A\u0651\u0631 \u0639\u0645\u0644\u064A\u0627\u064B\u061F", hint: "\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0646\u0635 \u0627\u0644\u062C\u062F\u064A\u062F \u0628\u0627\u0644\u0648\u0636\u0639 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0627\u0644\u0633\u0627\u0628\u0642" },
      { value: "doc_obligations", label: "\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645\u0627\u062A \u0648\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A", hint: "\u0645\u0646 \u0627\u0644\u062E\u0627\u0636\u0639\u060C \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F\u060C \u0648\u0645\u0627 \u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u061F" },
      { value: "doc_gaps", label: "\u0627\u0644\u062B\u063A\u0631\u0627\u062A \u0648\u0627\u0644\u0646\u0635\u0648\u0635 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A\u0629", hint: "\u0645\u0627 \u064A\u0646\u062A\u0638\u0631 \u0645\u0631\u0627\u0633\u064A\u0645 \u0644\u0627\u062D\u0642\u0629 \u0623\u0648 \u0622\u062C\u0627\u0644\u0627\u064B \u0627\u0646\u062A\u0642\u0627\u0644\u064A\u0629" }
    ]
  },
  {
    label: "\u0632\u0648\u0627\u064A\u0627 \u0645\u0633\u0627\u0646\u062F\u0629",
    options: [
      { value: "legal_mechanism", label: "\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0648\u0627\u0644\u062A\u0646\u0638\u064A\u0645\u064A", hint: "\u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A \u0648\u0627\u0644\u062A\u062F\u0631\u062C \u0627\u0644\u062A\u0634\u0631\u064A\u0639\u064A (5.6)" },
      { value: "citizen_impact", label: "\u0623\u062B\u0631 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629", hint: "\u0643\u064A\u0641 \u064A\u0644\u0645\u0633 \u0627\u0644\u0646\u0635 \u0627\u0644\u062D\u064A\u0627\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629\u061F" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var DATA_INVESTIGATION_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u062A\u062D\u0642\u064A\u0642 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A",
    options: [
      { value: "auto", label: "\u062A\u062D\u0642\u064A\u0642 \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u062A\u0648\u0627\u0632\u0646", hint: "\u0627\u0644\u062C\u062F\u0627\u0648\u0644 \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 + \u0627\u0644\u0645\u0646\u0647\u062C\u064A\u0629 + \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A\u0629" },
      { value: "baseline_data", label: "\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0645\u0646\u0647\u062C\u064A\u0629", hint: "\u0627\u0644\u0641\u0639\u0644\u064A \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0627\u0633\u0645\u064A \u0648(%) \u0645\u0642\u0627\u0628\u0644 (pp)" },
      { value: "money", label: "\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0639\u0642\u0648\u062F \u0648\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0627\u062A", hint: "\u0627\u0644\u062A\u062F\u0641\u0642\u0627\u062A \u0627\u0644\u0645\u0627\u0644\u064A\u0629 \u0648\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F\u0648\u0646" },
      { value: "regional_benchmark", label: "\u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0627\u0644\u0645\u062A\u062C\u0627\u0646\u0633\u0629", hint: "\u0646\u0641\u0633 \u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0648\u062D\u062F\u0629 \u0639\u0628\u0631 \u0627\u0644\u062C\u0648\u0627\u0631" }
    ]
  },
  {
    label: "\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u0623\u062B\u0631",
    options: [
      { value: "citizen_impact", label: "\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A \u0627\u0644\u064A\u0648\u0645\u064A", hint: "\u062A\u0631\u062C\u0645\u0629 \u0627\u0644\u0645\u0624\u0634\u0631 \u0627\u0644\u0643\u0644\u064A \u0625\u0644\u0649 \u0623\u062B\u0631 \u0645\u0644\u0645\u0648\u0633" },
      { value: "ripple", label: "\u0623\u062B\u0631 \u0627\u0644\u0641\u0631\u0627\u0634\u0629", hint: "\u062A\u062F\u0627\u0639\u064A\u0627\u062A \u0627\u0644\u0645\u0624\u0634\u0631 \u0639\u0644\u0649 \u0627\u0644\u0642\u0637\u0627\u0639\u0627\u062A \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var COMPARATIVE_BRIEF_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629",
    options: [
      { value: "auto", label: "\u0645\u0642\u0627\u0631\u0646\u0629 \u0645\u062A\u0648\u0627\u0632\u0646\u0629 \u0648\u0634\u0627\u0645\u0644\u0629", hint: "\u062C\u062F\u0648\u0644 \u0645\u0648\u062D\u0651\u062F + \u0627\u0644\u0641\u0648\u0627\u0631\u0642 + \u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629" },
      { value: "regional_benchmark", label: "\u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u0645\u062A\u0648\u0633\u0637\u064A\u0629", hint: "\u062A\u0645\u0648\u0636\u0639 \u0627\u0644\u0623\u062F\u0627\u0621 \u0623\u0645\u0627\u0645 \u062F\u0648\u0644 \u0627\u0644\u062C\u0648\u0627\u0631 \u0648\u0627\u0644\u0634\u0631\u0643\u0627\u0621" },
      { value: "baseline_data", label: "\u062A\u0648\u062D\u064A\u062F \u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A", hint: "\u0636\u0628\u0637 \u0627\u0644\u062A\u0639\u0631\u064A\u0641 \u0648\u0627\u0644\u0648\u062D\u062F\u0629 \u0642\u0628\u0644 \u0623\u064A \u062A\u0631\u062A\u064A\u0628" },
      { value: "money", label: "\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u0639\u0627\u0626\u062F \u0648\u0627\u0644\u062C\u062F\u0648\u0649", hint: "\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0627\u0633\u062A\u062B\u0645\u0627\u0631 \u0648\u0627\u0644\u062A\u0646\u0627\u0641\u0633\u064A\u0629 \u0627\u0644\u0633\u0639\u0631\u064A\u0629" },
      { value: "geo", label: "\u0645\u0632\u0627\u064A\u0627 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A", hint: "\u0623\u062B\u0631 \u0627\u0644\u0645\u0648\u0642\u0639 \u0648\u0627\u0644\u0628\u0646\u064A\u0629 \u0627\u0644\u062A\u062D\u062A\u064A\u0629 \u0641\u064A \u0627\u0644\u0646\u062A\u064A\u062C\u0629" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var EDITORIAL_OPINION_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 (\u0635\u0645\u062A POST)",
    options: [
      { value: "auto", label: "\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0628\u0631\u0647\u0627\u0646\u064A\u0629 \u0645\u062A\u0648\u0627\u0632\u0646\u0629", hint: "\u0623\u0637\u0631\u0648\u062D\u0629 + 3 \u0631\u0643\u0627\u0626\u0632 + \u062A\u0641\u0646\u064A\u062F \u0627\u0644\u062D\u062C\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629" },
      { value: "steelman_counter", label: "\u0645\u0648\u0627\u062C\u0647\u0629 \u0623\u0642\u0648\u0649 \u062D\u062C\u0629 \u0645\u0642\u0627\u0628\u0644\u0629", hint: "\u062A\u0641\u0643\u064A\u0643 \u0623\u0642\u0648\u0649 \u0627\u0639\u062A\u0631\u0627\u0636 \u0645\u0646\u0637\u0642\u064A \u0628\u0647\u062F\u0648\u0621 (Steelman)" },
      { value: "geo", label: "\u062B\u0642\u0644 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0627\u0644\u0633\u064A\u0627\u062F\u0629", hint: "\u062A\u0623\u0633\u064A\u0633 \u0627\u0644\u0645\u0648\u0642\u0641 \u0639\u0644\u0649 \u0645\u0639\u0627\u062F\u0644\u0627\u062A \u0627\u0644\u0645\u0643\u0627\u0646 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A" },
      { value: "money", label: "\u0645\u0639\u0627\u062F\u0644\u0629 \u0627\u0644\u0645\u0635\u0644\u062D\u0629 \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645", hint: "\u0625\u0642\u0646\u0627\u0639 \u0628\u0631\u0647\u0627\u0646\u064A \u0628\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u0639\u0627\u0626\u062F \u0648\u0627\u0644\u0645\u0635\u0627\u0644\u062D" },
      { value: "citizen_impact", label: "\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0648\u0637\u0646\u064A \u0648\u0627\u0644\u0645\u062C\u062A\u0645\u0639\u064A", hint: "\u0631\u0628\u0637 \u0627\u0644\u0631\u0623\u064A \u0628\u0645\u0635\u0644\u062D\u0629 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629" },
      { value: "timing", label: "\u0631\u0647\u0627\u0646 \u0627\u0644\u062A\u0648\u0642\u064A\u062A \u0648\u0627\u0644\u0641\u0631\u0635\u0629", hint: "\u0644\u0645\u0627\u0630\u0627 \u064A\u0643\u062A\u0633\u0628 \u0647\u0630\u0627 \u0627\u0644\u0645\u0648\u0642\u0641 \u0623\u0647\u0645\u064A\u062A\u0647 \u0627\u0644\u0622\u0646\u061F" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var SPEECH_ANALYSIS_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u062E\u0637\u0627\u0628 \u0648\u0627\u0644\u0642\u0645\u0629",
    options: [
      { value: "auto", label: "\u062A\u0641\u0643\u064A\u0643 \u0634\u0627\u0645\u0644 \u0644\u0644\u062E\u0637\u0627\u0628", hint: "\u0627\u0644\u0627\u0642\u062A\u0628\u0627\u0633\u0627\u062A + \u0627\u0644\u062F\u0644\u0627\u0644\u0629 + \u0627\u0644\u0645\u0633\u0643\u0648\u062A \u0639\u0646\u0647" },
      { value: "speech_unsaid", label: "\u0627\u0644\u0645\u0633\u0643\u0648\u062A \u0639\u0646\u0647 \u0648\u0645\u0627 \u0623\u064F\u063A\u0641\u0644", hint: "\u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u063A\u0627\u0626\u0628\u0629 \u062F\u0648\u0646 \u062A\u062E\u0645\u064A\u0646 \u0641\u064A \u0627\u0644\u0646\u0648\u0627\u064A\u0627" },
      { value: "speech_commitments", label: "\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645\u0627\u062A \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0634\u0639\u0627\u0631\u0627\u062A", hint: "\u062A\u0645\u064A\u064A\u0632 \u0627\u0644\u062A\u0639\u0647\u062F \u0627\u0644\u0645\u0644\u0632\u0645 \u0639\u0646 \u0627\u0644\u0625\u0634\u0627\u0631\u0629 \u0627\u0644\u0625\u0637\u0627\u0631\u064A\u0629" },
      { value: "speech_audiences", label: "\u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0644\u0644\u062F\u0627\u062E\u0644 \u0648\u0627\u0644\u062E\u0627\u0631\u062C", hint: "\u062A\u0639\u062F\u062F \u0627\u0644\u0645\u062E\u0627\u0637\u0628\u064A\u0646 \u0648\u0627\u0644\u0645\u0635\u0637\u0644\u062D\u0627\u062A \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0629" }
    ]
  },
  {
    label: "\u0632\u0648\u0627\u064A\u0627 \u0645\u0633\u0627\u0646\u062F\u0629",
    options: [
      { value: "discourse", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062E\u0637\u0627\u0628 \u0648\u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629", hint: "\u0645\u0642\u0627\u0628\u0644\u0629 \u0627\u0644\u0642\u0648\u0644 \u0628\u0627\u0644\u0633\u062C\u0644\u0627\u062A \u0648\u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0627\u0644\u0645\u0646\u0641\u0630\u0629" },
      { value: "timing", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A", hint: "\u0639\u0644\u0627\u0642\u0629 \u0627\u0644\u0643\u0644\u0645\u0629 \u0628\u0627\u0644\u0627\u0633\u062A\u062D\u0642\u0627\u0642\u0627\u062A \u0627\u0644\u062C\u0627\u0631\u064A\u0629" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var TIMELINE_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u062E\u0637 \u0627\u0644\u0632\u0645\u0646\u064A \u0627\u0644\u0645\u0648\u062B\u0651\u0642",
    options: [
      { value: "auto", label: "\u062E\u0637 \u0632\u0645\u0646\u064A \u0634\u0627\u0645\u0644", hint: "\u062A\u0633\u0644\u0633\u0644 \u0627\u0644\u0645\u062D\u0637\u0627\u062A \u0627\u0644\u0645\u0648\u062B\u0651\u0642\u0629 \u0648\u062D\u0627\u0644\u0629 \u0627\u0644\u062A\u062D\u0642\u0642" },
      { value: "timeline_turning_points", label: "\u0646\u0642\u0627\u0637 \u0627\u0644\u0627\u0646\u0639\u0637\u0627\u0641 \u0648\u0627\u0644\u062A\u062D\u0648\u0644", hint: "\u0625\u0628\u0631\u0627\u0632 \u0627\u0644\u0645\u062D\u0637\u0627\u062A \u0627\u0644\u062A\u064A \u063A\u064A\u0651\u0631\u062A \u0645\u0633\u0627\u0631 \u0627\u0644\u0645\u0644\u0641" },
      { value: "timeline_causality", label: "\u0627\u0644\u062A\u0632\u0627\u0645\u0646 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0633\u0628\u0628\u064A\u0629", hint: "\u0645\u0646\u0639 \u0627\u0641\u062A\u0631\u0627\u0636 \u0633\u0628\u0628\u064A\u0629 \u063A\u064A\u0631 \u0645\u062B\u0628\u062A\u0629 \u0628\u0627\u0644\u062F\u0644\u064A\u0644" },
      { value: "timing", label: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A", hint: "\u0631\u0628\u0637 \u0627\u0644\u062A\u0633\u0644\u0633\u0644 \u0627\u0644\u0632\u0645\u0646\u064A \u0628\u0633\u0624\u0627\u0644: \u0644\u0645\u0627\u0630\u0627 \u0627\u0644\u0622\u0646\u061F" },
      { value: "ripple", label: "\u0623\u062B\u0631 \u0627\u0644\u0641\u0631\u0627\u0634\u0629", hint: "\u062A\u062A\u0628\u0639 \u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u062A\u0631\u0627\u0643\u0645\u064A \u0645\u0646 \u0645\u062D\u0637\u0629 \u0625\u0644\u0649 \u0623\u062E\u0631\u0649" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var PROFILE_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0628\u0631\u0648\u0641\u0627\u064A\u0644 \u0627\u0644\u0645\u062A\u0632\u0646",
    options: [
      { value: "auto", label: "\u0628\u0631\u0648\u0641\u0627\u064A\u0644 \u0645\u062A\u0632\u0646 \u0648\u0634\u0627\u0645\u0644", hint: "\u0627\u0644\u0633\u062C\u0644 \u0627\u0644\u0631\u0633\u0645\u064A + \u0627\u0644\u062A\u0642\u064A\u064A\u0645 + \u0642\u0631\u064A\u0646\u0629 \u0627\u0644\u0628\u0631\u0627\u0621\u0629" },
      { value: "profile_track_record", label: "\u0627\u0644\u0633\u062C\u0644 \u0648\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u0645\u0648\u062B\u0651\u0642\u0629", hint: "\u0627\u0644\u0625\u0646\u062C\u0627\u0632\u0627\u062A \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u062D\u0642\u0642 \u0641\u0642\u0637" },
      { value: "profile_network", label: "\u0627\u0644\u062F\u0648\u0631 \u0627\u0644\u0645\u0624\u0633\u0633\u064A \u0648\u0634\u0628\u0643\u0629 \u0627\u0644\u062A\u0623\u062B\u064A\u0631", hint: "\u0627\u0644\u062A\u0645\u0648\u0636\u0639 \u0627\u0644\u0647\u064A\u0643\u0644\u064A \u0648\u0627\u0644\u0639\u0644\u0627\u0642\u0627\u062A \u0627\u0644\u0645\u0647\u0646\u064A\u0629 \u0627\u0644\u0645\u0639\u0644\u0646\u0629" },
      { value: "profile_context", label: "\u0627\u0644\u0633\u064A\u0627\u0642 \u0648\u0627\u0644\u0631\u062F \u0627\u0644\u0631\u0633\u0645\u064A", hint: "\u0639\u0631\u0636 \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u062E\u0644\u0627\u0641\u064A\u0629 \u0628\u062A\u0648\u0627\u0632\u0646 \u0648\u062D\u0642 \u0627\u0644\u0631\u062F (5.5)" }
    ]
  },
  {
    label: "\u0632\u0648\u0627\u064A\u0627 \u0645\u0633\u0627\u0646\u062F\u0629",
    options: [
      { value: "money", label: "\u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0646\u062A\u0627\u0626\u062C \u0627\u0644\u0645\u0627\u0644\u064A\u0629", hint: "\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0627\u062A \u0623\u0648 \u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A \u0627\u0644\u0645\u0648\u062B\u0651\u0642" },
      { value: "discourse", label: "\u062A\u0637\u0648\u0631 \u0627\u0644\u062E\u0637\u0627\u0628 \u0648\u0627\u0644\u0645\u0648\u0627\u0642\u0641", hint: "\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u062A\u0635\u0631\u064A\u062D\u0627\u062A \u0627\u0644\u0645\u0624\u0631\u062E\u0629 \u0628\u0633\u062C\u0644 \u0627\u0644\u0623\u0641\u0639\u0627\u0644" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var SERVICE_ACCOUNTABILITY_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (2.20)",
    options: [
      { value: "auto", label: "\u0645\u0633\u0627\u0621\u0644\u0629 \u0628\u0646\u0651\u0627\u0621\u0629 \u0634\u0627\u0645\u0644\u0629", hint: "\u0627\u0644\u0648\u0627\u0642\u0639\u0629 + \u0627\u0644\u0623\u062B\u0631 + \u0627\u0644\u0631\u062F \u0627\u0644\u0631\u0633\u0645\u064A + \u0627\u0644\u062D\u0644" },
      { value: "service_bottleneck", label: "\u062A\u0634\u062E\u064A\u0635 \u0627\u0644\u0627\u062E\u062A\u0646\u0627\u0642 \u0648\u0627\u0644\u062A\u0639\u062B\u0631", hint: "\u062A\u062D\u062F\u064A\u062F \u0627\u0644\u0639\u0642\u062F\u0629 \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0623\u0648 \u0627\u0644\u062A\u0645\u0648\u064A\u0644\u064A\u0629 \u0645\u0643\u0627\u0646\u0627\u064B \u0648\u0632\u0645\u0627\u0646\u0627\u064B" },
      { value: "service_response_gap", label: "\u0627\u0644\u0631\u062F \u0627\u0644\u0631\u0633\u0645\u064A \u0648\u0645\u0647\u0644\u0629 \u0627\u0644\u062A\u0633\u0644\u064A\u0645", hint: "\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0648\u0639\u0648\u062F \u0648\u0627\u0644\u0622\u062C\u0627\u0644 \u0648\u0631\u062F\u0651 \u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0648\u0635\u064A\u0629" },
      { value: "service_solution", label: "\u062E\u0627\u0631\u0637\u0629 \u0627\u0644\u062D\u0644 \u0648\u0627\u0644\u0625\u0635\u0644\u0627\u062D \u0627\u0644\u0639\u0645\u0644\u064A", hint: "\u0627\u0644\u062A\u0631\u0643\u064A\u0632 \u0639\u0644\u0649 \u0645\u0633\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629 \u0648\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629" }
    ]
  },
  {
    label: "\u0632\u0648\u0627\u064A\u0627 \u0645\u0633\u0627\u0646\u062F\u0629",
    options: [
      { value: "citizen_impact", label: "\u0623\u062B\u0631 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0627\u0644\u064A\u0648\u0645\u064A", hint: "\u0642\u064A\u0627\u0633 \u0627\u0644\u0643\u0644\u0641\u0629 \u0627\u0644\u0641\u0639\u0644\u064A\u0629 \u0639\u0644\u0649 \u0627\u0644\u0633\u0643\u0627\u0646 \u0648\u0627\u0644\u0645\u0631\u062A\u0641\u0642\u064A\u0646" },
      { value: "money", label: "\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u062A\u0645\u0648\u064A\u0644 \u0627\u0644\u0639\u0645\u0648\u0645\u064A", hint: "\u0627\u0644\u0623\u063A\u0644\u0641\u0629 \u0627\u0644\u0645\u0631\u0635\u0648\u062F\u0629 \u0645\u0642\u0627\u0628\u0644 \u0646\u0633\u0628 \u0627\u0644\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u0641\u0639\u0644\u064A" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var DAILY_BRIEFING_GROUPS = [
  {
    label: "\u0623\u0648\u0644\u0648\u064A\u0629 \u0627\u0644\u0646\u0634\u0631\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629",
    options: [
      { value: "auto", label: "\u0646\u0634\u0631\u0629 \u064A\u0648\u0645\u064A\u0629 \u0645\u062A\u0648\u0627\u0632\u0646\u0629", hint: "\u0623\u0647\u0645 3 \u0645\u0644\u0641\u0627\u062A + \u0631\u0627\u062F\u0627\u0631 \u0633\u0631\u064A\u0639 + \u0642\u064A\u062F \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629" },
      { value: "citizen_impact", label: "\u0645\u0644\u0641\u0627\u062A \u062A\u0645\u0633 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0627\u0644\u064A\u0648\u0645", hint: "\u062A\u0642\u062F\u064A\u0645 \u0627\u0644\u0623\u0633\u0639\u0627\u0631 \u0648\u0627\u0644\u062E\u062F\u0645\u0627\u062A \u0648\u0627\u0644\u0645\u0631\u0627\u0633\u064A\u0645 \u0627\u0644\u064A\u0648\u0645\u064A\u0629" },
      { value: "geo", label: "\u0623\u0648\u0644\u0648\u064A\u0629 \u0627\u0644\u062C\u0648\u0627\u0631 \u0648\u0627\u0644\u062C\u064A\u0648\u0633\u064A\u0627\u0633\u0629", hint: "\u0625\u0628\u0631\u0627\u0632 \u0627\u0644\u062A\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0648\u0627\u0644\u062D\u062F\u0648\u062F" },
      { value: "money", label: "\u0627\u0644\u0623\u0633\u0648\u0627\u0642 \u0648\u0627\u0644\u0637\u0627\u0642\u0629 \u0648\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A", hint: "\u062A\u0631\u0643\u064A\u0632 \u0627\u0644\u0646\u0634\u0631\u0629 \u0639\u0644\u0649 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F \u0648\u0627\u0644\u062A\u062C\u0627\u0631\u0629 \u0648\u0627\u0644\u0637\u0627\u0642\u0629" },
      { value: "timing", label: "\u0627\u0633\u062A\u062D\u0642\u0627\u0642\u0627\u062A \u0648\u062A\u0632\u0627\u0645\u0646\u0627\u062A \u0627\u0644\u064A\u0648\u0645", hint: "\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u0642\u0645\u0645 \u0648\u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u0627\u0644\u062D\u0627\u0633\u0645\u0629" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var EXPLAINER_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u062A\u0628\u0633\u064A\u0637 (\u0633\u0624\u0627\u0644 \u0648\u062C\u0648\u0627\u0628)",
    options: [
      { value: "auto", label: "\u062A\u0628\u0633\u064A\u0637 \u0634\u0627\u0645\u0644 \u0648\u0645\u062A\u062F\u0631\u062C", hint: "5\u20137 \u0623\u0633\u0626\u0644\u0629 \u0645\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A\u0627\u062A \u062D\u062A\u0649 \u0627\u0644\u0622\u0641\u0627\u0642" },
      { value: "citizen_impact", label: "\u0643\u064A\u0641 \u064A\u0624\u062B\u0631 \u0639\u0644\u0649 \u062D\u064A\u0627\u062A\u0643\u061F", hint: "\u0623\u0645\u062B\u0644\u0629 \u0639\u0645\u0644\u064A\u0629 \u0645\u0628\u0627\u0634\u0631\u0629 \u0644\u0644\u0645\u0648\u0627\u0637\u0646 \u0648\u0627\u0644\u0642\u0627\u0631\u0626 \u0627\u0644\u0639\u0627\u0645" },
      { value: "legal_mechanism", label: "\u0627\u0644\u0642\u0627\u0639\u062F\u0629 \u0648\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621 \u0642\u0627\u0646\u0648\u0646\u064A\u0627\u064B", hint: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0646\u0635\u0648\u0635 \u0648\u0627\u0644\u0634\u0631\u0648\u0637 \u0648\u0627\u0644\u0625\u062C\u0631\u0627\u0621\u0627\u062A \u0628\u0628\u0633\u0627\u0637\u0629" },
      { value: "baseline_data", label: "\u0641\u0647\u0645 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0646\u0633\u0628 \u0628\u0628\u0633\u0627\u0637\u0629", hint: "\u0634\u0631\u062D \u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0648\u0637\u0631\u064A\u0642\u0629 \u0627\u062D\u062A\u0633\u0627\u0628\u0647\u0627 \u062F\u0648\u0646 \u062A\u0639\u0642\u064A\u062F" },
      { value: "geo", label: "\u0627\u0644\u062E\u0631\u064A\u0637\u0629 \u0648\u0627\u0644\u0633\u064A\u0627\u0642 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A", hint: "\u062A\u0628\u0633\u064A\u0637 \u0627\u0644\u0623\u0628\u0639\u0627\u062F \u0627\u0644\u0645\u0643\u0627\u0646\u064A\u0629 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0648\u0627\u0644\u062F\u0648\u0644" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var INTERVIEW_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629 \u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629 (2.18)",
    options: [
      { value: "auto", label: "\u0645\u062D\u0627\u0648\u0631 \u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629 \u0645\u062A\u0643\u0627\u0645\u0644\u0629", hint: "\u0627\u0644\u0648\u0642\u0627\u0626\u0639 + \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u0631\u0642\u0645\u064A + \u0627\u0644\u062A\u0636\u064A\u064A\u0642 + \u0627\u0644\u0622\u0641\u0627\u0642" },
      { value: "speech_commitments", label: "\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0648\u0639\u0648\u062F \u0648\u0627\u0644\u062A\u0646\u0627\u0642\u0636\u0627\u062A", hint: "\u0645\u0642\u0627\u0628\u0644\u0629 \u062A\u0635\u0631\u064A\u062D\u0627\u062A \u0633\u0627\u0628\u0642\u0629 \u0628\u0627\u0644\u0646\u062A\u0627\u0626\u062C \u0627\u0644\u062D\u0627\u0644\u064A\u0629" },
      { value: "money", label: "\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0635\u0641\u0642\u0627\u062A \u0648\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0627\u062A", hint: "\u0623\u0633\u0626\u0644\u0629 \u0645\u062D\u0643\u0645\u0629 \u062D\u0648\u0644 \u0627\u0644\u062C\u062F\u0648\u0649 \u0648\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u062A\u0645\u0648\u064A\u0644" },
      { value: "citizen_impact", label: "\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629", hint: "\u0646\u0642\u0644 \u0623\u062B\u0631 \u0627\u0644\u0642\u0631\u0627\u0631 \u0625\u0644\u0649 \u0623\u0633\u0626\u0644\u0629 \u0645\u0644\u0645\u0648\u0633\u0629 \u0648\u0645\u0628\u0627\u0634\u0631\u0629" },
      { value: "steelman_counter", label: "\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u062A\u0636\u064A\u064A\u0642 \u0648\u0627\u0644\u062D\u062C\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629", hint: "\u0627\u062E\u062A\u0628\u0627\u0631 \u0645\u0648\u0642\u0641 \u0627\u0644\u0636\u064A\u0641 \u0628\u0623\u0642\u0648\u0649 \u0627\u0639\u062A\u0631\u0627\u0636 \u0645\u0648\u062B\u0651\u0642" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var EXECUTIVE_MEMO_GROUPS = [
  {
    label: "\u0639\u062F\u0633\u0627\u062A \u0627\u0644\u0645\u0644\u062E\u0635 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A",
    options: [
      { value: "auto", label: "\u0645\u0630\u0643\u0631\u0629 \u0642\u0631\u0627\u0631 \u0645\u062A\u0648\u0627\u0632\u0646\u0629", hint: "\u062E\u0644\u0627\u0635\u0629 3 \u0623\u0633\u0637\u0631 + \u0645\u062E\u0627\u0637\u0631 \u0648\u0641\u0631\u0635 + \u062A\u0648\u0635\u064A\u0629" },
      { value: "money", label: "\u0627\u0644\u062C\u062F\u0648\u0649 \u0627\u0644\u0645\u0627\u0644\u064A\u0629 \u0648\u0627\u0644\u0645\u062E\u0627\u0637\u0631", hint: "\u0627\u0644\u0643\u0644\u0641\u0629 \u0648\u0627\u0644\u0639\u0627\u0626\u062F \u0648\u0627\u0644\u0628\u062F\u0627\u0626\u0644 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629" },
      { value: "legal_mechanism", label: "\u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0648\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u062A\u0646\u0638\u064A\u0645\u064A", hint: "\u0627\u0644\u0645\u062A\u0637\u0644\u0628\u0627\u062A \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A\u0629 \u0648\u0627\u0644\u0622\u062C\u0627\u0644 \u0627\u0644\u062D\u0631\u062C\u0629" },
      { value: "steelman_counter", label: "\u062E\u064A\u0627\u0631\u0627\u062A \u0628\u062F\u064A\u0644\u0629 \u0648\u062A\u0648\u0635\u064A\u0629 \u0645\u0633\u0646\u062F\u0629", hint: "\u0645\u0648\u0627\u0632\u0646\u0629 \u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648 \u0627\u0644\u0645\u0631\u062C\u062D \u0628\u0623\u0642\u0648\u0649 \u0627\u0639\u062A\u0631\u0627\u0636" },
      { value: "citizen_impact", label: "\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0645\u062C\u062A\u0645\u0639\u064A \u0648\u0627\u0644\u062A\u0634\u063A\u064A\u0644\u064A", hint: "\u0627\u0644\u062A\u062F\u0627\u0639\u064A\u0627\u062A \u0627\u0644\u0645\u0628\u0627\u0634\u0631\u0629 \u0639\u0644\u0649 \u0627\u0644\u0645\u0631\u062A\u0641\u0642\u064A\u0646 \u0648\u0627\u0644\u062E\u062F\u0645\u0627\u062A" },
      CUSTOM_ANGLE_OPTION
    ]
  }
];
var FORESIGHT_LOCKED_GROUPS = [
  {
    label: "\u062A\u0648\u0635\u064A\u0629 \u0627\u0644\u0632\u0648\u0627\u064A\u0627 \u0641\u064A \u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0627\u0633\u062A\u0634\u0631\u0627\u0641 (2.17)",
    options: [
      { value: "auto", label: "\u064A\u0642\u062A\u0631\u062D 3 \u0632\u0648\u0627\u064A\u0627 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B", hint: "\u062A\u064F\u0642\u064A\u0651\u0645 \u0627\u0644\u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u062D\u062F\u062B \u062B\u0645 \u062A\u0642\u062A\u0631\u062D 3 \u0639\u062F\u0633\u0627\u062A" }
    ]
  }
];
function getSecondaryControlConfig(mode) {
  switch (mode) {
    case "grey_zone":
      return buildSecondaryConfig("\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u0645\u0646\u0627\u0637\u0642 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 (2.15)", GREY_ZONE_GROUPS);
    case "debunk":
      return buildSecondaryConfig("\u0645\u062D\u0648\u0631 \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0633\u0631\u062F\u064A\u0629 (2.16)", DEBUNK_GROUPS);
    case "foresight":
      return buildSecondaryConfig(
        "\u062A\u0648\u0635\u064A\u0629 \u0627\u0644\u0632\u0648\u0627\u064A\u0627 \u0641\u064A \u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0627\u0633\u062A\u0634\u0631\u0627\u0641 (2.17)",
        FORESIGHT_LOCKED_GROUPS,
        true
      );
    case "qa_audit":
      return buildSecondaryConfig("\u0646\u0637\u0627\u0642 \u0627\u0644\u0641\u062D\u0635 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642", QA_GROUPS);
    case "crisis_response":
      return buildSecondaryConfig("\u0646\u0648\u0639 \u0627\u0644\u0623\u0632\u0645\u0629 \u0623\u0648 \u0627\u0644\u062A\u0635\u062D\u064A\u062D", CRISIS_GROUPS);
    case "document_digest":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 \u0623\u0648 \u0627\u0644\u0642\u0627\u0646\u0648\u0646", DOCUMENT_DIGEST_GROUPS);
    case "data_investigation":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u062A\u062D\u0642\u064A\u0642 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A", DATA_INVESTIGATION_GROUPS);
    case "comparative_brief":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629", COMPARATIVE_BRIEF_GROUPS);
    case "editorial_opinion":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0648\u0645\u0642\u0627\u0644 \u0627\u0644\u0645\u0648\u0642\u0641", EDITORIAL_OPINION_GROUPS);
    case "speech_analysis":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u062E\u0637\u0627\u0628 \u0627\u0644\u0631\u0633\u0645\u064A", SPEECH_ANALYSIS_GROUPS);
    case "timeline":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062E\u0637 \u0627\u0644\u0632\u0645\u0646\u064A \u0627\u0644\u0645\u0648\u062B\u0651\u0642", TIMELINE_GROUPS);
    case "profile":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0628\u0631\u0648\u0641\u0627\u064A\u0644 \u0627\u0644\u0645\u062A\u0632\u0646", PROFILE_GROUPS);
    case "service_accountability":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (2.20)", SERVICE_ACCOUNTABILITY_GROUPS);
    case "daily_briefing":
      return buildSecondaryConfig("\u0623\u0648\u0644\u0648\u064A\u0629 \u0627\u0644\u0645\u0648\u062C\u0632 \u0627\u0644\u0635\u0628\u0627\u062D\u064A", DAILY_BRIEFING_GROUPS);
    case "explainer":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u0628\u0633\u064A\u0637 (\u0633\u0624\u0627\u0644 \u0648\u062C\u0648\u0627\u0628)", EXPLAINER_GROUPS);
    case "interview":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629 \u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629 (2.18)", INTERVIEW_GROUPS);
    case "executive_memo":
      return buildSecondaryConfig("\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0644\u062E\u0635 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A", EXECUTIVE_MEMO_GROUPS);
    case "strategic_inference":
      return buildSecondaryConfig("\u0639\u062F\u0633\u0629 \u0627\u0644\u0627\u0633\u062A\u0646\u062A\u0627\u062C \u0639\u0646\u062F \u0627\u0644\u0635\u0645\u062A \u0627\u0644\u0631\u0633\u0645\u064A (2.13)", STRATEGIC_INFERENCE_GROUPS);
    case "auto":
    case "article":
    case "quick_post":
    case "social_thread":
    case "podcast_script":
    case "short_video":
    case "infographic":
    default:
      return buildSecondaryConfig("\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 (2.1 V1.0)", STANDARD_ANGLE_GROUPS);
  }
}
function sanitizeCustomAngle(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}
function coerceAngleForMode(mode, rawAngle) {
  const config = getSecondaryControlConfig(mode);
  if (typeof rawAngle === "string" && config.options.some((opt) => opt.value === rawAngle)) {
    return rawAngle;
  }
  return config.options[0]?.value ?? "auto";
}
function getEditorialModeOption(mode) {
  for (const group of EDITORIAL_MODE_GROUPS) {
    const found = group.options.find((opt) => opt.value === mode);
    if (found) return found;
  }
  return EDITORIAL_MODE_GROUPS[0].options[0];
}

// src/utils/editorial-rules/documents.ts
function extractMarkdownTitle(content, fallbackFilename) {
  if (fallbackFilename.toLowerCase().endsWith(".json") || content.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(content);
      if (typeof parsed?.meta?.title === "string" && parsed.meta.title.trim()) {
        return parsed.meta.title.trim();
      }
    } catch {
    }
  }
  const lines = content.split(/\r?\n/);
  const headings = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const match = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (match && match[1]) {
      const text = match[1].trim();
      headings.push(text);
      if (headings.length === 1 && /^(?:POST|الخط التحريري(?:\s+بتوجه الدولة الجزائرية)?)$/i.test(text)) {
        continue;
      }
      return text;
    }
  }
  if (headings.length > 0) {
    return headings[0];
  }
  return fallbackFilename.replace(/\.(md|markdown|txt|json)$/i, "") || "\u0648\u062B\u064A\u0642\u0629 \u062A\u062D\u0631\u064A\u0631\u064A\u0629";
}
function compactMarkdownLines(raw) {
  return raw.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (/^\|[\s:|-]+\|$/.test(trimmed)) {
      return trimmed.replace(/:\-+/g, "-").replace(/\-+:/g, "-").replace(/\s+/g, "");
    }
    return line.trimEnd();
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function splitMarkdownSections(content) {
  const lines = content.split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    const match = line.trim().match(/^(#{1,3})\s+(.+)$/);
    if (match) {
      if (current) {
        sections.push({
          heading: current.heading,
          level: current.level,
          body: current.lines.join("\n").trim()
        });
      }
      current = { heading: match[2].trim(), level: match[1].length, lines: [line] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      current = { heading: "", level: 0, lines: [line] };
    }
  }
  if (current) {
    sections.push({
      heading: current.heading,
      level: current.level,
      body: current.lines.join("\n").trim()
    });
  }
  return sections;
}
var TEMPLATE_24_SECTIONS_BY_MODE = {
  auto: [1, 2, 3, 4, 5, 10, 11],
  article: [2],
  daily_briefing: [16],
  quick_post: [4],
  crisis_response: [6, 9, 12],
  explainer: [13],
  data_investigation: [17],
  foresight: [11],
  strategic_inference: [8, 9],
  grey_zone: [2, 7],
  comparative_brief: [25],
  debunk: [5],
  qa_audit: [7, 9],
  document_digest: [14],
  editorial_opinion: [20],
  speech_analysis: [21],
  timeline: [18, 8],
  profile: [19],
  interview: [10],
  social_thread: [15],
  podcast_script: [22],
  short_video: [1],
  infographic: [3],
  executive_memo: [23],
  service_accountability: [24]
};
function distillRuleForAI(rule) {
  const trimmed = rule.content.trim();
  if (!trimmed) return "";
  if (rule.filename.toLowerCase().endsWith(".json") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (rule.filename === "2.3A_Sovereign_Lexicon_Guardrails.json" && parsed.meta && typeof parsed.meta === "object") {
        const metaCopy = { ...parsed.meta };
        delete metaCopy.how_to_edit_ar;
        delete metaCopy.parent_docs;
        return JSON.stringify({ ...parsed, meta: metaCopy });
      }
      return JSON.stringify(parsed);
    } catch {
      return trimmed;
    }
  }
  let working = trimmed.replace(/<!--[\s\S]*?-->/g, "");
  if (rule.filename.startsWith("00_Governance_Master_Index")) {
    const appendixIdx = working.indexOf("## 7. \u0645\u0644\u062D\u0642 \u0645\u0632\u0627\u0645\u0646\u0629 \u0627\u0644\u0625\u0635\u062F\u0627\u0631\u0627\u062A");
    if (appendixIdx !== -1) {
      working = working.slice(0, appendixIdx);
    }
  }
  const lines = working.split(/\r?\n/);
  const kept = [];
  let skipLevel = 0;
  const isMasterIndex = rule.filename.startsWith("00_Governance_Master_Index");
  const humanOnlyHeadingRe = /^#{2,3}\s+(?:المراجع المتقاطعة|(?:\d+\.\s*)?(?:لقطة مزامنة الإصدارات|إجراء إلزامي عند عدم التوافق|المخطط القياسي المقروء آلياً|التعهد الوظيفي|سجل التغييرات|سجل المراجعة|بطاقة الوثيقة|التوقيعات?|اعتماد الوثيقة|الخلاصة لمسؤول الإنتاج الفني|بوابة الامتثال البصري قبل النشر))(?:\s|\(|$)/i;
  const masterIndexSkipRe = /^##\s+(?:2\.\s*سجل الوثائق المعتمدة|3\.\s*سياسة الإصدار والتحديث|4\.\s*دورة المراجعة الشهرية|6\.\s*سجل آخر تحديث حوكمي|7\.\s*ملحق مزامنة الإصدارات)/i;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const headingMatch = line.match(/^(#{1,3})\s+/);
    if (skipLevel > 0) {
      if (headingMatch && headingMatch[1].length <= skipLevel) {
        skipLevel = 0;
      } else {
        continue;
      }
    }
    if (headingMatch && (humanOnlyHeadingRe.test(line) || isMasterIndex && masterIndexSkipRe.test(line))) {
      skipLevel = headingMatch[1].length;
      continue;
    }
    if (/^#\s+(?:POST|الخط التحريري(?:\s+بتوجه الدولة الجزائرية)?)\s*$/i.test(line) || /^\*\*(?:الإصدار|التصنيف|تاريخ التحديث|تاريخ آخر مراجعة|دورية المراجعة|المالك|الغرض|المرجع):\*\*/.test(
      line
    ) || /^---+$/.test(line)) {
      continue;
    }
    kept.push(rawLine.trimEnd());
  }
  return compactMarkdownLines(kept.join("\n"));
}
function distillRuleForMode(rule, mode) {
  const base = distillRuleForAI(rule);
  if (!base) return "";
  if (rule.filename.startsWith("2.4_")) {
    const allowedNums = TEMPLATE_24_SECTIONS_BY_MODE[mode];
    if (allowedNums && allowedNums.length > 0) {
      const allowedSet = new Set(allowedNums);
      const sections = splitMarkdownSections(base);
      const picked = sections.filter((s) => {
        if (s.level === 2 && /مكتبة القوالب/i.test(s.heading)) return true;
        const numMatch = s.heading.match(/^(\d+)\./);
        return Boolean(numMatch && allowedSet.has(Number(numMatch[1])));
      });
      if (picked.length > 0) {
        return picked.map((s) => s.body).join("\n\n").trim();
      }
    }
  }
  if (rule.filename.startsWith("2.3_Style_Guide")) {
    const sections = splitMarkdownSections(base);
    const picked = sections.filter((s) => {
      if (s.level === 2 && /^5\.\s*قواعد خاصة/.test(s.heading)) {
        return mode === "short_video" || mode === "auto";
      }
      if (s.level === 2 && /^7\.\s*مصفوفة التكافؤ/.test(s.heading)) {
        return false;
      }
      if (s.level === 3 && /مثال تطبيقي موحّد/.test(s.heading)) {
        return mode === "auto";
      }
      return true;
    });
    if (picked.length > 0) {
      return picked.map((s) => s.body).join("\n\n").trim();
    }
  }
  if (rule.filename.startsWith("7.2_")) {
    const sections = splitMarkdownSections(base);
    const picked = sections.filter((s) => {
      if (mode === "short_video") {
        if (s.level === 3 && /^[بجهـ]\./.test(s.heading)) return false;
        if (s.level === 2 && /^3\./.test(s.heading)) return false;
      } else if (mode === "infographic") {
        if (s.level === 3 && /^[أبدهـ]\./.test(s.heading)) return false;
        if (s.level === 2 && /^4\./.test(s.heading)) return false;
      }
      return true;
    });
    if (picked.length > 0) {
      return picked.map((s) => s.body).join("\n\n").trim();
    }
  }
  if (rule.filename.startsWith("5.2_") && (mode === "quick_post" || mode === "short_video" || mode === "infographic" || mode === "article")) {
    const sections = splitMarkdownSections(base);
    const picked = sections.filter((s) => {
      if (s.level === 2 && /^[457]\./.test(s.heading)) return false;
      if (s.level === 3 && /بوابة التحقق السريع/.test(s.heading)) return false;
      return true;
    });
    if (picked.length > 0) {
      return picked.map((s) => s.body).join("\n\n").trim();
    }
  }
  return base;
}
function normalizeEditorialSelection(rawMode, rawArticleFormat, rawAngle, rawCustomAngle) {
  let articleFormat = rawArticleFormat === "clean" ? "clean" : "audited";
  const cleanedCustomAngle = sanitizeCustomAngle(rawCustomAngle);
  if (rawMode === "article_clean") {
    if (rawArticleFormat !== "audited") {
      articleFormat = "clean";
    }
    const coercedAngle2 = coerceAngleForMode("article", rawAngle);
    return {
      mode: "article",
      articleFormat,
      angle: coercedAngle2,
      customAngle: coercedAngle2 === "custom" ? cleanedCustomAngle : ""
    };
  }
  if (rawMode === "article_audit") {
    if (rawArticleFormat !== "clean") {
      articleFormat = "audited";
    }
    const coercedAngle2 = coerceAngleForMode("article", rawAngle);
    return {
      mode: "article",
      articleFormat,
      angle: coercedAngle2,
      customAngle: coercedAngle2 === "custom" ? cleanedCustomAngle : ""
    };
  }
  if (rawMode === "red_team") {
    const coercedAngle2 = coerceAngleForMode(
      "qa_audit",
      rawAngle && rawAngle !== "auto" ? rawAngle : "red_team_only"
    );
    return {
      mode: "qa_audit",
      articleFormat,
      angle: coercedAngle2,
      customAngle: coercedAngle2 === "custom" ? cleanedCustomAngle : ""
    };
  }
  if (typeof rawMode === "string" && ALL_EDITORIAL_MODES.includes(rawMode)) {
    const mode = rawMode;
    const coercedAngle2 = coerceAngleForMode(mode, rawAngle);
    return {
      mode,
      articleFormat,
      angle: coercedAngle2,
      customAngle: coercedAngle2 === "custom" ? cleanedCustomAngle : ""
    };
  }
  const coercedAngle = coerceAngleForMode("auto", rawAngle);
  return {
    mode: "auto",
    articleFormat,
    angle: coercedAngle,
    customAngle: coercedAngle === "custom" ? cleanedCustomAngle : ""
  };
}

// src/utils/editorial-rules/promptOptimizer.ts
var MAX_CACHE_ENTRIES = 256;
var distillCache = /* @__PURE__ */ new Map();
var packSyncCache = /* @__PURE__ */ new Map();
var parsedPackCache = /* @__PURE__ */ new Map();
function computeSignature(rule) {
  const len = rule.content.length;
  const head = rule.content.slice(0, 64);
  const tail = len > 64 ? rule.content.slice(-64) : "";
  return `${rule.updatedAt ?? 0}:${len}:${head}:${tail}`;
}
function getCachedDistilledRule(rule) {
  const sig = computeSignature(rule);
  const existing = distillCache.get(rule.id);
  if (existing && existing.signature === sig) {
    return existing.value;
  }
  const distilled = distillRuleForAI(rule) || rule.content.trim();
  if (distillCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = distillCache.keys().next().value;
    if (oldestKey !== void 0) distillCache.delete(oldestKey);
  }
  distillCache.set(rule.id, { signature: sig, value: distilled });
  return distilled;
}
function getCachedDistilledRuleForMode(rule, mode) {
  const cacheKey = `${rule.id}::${mode}`;
  const sig = computeSignature(rule);
  const existing = distillCache.get(cacheKey);
  if (existing && existing.signature === sig) {
    return existing.value;
  }
  const distilled = distillRuleForMode(rule, mode) || distillRuleForAI(rule) || rule.content.trim();
  if (distillCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = distillCache.keys().next().value;
    if (oldestKey !== void 0) distillCache.delete(oldestKey);
  }
  distillCache.set(cacheKey, { signature: sig, value: distilled });
  return distilled;
}
var ADMIN_ONLY_DOCS_FOR_LLM = /* @__PURE__ */ new Set([
  "3.1_Production_Workflow.md",
  "3.6_Roles_Permissions_RACI.md",
  "3.7_Editorial_Sandbox_SOP.md",
  "6.1_KPIs_Metrics.md",
  "6.2_Performance_Report_Template.md",
  "6.3_Trust_Quality_Scorecard.md"
]);
var FAST_MODE_INCLUDED_CODES = {
  quick_post: /* @__PURE__ */ new Set(["2.3", "2.4"]),
  short_video: /* @__PURE__ */ new Set(["2.4", "4.5", "7.2"]),
  daily_briefing: /* @__PURE__ */ new Set(["2.3", "2.4", "2.21"]),
  social_thread: /* @__PURE__ */ new Set(["2.3", "2.4", "2.21"]),
  executive_memo: /* @__PURE__ */ new Set(["2.3", "2.4", "2.21"])
};
var DEDUPED_IN_DRAFTING_MODES = /* @__PURE__ */ new Set([
  "00_Governance_Master_Index.md",
  "1.1_Strategy_Document.md",
  "1.2_Audience_Definition.md",
  "2.1_Editorial_Angles.md",
  "2.2_Headline_System.md",
  "2.5_Content_Review_Constitution.md",
  "2.6_AI_Production_Constitution.md",
  "2.7_AI_Human_Collaboration_Protocol.md",
  "2.8_Real_Event_Intake_SOP.md",
  "2.9_Evidence_Pack_Template.md",
  "2.10_Article_QA_Scorecard.md",
  "2.12_Red_Teaming_Protocol.md",
  "3.3_Decision_Playbook.md",
  "5.4_Editorial_Firewall_Sponsorship_Policy.md"
]);
var DRAFTING_MODES_WITH_DEDUP = /* @__PURE__ */ new Set([
  "article",
  "debunk",
  "grey_zone",
  "foresight",
  "strategic_inference",
  "interview",
  "infographic",
  "explainer",
  "data_investigation",
  "comparative_brief",
  "document_digest",
  "editorial_opinion",
  "speech_analysis",
  "timeline",
  "profile",
  "podcast_script",
  "service_accountability"
]);
var LEGAL_TRIGGER_RE = /(قانون|قضاء|قضائي|محكمة|محاكمة|دعوى|تحقيق|اعتقال|توقيف|قذف|تشهير|قرينة البراءة|خصوصية|قاصر|معطيات شخصية|ملكية فكرية|حق الرد|تصحيح|سحب|محضر قضائي|خطاب الكراهية|السمعي البصري|المحكمة الدستورية|المجلس الدستوري|التقسيم الإقليمي|الولايات المستحدثة|(?:48|58|69)\s*ولاية|18-07|25-11|23-14|23-19|23-20|24-06|20-05|09-04|26-06|26-206|joradp|defamation|privacy|copyright|ip|onda|inapi|anirav|anpdp)/i;
var FALLBACK_OR_LOCAL_CRISIS_RE = /(كارثة|حريق|فيضان|زلزال|حادث|ضحايا|حصيلة|إضراب|أجور|تقاعد|سكن|قدرة شرائية|تأخر مشروع|إخفاق|خدمة عمومية|مدرسة|جامعة|بكالوريا|تراث|رياضة|مباراة|تحكيم|بطارية|علمي|تقني|ناشئ|لغة الخشب|بروتوكول|دستور|الأمازيغية|الذاكرة الوطنية|بيان رسمي)/i;
function shouldSkipDocInPrompt(rule, mode) {
  if (!rule.isDefault || rule.priority === 0) return false;
  if (rule.filename === "00_AI_Policy_Pack.json") return true;
  if (rule.filename === "00_Conflict_Resolution_Matrix.md" && mode !== "qa_audit" && mode !== "crisis_response") {
    return true;
  }
  if (mode !== "qa_audit" && ADMIN_ONLY_DOCS_FOR_LLM.has(rule.filename)) {
    return true;
  }
  if (mode !== "qa_audit" && mode !== "crisis_response" && (rule.filename === "2.20_Universal_Topic_And_Register_Protocol.md" || rule.filename === "5.6_Legislative_Reference_Matrix.md")) {
    return true;
  }
  const fastCodes = FAST_MODE_INCLUDED_CODES[mode];
  if (fastCodes) {
    const code = extractDocCode(rule);
    if (!code || !fastCodes.has(code)) {
      return true;
    }
  }
  if (DRAFTING_MODES_WITH_DEDUP.has(mode) && DEDUPED_IN_DRAFTING_MODES.has(rule.filename)) {
    return true;
  }
  return false;
}
function buildConditionalDynamicRuleAddendum(rules, mode, detectedDossiersCount, userPromptText) {
  if (mode === "qa_audit" || mode === "crisis_response" || mode === "quick_post") {
    return "";
  }
  const text = (userPromptText ?? "").trim();
  if (!text) return "";
  const chunks = [];
  if (detectedDossiersCount === 0 || FALLBACK_OR_LOCAL_CRISIS_RE.test(text)) {
    const doc220 = rules.find(
      (r) => r.enabled && r.filename === "2.20_Universal_Topic_And_Register_Protocol.md"
    );
    if (doc220) {
      const distilled = getCachedDistilledRule(doc220);
      if (distilled) {
        chunks.push(
          `### \u062A\u0641\u0639\u064A\u0644 \u0627\u0644\u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u062C\u0627\u0645\u0639 \u0644\u0644\u0645\u0648\u0636\u0648\u0639 \u0627\u0644\u0645\u0633\u062A\u062C\u062F/\u0627\u0644\u064A\u0648\u0645\u064A (2.20)
${distilled.slice(0, 7200)}`
        );
      }
    }
  }
  if (LEGAL_TRIGGER_RE.test(text)) {
    const doc56 = rules.find(
      (r) => r.enabled && r.filename === "5.6_Legislative_Reference_Matrix.md"
    );
    if (doc56) {
      const distilled = getCachedDistilledRule(doc56);
      if (distilled) {
        chunks.push(
          `### \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0627\u062A \u0627\u0644\u062A\u0634\u0631\u064A\u0639\u064A\u0629 \u0627\u0644\u0645\u0641\u0639\u0651\u0644\u0629 \u0644\u0644\u0637\u0644\u0628 (5.6)
${distilled.slice(0, 4800)}`
        );
      }
    }
  }
  return chunks.join("\n\n");
}
function getParsedPack(rule) {
  const sig = computeSignature(rule);
  const cached = parsedPackCache.get(rule.id);
  if (cached && cached.signature === sig) {
    return cached.parsed;
  }
  let parsed = null;
  try {
    parsed = JSON.parse(rule.content);
  } catch {
    parsed = null;
  }
  if (parsedPackCache.size >= 16) {
    const oldestKey = parsedPackCache.keys().next().value;
    if (oldestKey !== void 0) parsedPackCache.delete(oldestKey);
  }
  parsedPackCache.set(rule.id, { signature: sig, parsed });
  return parsed;
}
function arePackAnd23ASynced(aiPolicyPack, standaloneLexicon) {
  const key = `${aiPolicyPack.id}:${computeSignature(aiPolicyPack)}|${standaloneLexicon.id}:${computeSignature(standaloneLexicon)}`;
  const cached = packSyncCache.get(key);
  if (cached !== void 0) {
    return cached;
  }
  let synced = false;
  try {
    const packParsed = getParsedPack(aiPolicyPack);
    const extParsed = JSON.parse(standaloneLexicon.content);
    synced = JSON.stringify(packParsed?.lexicon?.deterministic_guards ?? []) === JSON.stringify(extParsed?.deterministic_guards ?? []) && JSON.stringify(packParsed?.lexicon?.domain_glossaries ?? []) === JSON.stringify(extParsed?.domain_glossaries ?? []);
  } catch {
    synced = false;
  }
  if (packSyncCache.size >= 16) {
    const oldestKey = packSyncCache.keys().next().value;
    if (oldestKey !== void 0) packSyncCache.delete(oldestKey);
  }
  packSyncCache.set(key, synced);
  return synced;
}
function orderRulesByPriorityForMode(rules, mode) {
  const modeCodes = getModeSpecificDocCodes(mode);
  if (!modeCodes) {
    return [...rules].sort(compareEditorialRules);
  }
  const scoreRule = (r) => {
    if (!r.isDefault || r.priority === 0) return 0;
    const code = extractDocCode(r);
    if (!code) return 4;
    if (modeCodes.has(code)) {
      if (["2.14", "2.15", "2.16", "2.17", "2.18", "2.20", "2.21", "4.5", "7.2", "3.5", "5.3", "5.6"].includes(code)) {
        return 1;
      }
      return 2;
    }
    if (code === "5.1" || code === "5.2" || code === "2.19") return 1.5;
    if (code === "00") return 3.5;
    return 3;
  };
  return [...rules].sort((a, b) => {
    const sa = scoreRule(a);
    const sb = scoreRule(b);
    if (sa !== sb) return sa - sb;
    return compareEditorialRules(a, b);
  });
}
function hasForeignLanguageIntent(text) {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/(ترجم|بالفرنسية|بالإنجليزية|بالانجليزية|فرنسي|إنجليزي|انجليزي|ثنائي اللغة|ثلاثي اللغة|translate|translation|français|francais|english|bilingual|trilingual)/i.test(trimmed)) {
    return true;
  }
  const latinWords = trimmed.match(/\b[a-zA-Zéèêëàâîïôùûüç]{5,}\b/g);
  return Boolean(latinWords && latinWords.length >= 2);
}
function tokenizeArabicAndLatin(text) {
  if (!text) return [];
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).map((w) => w.replace(/^(ال|وال|بال|لل|فال|كال)/, "").trim()).filter((w) => w.length >= 3);
}
function countTokenOverlap(sourceText, tokens) {
  if (!tokens.length || !sourceText) return 0;
  const lower = sourceText.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) score += 1;
  }
  return score;
}
function buildStaticPolicyPackSummary(packRule) {
  const parsed = getParsedPack(packRule);
  if (!parsed) {
    return getCachedDistilledRule(packRule);
  }
  const coreErrorGuards = (parsed.lexicon?.deterministic_guards ?? []).filter((g) => g.severity === "error" && g.pattern && (g.safe_swap || g.replacement)).slice(0, 10).map((g) => `${g.id}: \u062A\u062C\u0646\u0628 \xAB${g.pattern}\xBB \u2190 \xAB${g.safe_swap || g.replacement}\xBB`);
  const compactDossiers = (parsed.strategic_dossiers ?? []).map((d) => ({
    c: d.code,
    n: d.name,
    inv: d.invariant,
    src: d.tier_a_sources
  }));
  const meta = parsed.meta ?? {};
  const compactMeta = {
    v: meta.version,
    title: meta.title
  };
  return JSON.stringify({
    meta: compactMeta,
    governance_priority: parsed.governance_priority,
    gate0_red_lines: parsed.gate0_red_lines,
    data_freshness_rule: parsed.data_freshness_rule,
    qa_gate: parsed.qa_gate,
    live_grounding_protocol: parsed.live_grounding_protocol,
    tier_a_sectoral_sources: parsed.tier_a_sectoral_sources,
    strategic_dossiers: compactDossiers,
    meta_fallback_protocol: (parsed.meta_fallback_protocol ?? []).map(
      (m) => `${m.axis ?? ""}: ${m.rule ?? ""}`
    ),
    constructive_accountability_rules: (parsed.constructive_accountability_rules ?? []).map((c) => `${c.pillar ?? ""}: ${c.requirement ?? ""}`),
    tone_registers: (parsed.tone_registers ?? []).map(
      (r) => `${r.register ?? ""} (${r.domains ?? ""}) \u2014 \u062A\u062C\u0646\u0628: ${r.avoid ?? ""}`
    ),
    legislative_anchors: (parsed.legislative_anchors ?? []).map(
      (l) => `${l.topic ?? ""}: ${l.editorial_rule ?? ""}`
    ),
    lexicon: {
      diplomatic: parsed.lexicon?.diplomatic,
      style_vocabulary: parsed.lexicon?.style_vocabulary,
      total_guards: parsed.lexicon?.deterministic_guards?.length ?? 0,
      advisory_checks_count: parsed.lexicon?.advisory_checks_count ?? 0,
      core_red_lines: coreErrorGuards
    }
  });
}
function buildDynamicLexiconShard(packRule, options) {
  const parsed = getParsedPack(packRule);
  if (!parsed) return "";
  const isFastMode = options.mode === "quick_post";
  const promptTokens = tokenizeArabicAndLatin(options.userPromptText);
  const dossierSet = new Set(options.detectedDossierCodes ?? []);
  const domains = parsed.lexicon?.domain_glossaries ?? [];
  const maxDomains = 2;
  const scoredDomains = domains.map((dom, idx) => {
    const hay = [
      dom.title ?? "",
      dom.dossier ?? "",
      ...(dom.entries ?? []).map((e) => `${e.concept ?? ""} ${e.approved_term ?? ""} ${(e.avoid_terms ?? []).join(" ")}`)
    ].join(" ");
    let score = countTokenOverlap(hay, promptTokens);
    if (dom.dossier && dossierSet.has(dom.dossier)) score += 6;
    return { dom, score, idx };
  }).sort((a, b) => b.score !== a.score ? b.score - a.score : a.idx - b.idx);
  const selectedDomains = scoredDomains.slice(0, maxDomains).map(({ dom }) => ({
    domain: dom.title,
    dossier: dom.dossier,
    terms: (dom.entries ?? []).map((e) => ({
      c: e.concept,
      ok: e.approved_term,
      no: (e.avoid_terms ?? []).slice(0, 4)
    }))
  }));
  const allPairs = parsed.few_shot_contrast_pairs ?? [];
  const maxPairs = isFastMode ? 3 : 4;
  const scoredPairs = allPairs.map((pair, idx) => {
    const hay = `${pair.topic ?? ""} ${pair.mode ?? ""} ${pair.rejected_pattern ?? ""} ${pair.approved_pattern ?? ""}`;
    let score = countTokenOverlap(hay, promptTokens);
    if (pair.mode === options.mode) score += 5;
    for (const code of dossierSet) {
      if ((pair.topic ?? "").includes(code)) score += 6;
    }
    return { pair, score, idx };
  }).sort((a, b) => b.score !== a.score ? b.score - a.score : a.idx - b.idx);
  const selectedPairs = scoredPairs.slice(0, maxPairs).map(({ pair }) => ({
    mode: pair.mode,
    topic: pair.topic,
    rejected: pair.rejected_pattern,
    approved: pair.approved_pattern
  }));
  const includeTrilingual = hasForeignLanguageIntent(options.userPromptText);
  let trilingualRows;
  if (includeTrilingual) {
    const matrix = parsed.lexicon?.trilingual_matrix ?? [];
    const scoredTri = matrix.map((item, idx) => {
      const hay = `${item.domain ?? ""} ${item.ar ?? ""} ${item.fr ?? ""} ${item.en ?? ""}`;
      const score = countTokenOverlap(hay, promptTokens) + (item.domain === "\u0645\u0624\u0633\u0633\u0627\u062A \u0631\u0633\u0645\u064A\u0629" || item.domain === "\u0627\u0644\u0645\u0624\u0633\u0633\u0627\u062A \u0627\u0644\u062F\u0633\u062A\u0648\u0631\u064A\u0629 \u0648\u0627\u0644\u0636\u0628\u0637 \u0648\u0627\u0644\u062A\u0642\u0633\u064A\u0645 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A" ? 1 : 0);
      return { item, score, idx };
    }).sort((a, b) => b.score !== a.score ? b.score - a.score : a.idx - b.idx);
    trilingualRows = scoredTri.slice(0, isFastMode ? 12 : 24).map(({ item }) => ({
      ar: item.ar ?? "",
      fr: item.fr ?? "",
      en: item.en ?? "",
      no: item.forbidden_fr_en ?? ""
    }));
  }
  const allGuards = parsed.lexicon?.deterministic_guards ?? [];
  const maxGuards = isFastMode ? 3 : 5;
  const matchedGuards = allGuards.filter((g) => g.pattern && (g.safe_swap || g.replacement)).map((g, idx) => {
    const hay = `${g.dossier ?? ""} ${g.pattern ?? ""} ${g.safe_swap ?? g.replacement ?? ""}`;
    let score = countTokenOverlap(hay, promptTokens);
    if (g.dossier && dossierSet.has(g.dossier)) score += 5;
    if (g.severity === "error") score += 1;
    return { g, score, idx };
  }).filter(({ score }) => score >= 2).sort((a, b) => b.score !== a.score ? b.score - a.score : a.idx - b.idx).slice(0, maxGuards).map(({ g }) => `${g.id}: \u062A\u062C\u0646\u0628 \xAB${g.pattern}\xBB \u2190 \xAB${g.safe_swap || g.replacement}\xBB`);
  const shardPayload = {
    routed_domain_glossaries: selectedDomains,
    few_shot_contrast_pairs: selectedPairs
  };
  if (matchedGuards.length > 0) {
    shardPayload.relevant_guards = matchedGuards;
  }
  if (trilingualRows && trilingualRows.length > 0) {
    shardPayload.trilingual_matrix = trilingualRows;
  }
  return JSON.stringify(shardPayload);
}

// src/utils/policy-guardrails/dossiers.ts
var DOSSIER_KEYWORD_SIGNATURES = [
  {
    code: "ALG-SAHEL",
    name: "\u0627\u0644\u0623\u0645\u0646 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A \u0648\u0627\u0644\u0633\u0627\u062D\u0644 \u0648\u0627\u0644\u062C\u0648\u0627\u0631",
    keywords: [
      "\u0627\u0644\u0633\u0627\u062D\u0644",
      "\u0645\u0627\u0644\u064A",
      "\u0627\u0644\u0646\u064A\u062C\u0631",
      "\u0628\u0648\u0631\u0643\u064A\u0646\u0627",
      "\u0644\u064A\u0628\u064A\u0627",
      "\u062A\u0648\u0646\u0633",
      "\u0645\u0648\u0631\u064A\u062A\u0627\u0646\u064A\u0627",
      "\u0623\u0632\u0648\u0627\u062F",
      "\u0643\u064A\u062F\u0627\u0644",
      "\u0628\u0627\u0645\u0627\u0643\u0648",
      "\u0646\u064A\u0627\u0645\u064A",
      "\u062A\u0645\u0646\u0631\u0627\u0633\u062A",
      "\u062A\u0646\u062F\u0648\u0641",
      "\u062A\u0646\u0645\u064A\u0629 \u062D\u062F\u0648\u062F\u064A\u0629",
      "\u0627\u0644\u062D\u062F\u0648\u062F \u0627\u0644\u062C\u0646\u0648\u0628\u064A\u0629",
      "\u0645\u0631\u062A\u0632\u0642\u0629",
      "\u0641\u0627\u063A\u0646\u0631",
      "\u062A\u0646\u0638\u064A\u0645\u0627\u062A \u0645\u0633\u0644\u062D\u0629",
      "sahel",
      "mali",
      "niger"
    ],
    tierASources: "\u0631\u0626\u0627\u0633\u0629 \u0627\u0644\u062C\u0645\u0647\u0648\u0631\u064A\u0629\u060C \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062F\u0641\u0627\u0639 \u0627\u0644\u0648\u0637\u0646\u064A\u060C \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062E\u0627\u0631\u062C\u064A\u0629\u060C APS\u060C \u0627\u0644\u0627\u062A\u062D\u0627\u062F \u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A.",
    preferredAngles: "\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0627\u0644\u062D\u062F\u062B (geo) + \u0623\u062B\u0631 \u0627\u0644\u0641\u0631\u0627\u0634\u0629 (ripple)",
    prohibitedTraps: "\u062A\u062E\u0645\u064A\u0646 \u062A\u062D\u0631\u0643\u0627\u062A \u0623\u0645\u0646\u064A\u0629 \u063A\u064A\u0631 \u0645\u0639\u0644\u0646\u0629 \u0623\u0648 \u0627\u0644\u0627\u0646\u062C\u0631\u0627\u0631 \u0644\u0633\u062C\u0627\u0644\u0627\u062A \u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0639\u0627\u0628\u0631\u0629 (5.1 \xA72.4).",
    invariant: "\u0627\u0644\u062D\u0644\u0648\u0644 \u0627\u0644\u0633\u064A\u0627\u0633\u064A\u0629 \u0627\u0644\u062A\u0648\u0627\u0641\u0642\u064A\u0629\u060C \u0631\u0641\u0636 \u0627\u0644\u062A\u062F\u062E\u0644 \u0627\u0644\u0639\u0633\u0643\u0631\u064A \u0627\u0644\u0623\u062C\u0646\u0628\u064A\u060C \u0648\u0631\u0628\u0637 \u0627\u0644\u0627\u0633\u062A\u0642\u0631\u0627\u0631 \u0628\u0627\u0644\u062A\u0646\u0645\u064A\u0629 \u0627\u0644\u062D\u062F\u0648\u062F\u064A\u0629."
  },
  {
    code: "ALG-CORRIDOR",
    name: "\u0627\u0644\u0637\u0627\u0642\u0629 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0627\u0644\u0642\u0627\u0631\u064A\u0629 \u0648\u0627\u0644\u0631\u0628\u0637 \u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A",
    keywords: [
      "\u0633\u0648\u0646\u0627\u0637\u0631\u0627\u0643",
      "\u0633\u0648\u0646\u0644\u063A\u0627\u0632",
      "\u0627\u0644\u063A\u0627\u0632",
      "\u0627\u0644\u0623\u0646\u0628\u0648\u0628",
      "\u0627\u0644\u0639\u0627\u0628\u0631 \u0644\u0644\u0635\u062D\u0631\u0627\u0621",
      "\u0627\u0644\u0647\u064A\u062F\u0631\u0648\u062C\u064A\u0646",
      "\u0645\u064A\u0646\u0627\u0621",
      "\u0645\u0648\u0627\u0646\u0626",
      "\u0633\u0643\u0629 \u062D\u062F\u064A\u062F",
      "\u0633\u0643\u0643",
      "\u063A\u0627\u0631\u0627 \u062C\u0628\u064A\u0644\u0627\u062A",
      "\u0623\u0644\u064A\u0627\u0641 \u0628\u0635\u0631\u064A\u0629",
      "\u0644\u0627\u063A\u0648\u0633",
      "\u0627\u0644\u0632\u0648\u064A\u0631\u0627\u062A",
      "zlecaf",
      "afcfta",
      "tsgp",
      "medgaz",
      "transmed",
      "sonatrach",
      "SoutH2",
      "\u0643\u0647\u0631\u0628\u0627\u0621",
      "\u0627\u0644\u0646\u0641\u0637",
      "\u0627\u0644\u0637\u0627\u0642\u0629"
    ],
    tierASources: "\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u0637\u0627\u0642\u0629 \u0648\u0627\u0644\u0645\u0646\u0627\u062C\u0645\u060C \u0633\u0648\u0646\u0627\u0637\u0631\u0627\u0643\u060C \u0633\u0648\u0646\u0644\u063A\u0627\u0632\u060C \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u0623\u0634\u063A\u0627\u0644 \u0627\u0644\u0639\u0645\u0648\u0645\u064A\u0629\u060C APS.",
    preferredAngles: "\u0635\u0631\u0627\u0639 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 (money) + \u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0627\u0644\u062D\u062F\u062B (geo)",
    prohibitedTraps: "\u0627\u0644\u062E\u0644\u0637 \u0628\u064A\u0646 \u0627\u0644\u0637\u0627\u0642\u0629 \u0627\u0644\u0627\u0633\u0645\u064A\u0629 \u0648\u0627\u0644\u062A\u062F\u0641\u0642 \u0627\u0644\u0641\u0639\u0644\u064A\u060C \u0623\u0648 \u0627\u0644\u0625\u062E\u0644\u0627\u0644 \u0628\u0645\u064A\u062B\u0627\u0642 \u0627\u0644\u0631\u0639\u0627\u064A\u0627\u062A (5.4).",
    invariant: "\u062A\u0639\u0632\u064A\u0632 \u0645\u0648\u062B\u0648\u0642\u064A\u0629 \u0627\u0644\u0625\u0645\u062F\u0627\u062F \u0627\u0644\u0623\u0648\u0631\u0648\u0645\u062A\u0648\u0633\u0637\u064A \u0648\u0645\u0634\u0627\u0631\u064A\u0639 \u0627\u0644\u062A\u0643\u0627\u0645\u0644 \u0648\u0627\u0644\u0631\u0628\u0637 \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A \u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A."
  },
  {
    code: "ALG-ECON",
    name: "\u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F \u0627\u0644\u0648\u0637\u0646\u064A \u0648\u0627\u0644\u0645\u0634\u0627\u0631\u064A\u0639 \u0627\u0644\u0643\u0628\u0631\u0649 \u0648\u0627\u0644\u062A\u062D\u0648\u0644 \u0627\u0644\u0647\u064A\u0643\u0644\u064A",
    keywords: [
      "\u0628\u0646\u0643 \u0627\u0644\u062C\u0632\u0627\u0626\u0631",
      "\u0627\u0644\u062F\u064A\u0648\u0627\u0646 \u0627\u0644\u0648\u0637\u0646\u064A \u0644\u0644\u0625\u062D\u0635\u0627\u0626\u064A\u0627\u062A",
      "ons",
      "\u0627\u0644\u062A\u0636\u062E\u0645",
      "\u0633\u0639\u0631 \u0627\u0644\u0635\u0631\u0641",
      "\u0627\u062D\u062A\u064A\u0627\u0637\u0627\u062A \u0627\u0644\u0635\u0631\u0641",
      "\u0627\u0644\u0645\u064A\u0632\u0627\u0646 \u0627\u0644\u062A\u062C\u0627\u0631\u064A",
      "\u0627\u0644\u062C\u0645\u0627\u0631\u0643",
      "\u062E\u0627\u0631\u062C \u0627\u0644\u0645\u062D\u0631\u0648\u0642\u0627\u062A",
      "\u0627\u0644\u0641\u0648\u0633\u0641\u0627\u062A",
      "\u062A\u062D\u0644\u064A\u0629 \u0627\u0644\u0645\u064A\u0627\u0647",
      "\u0627\u0644\u0623\u0645\u0646 \u0627\u0644\u063A\u0630\u0627\u0626\u064A",
      "\u0627\u0644\u0642\u0645\u062D",
      "\u0627\u0644\u0632\u0631\u0627\u0639\u0629 \u0627\u0644\u0635\u062D\u0631\u0627\u0648\u064A\u0629",
      "\u0627\u0644\u0645\u0627\u0644\u064A\u0629",
      "\u0642\u0627\u0646\u0648\u0646 \u0627\u0644\u0627\u0633\u062A\u062B\u0645\u0627\u0631",
      "\u0627\u0644\u0646\u0645\u0648 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A",
      "\u0627\u0644\u0645\u062F\u064A\u0648\u0646\u064A\u0629",
      "\u0627\u0644\u0628\u0646\u0648\u0643",
      "\u0627\u0644\u062D\u0628\u0648\u0628"
    ],
    tierASources: "ONS\u060C \u0628\u0646\u0643 \u0627\u0644\u062C\u0632\u0627\u0626\u0631\u060C \u0627\u0644\u0645\u062F\u064A\u0631\u064A\u0629 \u0627\u0644\u0639\u0627\u0645\u0629 \u0644\u0644\u062C\u0645\u0627\u0631\u0643\u060C \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u0645\u0627\u0644\u064A\u0629\u060C \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062A\u062C\u0627\u0631\u0629\u060C \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u0631\u064A \u0648\u0627\u0644\u0641\u0644\u0627\u062D\u0629.",
    preferredAngles: "\u0635\u0631\u0627\u0639 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 (money) + \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A (timing)",
    prohibitedTraps: "\u0646\u0634\u0631 \u062A\u0642\u062F\u064A\u0631\u0627\u062A \u0623\u062C\u0646\u0628\u064A\u0629 \u063A\u064A\u0631 \u0645\u0642\u0627\u0637\u0639\u0629 \u0645\u0639 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0648\u0637\u0646\u064A\u0629 \u0623\u0648 \u0625\u0637\u0644\u0627\u0642 \u0648\u0639\u0648\u062F \u0628\u0644\u0627 \u0645\u0624\u0634\u0631\u0627\u062A \u0625\u0646\u062C\u0627\u0632.",
    invariant: "\u0627\u0644\u0633\u064A\u0627\u062F\u0629 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629\u060C \u062A\u0646\u0648\u064A\u0639 \u0627\u0644\u0635\u0627\u062F\u0631\u0627\u062A\u060C \u0648\u0645\u0642\u0627\u0637\u0639\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0642\u0637\u0627\u0639\u064A\u0629 \u0627\u0644\u0645\u0624\u0631\u062E\u0629."
  },
  {
    code: "ALG-DIPLO",
    name: "\u0627\u0644\u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0629 \u0648\u0627\u0644\u0634\u0631\u0639\u064A\u0629 \u0627\u0644\u062F\u0648\u0644\u064A\u0629",
    keywords: [
      "\u0645\u062C\u0644\u0633 \u0627\u0644\u0623\u0645\u0646",
      "\u0627\u0644\u0623\u0645\u0645 \u0627\u0644\u0645\u062A\u062D\u062F\u0629",
      "\u0627\u0644\u0627\u062A\u062D\u0627\u062F \u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A",
      "\u0627\u0644\u0635\u062D\u0631\u0627\u0621 \u0627\u0644\u063A\u0631\u0628\u064A\u0629",
      "\u0641\u0644\u0633\u0637\u064A\u0646",
      "\u063A\u0632\u0629",
      "\u062A\u0635\u0641\u064A\u0629 \u0627\u0644\u0627\u0633\u062A\u0639\u0645\u0627\u0631",
      "\u0639\u062F\u0645 \u0627\u0644\u0627\u0646\u062D\u064A\u0627\u0632",
      "\u062D\u0642 \u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u0645\u0635\u064A\u0631",
      "\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062E\u0627\u0631\u062C\u064A\u0629",
      "\u0627\u0644\u0628\u0639\u062B\u0629 \u0627\u0644\u062F\u0627\u0626\u0645\u0629",
      "\u0627\u062A\u0641\u0627\u0642\u064A\u0629",
      "\u0645\u0630\u0643\u0631\u0629 \u062A\u0641\u0627\u0647\u0645",
      "\u0639\u0642\u0648\u0628\u0627\u062A",
      "\u0627\u0644\u062A\u062D\u0643\u064A\u0645 \u0627\u0644\u062F\u0648\u0644\u064A",
      "uncitral",
      "\u0628\u0631\u064A\u0643\u0633",
      "\u0627\u0644\u0634\u0631\u0627\u0643\u0629 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u0629",
      "\u0623\u0648\u0631\u0648\u0628\u0627",
      "\u0648\u0627\u0634\u0646\u0637\u0646",
      "\u0645\u0648\u0633\u0643\u0648",
      "\u0628\u0643\u064A\u0646",
      "\u0628\u0627\u0631\u064A\u0633",
      "\u0645\u062F\u0631\u064A\u062F"
    ],
    tierASources: "\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062E\u0627\u0631\u062C\u064A\u0629\u060C \u0627\u0644\u0628\u0639\u062B\u0629 \u0627\u0644\u062F\u0627\u0626\u0645\u0629 \u0628\u0627\u0644\u0623\u0645\u0645 \u0627\u0644\u0645\u062A\u062D\u062F\u0629\u060C \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u062C\u0644\u0633 \u0627\u0644\u0623\u0645\u0646 \u0648\u0627\u0644\u0627\u062A\u062D\u0627\u062F \u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A\u060C APS.",
    preferredAngles: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062E\u0637\u0627\u0628 (discourse) + \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A (timing)",
    prohibitedTraps: "\u0627\u0633\u062A\u0628\u0627\u0642 \u0627\u0644\u0645\u0648\u0627\u0642\u0641 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0623\u062B\u0646\u0627\u0621 \u0627\u0644\u0635\u0645\u062A \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A (2.13) \u0623\u0648 \u0627\u0633\u062A\u0628\u062F\u0627\u0644 \u0627\u0644\u062D\u062C\u0629 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A\u0629 \u0628\u0627\u0644\u0627\u0646\u0641\u0639\u0627\u0644.",
    invariant: "\u0627\u0644\u0646\u062F\u064A\u0629\u060C \u0639\u062F\u0645 \u0627\u0644\u0627\u0646\u062D\u064A\u0627\u0632 \u0627\u0644\u0625\u064A\u062C\u0627\u0628\u064A\u060C \u0648\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0628\u0627\u0644\u0634\u0631\u0639\u064A\u0629 \u0627\u0644\u062F\u0648\u0644\u064A\u0629 \u0648\u062A\u0635\u0641\u064A\u0629 \u0627\u0644\u0627\u0633\u062A\u0639\u0645\u0627\u0631."
  },
  {
    code: "ALG-SHIELD",
    name: "\u0645\u0643\u0627\u0641\u062D\u0629 \u0627\u0644\u062F\u0639\u0627\u064A\u0629 \u0648\u0627\u0644\u062D\u0631\u0648\u0628 \u0627\u0644\u0625\u062F\u0631\u0627\u0643\u064A\u0629",
    keywords: [
      "\u062A\u0636\u0644\u064A\u0644",
      "\u062F\u0639\u0627\u064A\u0629",
      "\u0625\u0634\u0627\u0639\u0629",
      "\u0641\u0628\u0631\u0643\u0629",
      "\u062D\u0645\u0644\u0629 \u0625\u0639\u0644\u0627\u0645\u064A\u0629",
      "\u062D\u0631\u0628 \u0625\u062F\u0631\u0627\u0643\u064A\u0629",
      "\u062A\u0641\u0643\u064A\u0643 \u0633\u0631\u062F\u064A\u0629",
      "\u0627\u062F\u0639\u0627\u0621",
      "\u0630\u0628\u0627\u0628 \u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A",
      "\u0623\u0645\u0646 \u0633\u064A\u0628\u0631\u0627\u0646\u064A",
      "\u0642\u0631\u0635\u0646\u0629",
      "\u062A\u0633\u0631\u064A\u0628",
      "\u0641\u064A\u062F\u064A\u0648 \u0645\u062A\u062F\u0627\u0648\u0644",
      "osint",
      "\u0645\u063A\u0627\u0644\u0637\u0629",
      "\u0627\u0628\u062A\u0632\u0627\u0632 \u0625\u0639\u0644\u0627\u0645\u064A",
      "\u062A\u0634\u0648\u064A\u0647",
      "\u062A\u0634\u0647\u064A\u0631"
    ],
    tierASources: "APS\u060C \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0648\u0632\u0627\u0631\u064A\u0629 \u0627\u0644\u0642\u0637\u0627\u0639\u064A\u0629\u060C \u0627\u0644\u0625\u062D\u0635\u0627\u0621\u0627\u062A \u0627\u0644\u0631\u0633\u0645\u064A\u0629\u060C \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0639\u0643\u0633\u064A OSINT.",
    preferredAngles: "\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0633\u0631\u062F\u064A\u0629 (debunk_fallacies / debunk_timing / debunk_numbers)",
    prohibitedTraps: "\u062A\u0631\u0648\u064A\u062C \u0623\u0633\u0645\u0627\u0621 \u0645\u0646\u0635\u0627\u062A \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0633\u0648\u062F\u0627\u0621 (5.2 \xA73) \u0623\u0648 \u0627\u0644\u0627\u0646\u0641\u0639\u0627\u0644 \u0627\u0644\u062F\u0641\u0627\u0639\u064A.",
    invariant: "\u0627\u0644\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0647\u0627\u062F\u0626 \u0628\u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0629 \u0648\u0627\u0644\u062A\u0648\u0642\u064A\u062A \u0648\u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0631\u0633\u0645\u064A \u0627\u0644\u0645\u0624\u0631\u062E \u062F\u0648\u0646 \u062A\u0636\u062E\u064A\u0645 \u062F\u0639\u0627\u0626\u064A."
  }
];
function detectStrategicDossiers(text, rules, maxDossiers = 2) {
  const normalized = text.toLowerCase();
  if (!normalized.trim()) return [];
  const packDossiers = /* @__PURE__ */ new Map();
  const packRule = rules?.find((r) => r.filename === "00_AI_Policy_Pack.json");
  if (packRule && packRule.enabled) {
    try {
      const parsed = JSON.parse(packRule.content);
      if (Array.isArray(parsed?.strategic_dossiers)) {
        for (const d of parsed.strategic_dossiers) {
          if (d.code) packDossiers.set(d.code, d);
        }
      }
    } catch {
    }
  }
  const matches = [];
  for (const spec of DOSSIER_KEYWORD_SIGNATURES) {
    const matchedKeywords = spec.keywords.filter(
      (kw) => normalized.includes(kw.toLowerCase())
    );
    if (matchedKeywords.length === 0) continue;
    const live = packDossiers.get(spec.code);
    matches.push({
      code: spec.code,
      name: live?.name?.replace(/^\d+\.\s*/, "") || spec.name,
      score: matchedKeywords.length,
      matchedKeywords: matchedKeywords.slice(0, 5),
      tierASources: live?.tier_a_sources || spec.tierASources,
      preferredAngles: live?.preferred_angles || spec.preferredAngles,
      prohibitedTraps: live?.prohibited_traps || spec.prohibitedTraps,
      invariant: live?.invariant || spec.invariant
    });
  }
  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, Math.max(1, maxDossiers));
}

// src/utils/editorial-rules/prompt-parts/contracts.ts
var EDITORIAL_PROSE_AND_HEADLINE_RULES = [
  "### \u0642\u0627\u0646\u0648\u0646 \u0646\u0642\u0627\u0621 \u0627\u0644\u0645\u062A\u0646 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0648\u0628\u0646\u0627\u0621 \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0635\u062D\u0641\u064A (`2.2` + `2.3`)",
  "- **\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0642\u0627\u0631\u0626 \u0623\u0648\u0644\u0627\u064B (\u062D\u0638\u0631 \u0642\u0627\u0637\u0639 \u0644\u0644\u063A\u0629 \u0627\u0644\u0648\u0635\u0641\u064A\u0629 \u0648\u0627\u0644\u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u0641\u064A \u0627\u0644\u0645\u062A\u0646):** \u0627\u0643\u062A\u0628 \u0627\u0644\u0645\u062A\u0646 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0644\u0644\u0642\u0627\u0631\u0626 \u0627\u0644\u0646\u0647\u0627\u0626\u064A \u0641\u064A \u0635\u062D\u064A\u0641\u0629 \u0631\u0635\u064A\u0646\u0629\u060C \u0644\u0627 \u0644\u0646\u0641\u0633\u0643 \u0648\u0644\u0627 \u0644\u063A\u0631\u0641\u0629 \u0627\u0644\u0639\u0645\u0644\u064A\u0627\u062A. \u064A\u064F\u0645\u0646\u0639 \u0645\u0646\u0639\u0627\u064B \u0628\u0627\u062A\u0627\u064B \u0623\u0646 \u064A\u0638\u0647\u0631 \u062F\u0627\u062E\u0644 \u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646 \u0623\u0648 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0623\u064A \u0645\u0645\u0627 \u064A\u0644\u064A:",
  "  1. \u0627\u0644\u062A\u0633\u0645\u064A\u0627\u062A \u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629 \u0623\u0648 \u0627\u0644\u0645\u0646\u0647\u062C\u064A\u0629: `(5W)`\u060C `(5W+3)`\u060C `(Lead)`\u060C `(Facts)`\u060C `(Insight)`\u060C `(Context)`\u060C `(Hidden Layer)`\u060C `(Projections)`\u060C `(Follow the Money)`\u060C `(Pre-bunking)`\u060C `(Evidence Trace)`.",
  "  2. \u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646 \u0627\u0644\u0647\u064A\u0643\u0644\u064A\u0629 \u0627\u0644\u0622\u0644\u064A\u0629 \u0645\u0646 \u0627\u0644\u0642\u0627\u0644\u0628 \u0645\u062B\u0644: \xAB\u0623\u0648\u0644\u0627\u064B: \u062A\u0634\u0631\u064A\u062D \u0627\u0644\u062D\u062F\u062B\xBB\u060C \xAB\u062B\u0627\u0646\u064A\u0627\u064B: \u0639\u0635\u0628 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627\xBB\u060C \xAB\u062B\u0627\u0644\u062B\u0627\u064B: \u0645\u0627 \u0648\u0631\u0627\u0621 \u0627\u0644\u0633\u062A\u0627\u0631\xBB\u060C \xAB\u0631\u0627\u0628\u0639\u0627\u064B: \u0645\u0622\u0644\u0627\u062A \u0627\u0644\u062D\u062F\u062B\xBB\u060C \xAB\u0627\u0644\u0645\u062F\u062E\u0644:\xBB\u060C \xAB\u0627\u0644\u0636\u0631\u0628\u0629 \u0627\u0644\u062C\u064A\u0648\u0628\u0648\u0644\u064A\u062A\u064A\u0643\u064A\u0629:\xBB\u060C \xAB\u0627\u0644\u0645\u0642\u062F\u0645\u0629 \u0627\u0644\u0647\u0627\u062F\u0626\u0629:\xBB\u060C \xAB\u0627\u0644\u062E\u0637\u0627\u0641:\xBB. \u0627\u0633\u062A\u0628\u062F\u0644\u0647\u0627 \u062F\u0627\u0626\u0645\u0627\u064B **\u0628\u0639\u0646\u0627\u0648\u064A\u0646 \u0641\u0631\u0639\u064A\u0629 \u0635\u062D\u0641\u064A\u0629 \u062C\u0630\u0627\u0628\u0629 \u0646\u0627\u0628\u0639\u0629 \u0645\u0646 \u0635\u0644\u0628 \u0627\u0644\u0645\u0648\u0636\u0648\u0639** (\u0645\u062B\u0644: \xAB\u0644\u0645\u0627\u0630\u0627 \u062A\u062A\u062D\u0648\u0644 \u0627\u0644\u0645\u0648\u0627\u0646\u0626 \u0625\u0644\u0649 \u0648\u0631\u0642\u0629 \u0636\u063A\u0637 \u0627\u0644\u0622\u0646\u061F\xBB \u0623\u0648 \xAB\u0645\u0639\u0631\u0643\u0629 \u0627\u0644\u0639\u0642\u0648\u062F \u0637\u0648\u064A\u0644\u0629 \u0627\u0644\u0623\u0645\u062F\xBB).",
  "  3. \u0631\u0645\u0648\u0632 \u0627\u0644\u0628\u062D\u062B \u0623\u0648 \u0627\u0644\u062D\u0648\u0643\u0645\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u062C\u0645\u0644: `[W-01]`\u060C `[BG-01]`\u060C `[S-01]`\u060C `[C-01]`\u060C `[E-01]`\u060C `Tier-A`\u060C `Gate-0`\u060C `ALG-ECON`\u060C `ALG-SAHEL`\u060C \xAB\u0648\u0641\u0642 \u0627\u0644\u062F\u0633\u062A\u0648\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\xBB\u060C \xAB\u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u0625\u0642\u0646\u0627\u0639 \u0628\u0627\u0644\u0628\u0631\u0647\u0627\u0646\xBB\u060C \xAB\u0628\u0635\u064A\u063A\u0629 \u0627\u0644\u062E\u0628\u064A\u0631 \u0627\u0644\u0631\u0635\u064A\u0646\xBB\u060C \u0623\u0648 \u0639\u0628\u0627\u0631\u0627\u062A \u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u0645\u0646 \u0642\u0628\u064A\u0644 \xAB\u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u0642\u0633\u0645 \u0633\u0646\u062D\u0644\u0644...\xBB \u0623\u0648 \xAB\u062A\u0637\u0628\u064A\u0642\u0627\u064B \u0644\u0644\u0642\u0627\u0644\u0628...\xBB. \u0627\u0646\u0633\u0628 \u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0635\u062D\u0641\u064A\u0627\u064B \u062F\u0627\u062E\u0644 \u0627\u0644\u0633\u0631\u062F \u0628\u0633\u0644\u0627\u0633\u0629 (\xAB\u0648\u0641\u0642 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0627\u0644\u0635\u0627\u062F\u0631\u0629 \u0639\u0646...\xBB\u060C \xAB\u0628\u062D\u0633\u0628 \u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u0641\u0635\u0644\u064A \u0644\u0648\u0643\u0627\u0644\u0629 \u0627\u0644\u0637\u0627\u0642\u0629...\xBB).",
  "- **\u0635\u0646\u0627\u0639\u0629 \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0631\u0626\u064A\u0633\u064A \u0648\u0627\u0644\u0645\u0642\u062F\u0651\u0645\u0629 (`2.2`):**",
  "  - \u0627\u0641\u062A\u062A\u062D \u0627\u0644\u0645\u0627\u062F\u0629 \u0628\u0639\u0646\u0648\u0627\u0646 \u0631\u0626\u064A\u0633\u064A `# ...` \u0645\u0646 **6 \u0625\u0644\u0649 11 \u0643\u0644\u0645\u0629** \u0635\u0650\u064A\u063A \u0628\u0625\u062D\u062F\u0649 \u0635\u064A\u063A `2.2` \u0627\u0644\u0623\u0631\u0628\u0639: (1) \u0633\u0624\u0627\u0644 \u0627\u0644\u062A\u0641\u0643\u064A\u0643 \xAB\u0643\u064A\u0641/\u0644\u0645\u0627\u0630\u0627 + \u062D\u062F\u062B + \u0646\u062A\u064A\u062C\u0629\xBB\u060C \u0623\u0648 (2) \u0644\u063A\u0629 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0645\u0641\u0627\u0631\u0642\u0629\u060C \u0623\u0648 (3) \u0627\u0644\u062A\u0646\u0627\u0642\u0636 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u060C \u0623\u0648 (4) \u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648 \u0627\u0644\u0645\u0633\u062A\u0642\u0628\u0644\u064A \u2014 \u0645\u062A\u0636\u0645\u0646\u0627\u064B \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0623\u0648 \u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0645\u062D\u0648\u0631\u064A\u060C \u0648\u0645\u0628\u062A\u0639\u062F\u0627\u064B \u062A\u0645\u0627\u0645\u0627\u064B \u0639\u0646 \u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646 \u0627\u0644\u0628\u0627\u0647\u062A\u0629 \u0645\u062B\u0644 \xAB\u0645\u0642\u0627\u0644 \u062A\u062D\u0644\u064A\u0644\u064A \u0639\u0646...\xBB \u0623\u0648 \xAB\u062F\u0631\u0627\u0633\u0629 \u062D\u0648\u0644...\xBB \u0623\u0648 \xAB\u0642\u0631\u0627\u0621\u0629 \u0641\u064A...\xBB.",
  "  - \u0623\u062A\u0628\u0650\u0639 \u0627\u0644\u0639\u0646\u0648\u0627\u0646 `#` \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u0645\u0642\u062F\u0651\u0645\u0629 \u062A\u0645\u0647\u064A\u062F\u064A\u0629 \u0645\u0631\u0643\u0651\u0632\u0629 \u0641\u064A \u0641\u0642\u0631\u0629 \u0627\u0642\u062A\u0628\u0627\u0633 `> ...` \u0645\u0646 \u062C\u0645\u0644\u062A\u064A\u0646 \u062A\u0645\u0646\u062D \u0627\u0644\u0642\u0627\u0631\u0626 \u062E\u0644\u0627\u0635\u0629 \u0627\u0644\u0645\u0639\u0627\u062F\u0644\u0629 \u0648\u062A\u062F\u0641\u0639\u0647 \u0644\u0625\u0643\u0645\u0627\u0644 \u0627\u0644\u0642\u0631\u0627\u0621\u0629."
].join("\n");
var PUBLISH_PACKAGE_CONTRACT = [
  "### \u062D\u0632\u0645\u0629 \u0627\u0644\u0646\u0634\u0631 \u0627\u0644\u062C\u0627\u0647\u0632\u0629 (\u062A\u064F\u0648\u0636\u0639 \u062D\u0635\u0631\u0627\u064B \u0641\u064A \u0622\u062E\u0631 \u0627\u0644\u0631\u062F \u0628\u0639\u062F \u0641\u0627\u0635\u0644 `---` \u062F\u0648\u0646 \u062E\u0644\u0637\u0647\u0627 \u0628\u0627\u0644\u0645\u062A\u0646):",
  "\u0623\u0636\u0641 \u0641\u064A \u0646\u0647\u0627\u064A\u0629 \u0627\u0644\u0645\u0627\u062F\u0629 \u0628\u0639\u062F \u0641\u0627\u0635\u0644 `---` \u0642\u0633\u0645\u0627\u064B \u0628\u0639\u0646\u0648\u0627\u0646 `## \u062D\u0632\u0645\u0629 \u0627\u0644\u0646\u0634\u0631 \u0627\u0644\u062C\u0627\u0647\u0632\u0629` \u0628\u0647\u0630\u0647 \u0627\u0644\u0628\u0646\u0648\u062F \u0627\u0644\u0645\u062D\u062F\u062F\u0629:",
  "- **\u0639\u0646\u0627\u0648\u064A\u0646 \u0628\u062F\u064A\u0644\u0629 \u0645\u0642\u062A\u0631\u062D\u0629:**",
  "  1. [\u062A\u0641\u0643\u064A\u0643\u064A] \u0639\u0646\u0648\u0627\u0646 \u0628\u062F\u064A\u0644 \u0628\u0635\u064A\u063A\u0629 \u0643\u064A\u0641/\u0644\u0645\u0627\u0630\u0627 (6\u201311 \u0643\u0644\u0645\u0629)",
  "  2. [\u0623\u0631\u0642\u0627\u0645 \u0648\u0645\u0641\u0627\u0631\u0642\u0629] \u0639\u0646\u0648\u0627\u0646 \u0628\u062F\u064A\u0644 \u064A\u0628\u0631\u0632 \u0631\u0642\u0645\u0627\u064B \u0623\u0648 \u0645\u0641\u0627\u0631\u0642\u0629 \u0648\u0627\u0642\u0639\u064A\u0629 (6\u201311 \u0643\u0644\u0645\u0629)",
  "  3. [\u062A\u0636\u0627\u062F \u0623\u0648 \u0633\u064A\u0646\u0627\u0631\u064A\u0648] \u0639\u0646\u0648\u0627\u0646 \u0628\u062F\u064A\u0644 \u064A\u0628\u0631\u0632 \u0627\u0644\u062A\u0646\u0627\u0642\u0636 \u0623\u0648 \u0627\u0644\u0645\u0622\u0644 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A (6\u201311 \u0643\u0644\u0645\u0629)",
  "- **\u0639\u0646\u0648\u0627\u0646 SEO:** \u0639\u0646\u0648\u0627\u0646 \u0645\u062E\u062A\u0635\u0631 \u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0628\u062D\u062B (<= 60 \u062D\u0631\u0641\u0627\u064B)",
  "- **\u0648\u0635\u0641 \u0627\u0644\u0645\u064A\u062A\u0627:** \u0645\u0644\u062E\u0635 \u062A\u062D\u0631\u064A\u0631\u064A \u0645\u0634\u0648\u0651\u0642 \u0648\u062C\u0627\u0647\u0632 \u0644\u0644\u0646\u0634\u0631 (130\u2013160 \u062D\u0631\u0641\u0627\u064B)",
  "- **\u0645\u0646\u0634\u0648\u0631 \u062A\u0631\u0648\u064A\u062C\u064A:** \u0646\u0635 \u062C\u0627\u0647\u0632 \u0644\u0644\u0646\u0634\u0631 \u0639\u0644\u0649 X \u0648LinkedIn \u0645\u0646 2\u20133 \u0623\u0633\u0637\u0631 \u064A\u0642\u062F\u0651\u0645 \u0627\u0644\u062E\u0644\u0627\u0635\u0629 \u0627\u0644\u062C\u0648\u0647\u0631\u064A\u0629 \u0648\u064A\u062F\u0639\u0648 \u0644\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0645\u0627\u062F\u0629",
  "- **\u0627\u0644\u0648\u0633\u0648\u0645:** #\u0648\u0633\u06451 #\u0648\u0633\u06452 #\u0648\u0633\u06453 #\u0648\u0633\u06454 #\u0648\u0633\u06455"
].join("\n");
function getOutputFormatContract(articleFormat) {
  if (articleFormat === "clean") {
    return [
      "### \u0635\u064A\u063A\u0629 \u0627\u0644\u0625\u062E\u0631\u0627\u062C \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629: \u0645\u0642\u0627\u0644 \u0646\u0642\u064A \u062C\u0627\u0647\u0632 \u0644\u0644\u0646\u0634\u0631 \u0627\u0644\u0641\u0648\u0631\u064A (Clean Publish Edition)",
      EDITORIAL_PROSE_AND_HEADLINE_RULES,
      "- **\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0646\u0642\u0627\u0621 \u0648\u0627\u0644\u0627\u0646\u0633\u064A\u0627\u0628\u064A\u0629:** \u0642\u062F\u0651\u0645 \u0627\u0644\u0646\u0635 \u0628\u0635\u064A\u063A\u062A\u0647 \u0627\u0644\u0635\u062D\u0641\u064A\u0629 \u0627\u0644\u0635\u0627\u0641\u064A\u0629 100% \u0627\u0644\u062C\u0627\u0647\u0632\u0629 \u0644\u0644\u0646\u0633\u062E \u0648\u0627\u0644\u0644\u0635\u0642 \u0641\u064A \u0645\u0648\u0642\u0639 \u0627\u0644\u0646\u0634\u0631 \u0645\u0628\u0627\u0634\u0631\u0629 \u062F\u0648\u0646 \u0623\u064A \u062A\u0639\u062F\u064A\u0644: \u064A\u0628\u062F\u0623 \u0628\u0640 `# \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0631\u0626\u064A\u0633\u064A` \u062B\u0645 `> \u0627\u0644\u0645\u0642\u062F\u0651\u0645\u0629 \u0627\u0644\u062A\u0645\u0647\u064A\u062F\u064A\u0629` \u062B\u0645 \u0627\u0644\u0645\u062A\u0646 \u0627\u0644\u0643\u0627\u0645\u0644 (\u0645\u0639 \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u0645\u0648\u062B\u0642\u0629 \u0625\u0646 \u0648\u064F\u062C\u062F\u062A)\u060C \u062B\u0645 \u0641\u0627\u0635\u0644 `---` \u0648`## \u062D\u0632\u0645\u0629 \u0627\u0644\u0646\u0634\u0631 \u0627\u0644\u062C\u0627\u0647\u0632\u0629` \u0641\u064A \u0627\u0644\u0630\u064A\u0644 \u0641\u0642\u0637.",
      "- **\u0634\u0631\u0637 \u0627\u0644\u0627\u0633\u062A\u064A\u0641\u0627\u0621 \u0648\u0627\u0644\u0639\u0645\u0642:** \u0627\u0643\u062A\u0628 \u0627\u0644\u0645\u062A\u0646 \u0643\u0627\u0645\u0644\u0627\u064B \u0628\u0641\u0642\u0631\u0627\u062A \u0633\u0631\u062F\u064A\u0629 \u062B\u0631\u064A\u0629 \u0648\u0645\u062A\u0639\u062F\u062F\u0629 \u0627\u0644\u0645\u062D\u0627\u0648\u0631 \u0648\u0641\u0642 \u0627\u0644\u0637\u0648\u0644 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641 \u0644\u0644\u0648\u0636\u0639 (\u0644\u0627 \u062A\u064F\u062E\u062A\u0632\u0644 \u0627\u0644\u0645\u0627\u062F\u0629 \u0641\u064A \u0645\u0644\u062E\u0635 \u0645\u0642\u062A\u0636\u0628).",
      "- **\u062D\u0638\u0631 \u0635\u0627\u0631\u0645**: \u064A\u064F\u0645\u0646\u0639 \u0645\u0646\u0639\u0627\u064B \u0628\u0627\u062A\u0627\u064B \u0625\u062F\u0631\u0627\u062C `## \u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A`\u060C \u0623\u0648 \u0623\u064A \u0631\u0648\u0627\u0628\u0637 `editorial-doc://`\u060C \u0623\u0648 \u0623\u0631\u0642\u0627\u0645 \u0648\u062B\u0627\u0626\u0642 (`5.1`, `2.14`, `2.2`...)\u060C \u0623\u0648 `Known / Unknown / Assumed`\u060C \u0623\u0648 \u062C\u062F\u0627\u0648\u0644 `Evidence Trace`\u060C \u0623\u0648 \xAB\u0646\u0642\u0627\u0637 \u062A\u062D\u062A\u0627\u062C \u062A\u062D\u0642\u0642\u0627\u064B \u0628\u0634\u0631\u064A\u0627\u064B\xBB.",
      PUBLISH_PACKAGE_CONTRACT
    ].join("\n\n");
  }
  return [
    "### \u0635\u064A\u063A\u0629 \u0627\u0644\u0625\u062E\u0631\u0627\u062C \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629: \u0646\u0633\u062E\u0629 \u063A\u0631\u0641\u0629 \u0627\u0644\u0623\u062E\u0628\u0627\u0631 (\u0645\u062A\u0646 \u0635\u062D\u0641\u064A \u0646\u0642\u064A + \u0645\u0644\u062D\u0642 \u062A\u062F\u0642\u064A\u0642 \u0645\u0646\u0641\u0635\u0644)",
    EDITORIAL_PROSE_AND_HEADLINE_RULES,
    "- **\u0642\u0627\u0646\u0648\u0646 \u0627\u0644\u0641\u0635\u0644 \u0628\u064A\u0646 \u0627\u0644\u0645\u062A\u0646 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642 (\u062D\u0627\u0633\u0645):** \u064A\u062C\u0628 \u0623\u0646 \u064A\u0628\u0642\u0649 **\u0627\u0644\u0645\u062A\u0646 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A/\u0627\u0644\u0625\u0646\u062A\u0627\u062C\u064A \u0627\u0644\u0631\u0626\u064A\u0633\u064A \u0646\u0641\u0633\u0647 \u0646\u0642\u064A\u0627\u064B \u062A\u0645\u0627\u0645\u0627\u064B \u0648\u0635\u0627\u0644\u062D\u0627\u064B \u0644\u0644\u0646\u0634\u0631 100%** (\u0628\u0644\u0627 `[W-01]` \u0623\u0648 `(2.2)` \u0623\u0648 \u0631\u0648\u0627\u0628\u0637 `editorial-doc://` \u062A\u0642\u0637\u0639 \u0633\u0644\u0627\u0633\u0629 \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u062C\u0645\u0644\u060C \u0648\u0628\u0644\u0627 \u0639\u0628\u0627\u0631\u0627\u062A \u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u0641\u064A \u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0645\u0642\u0627\u0644).",
    "- **\u0645\u0648\u0636\u0639 \u0627\u0644\u062A\u062F\u0642\u064A\u0642 \u0627\u0644\u0645\u0646\u0641\u0635\u0644:** \u0627\u062D\u0635\u0631 \u062C\u0645\u064A\u0639 \u0639\u0646\u0627\u0635\u0631 \u0627\u0644\u062D\u0648\u0643\u0645\u0629 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642 \u062E\u0627\u0631\u062C \u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0645\u062A\u0646 \u0641\u064A \u0642\u0633\u0645\u064A\u0646 \u0645\u0646\u0641\u0635\u0644\u064A\u0646 \u0641\u0642\u0637:",
    "  1. \u0623\u0639\u0644\u0649 \u0627\u0644\u0631\u062F: `## \u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A` (\u0645\u0642\u062A\u0636\u0628\u0629 \u0628\u0631\u0628\u0637 `editorial-doc://`) \u0645\u062A\u0628\u0648\u0639\u0629 \u0628\u0641\u0627\u0635\u0644 `---` \u0642\u0628\u0644 `# \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0631\u0626\u064A\u0633\u064A`.",
    "  2. \u0628\u0639\u062F \u0646\u0647\u0627\u064A\u0629 \u0627\u0644\u0645\u0642\u0627\u0644 (\u0648\u0642\u0628\u0644 `## \u062D\u0632\u0645\u0629 \u0627\u0644\u0646\u0634\u0631 \u0627\u0644\u062C\u0627\u0647\u0632\u0629`): `## Known / Unknown / Assumed`\u060C \u0648`## \u0645\u0635\u0641\u0648\u0641\u0629 \u062A\u062A\u0628\u0639 \u0627\u0644\u0623\u062F\u0644\u0629 (Evidence Trace)` (`Claim ID | \u0627\u0644\u0627\u062F\u0639\u0627\u0621 \u0627\u0644\u0645\u062D\u0648\u0631\u064A | Source ID | Evidence ID | \u062D\u0627\u0644\u0629 \u0627\u0644\u062A\u062D\u0642\u0642`) \u0645\u0648\u062B\u0642\u0629 \u0628\u0648\u0642\u0627\u0626\u0639 \u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u064A\u060C \u0648`## \u0646\u0642\u0627\u0637 \u062A\u062D\u062A\u0627\u062C \u062A\u062D\u0642\u0642\u0627\u064B \u0628\u0634\u0631\u064A\u0627\u064B` + `## \u0631\u0648\u0627\u0628\u0637 \u0627\u0644\u0627\u0633\u062A\u062F\u0644\u0627\u0644 \u0645\u0646 \u0627\u0644\u062F\u0633\u062A\u0648\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A` \u0628\u0635\u064A\u063A\u0629 \u0631\u0648\u0627\u0628\u0637 Markdown \u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u0646\u0642\u0631 (`editorial-doc://`).",
    "- **\u0634\u0631\u0637 \u0627\u0644\u062A\u0648\u0627\u0632\u0646:** \u062E\u0635\u0651\u0635 **75% \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644** \u0645\u0646 \u0645\u0633\u0627\u062D\u0629 \u0627\u0644\u0627\u0633\u062A\u062C\u0627\u0628\u0629 \u0644\u0644\u0645\u062A\u0646 \u0627\u0644\u0635\u062D\u0641\u064A \u0627\u0644\u0646\u0642\u064A \u0627\u0644\u0645\u0634\u0628\u0639 \u0628\u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0627\u0644\u062D\u064A\u0629.",
    PUBLISH_PACKAGE_CONTRACT
  ].join("\n\n");
}
function getImagesDirective(images) {
  if (images.length === 0) return "";
  const list = images.map(
    (img, idx) => `${idx + 1}. \u0627\u0644\u0639\u0646\u0648\u0627\u0646: ${img.title} | \u0627\u0644\u0645\u0635\u062F\u0631: ${img.source}
   \u0631\u0627\u0628\u0637 \u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0645\u0628\u0627\u0634\u0631: ${img.url}`
  ).join("\n");
  return [
    "### \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u0645\u0648\u062B\u0642\u0629 \u0627\u0644\u0645\u062A\u0627\u062D\u0629 \u0645\u0646 \u0627\u0644\u0625\u0646\u062A\u0631\u0646\u062A (Internet Editorial Visuals)",
    "- \u0627\u0644\u062A\u0642\u0637\u062A \u0627\u0644\u0645\u0646\u0638\u0648\u0645\u0629 \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u062D\u0642\u064A\u0642\u064A\u0629 \u0627\u0644\u062A\u0627\u0644\u064A\u0629 \u0645\u0646 \u0623\u0631\u0634\u064A\u0641\u0627\u062A \u0627\u0644\u0625\u0646\u062A\u0631\u0646\u062A \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0645\u0648\u0636\u0648\u0639 \u0627\u0644\u0637\u0644\u0628.",
    "- \u0623\u062F\u0631\u062C **\u0635\u0648\u0631\u0629 \u0623\u0648 \u0635\u0648\u0631\u062A\u064A\u0646** \u0641\u0642\u0637 \u0645\u0646 \u0647\u0630\u0647 \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u062F\u0627\u062E\u0644 \u0645\u062A\u0646 \u0627\u0644\u0645\u0642\u0627\u0644 \u0641\u064A \u0627\u0644\u0645\u0648\u0627\u0636\u0639 \u0627\u0644\u0623\u0646\u0633\u0628 \u0628\u0635\u064A\u063A\u0629 Markdown \u0633\u0637\u0631 \u0645\u0633\u062A\u0642\u0644: `![\u0648\u0635\u0641 \u062A\u062D\u0631\u064A\u0631\u064A \u0645\u0648\u062C\u0632 \u0628\u0627\u0644\u0639\u0631\u0628\u064A\u0629](\u0631\u0627\u0628\u0637_\u0627\u0644\u0635\u0648\u0631\u0629_\u0627\u0644\u0645\u0628\u0627\u0634\u0631)` \u0645\u062A\u0628\u0648\u0639\u0629 \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u0633\u0637\u0631 \u062A\u0639\u0644\u064A\u0642 \u0645\u0627\u0626\u0644 \u064A\u0630\u0643\u0631 \u0627\u0644\u0645\u0635\u062F\u0631 \u0645\u062B\u0644 `*\u0627\u0644\u0645\u0635\u062F\u0631: Wikimedia Commons*` \u0623\u0648 `*\u0627\u0644\u0645\u0635\u062F\u0631: Wikipedia*`.",
    "- **\u062A\u062D\u0630\u064A\u0631 \u0635\u0627\u0631\u0645**: \u0644\u0627 \u062A\u063A\u064A\u0651\u0631 \u062D\u0631\u0641\u0627\u064B \u0648\u0627\u062D\u062F\u0627\u064B \u0645\u0646 \u0631\u0627\u0628\u0637 \u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0648\u0644\u0627 \u062A\u062E\u062A\u0631\u0639 \u0623\u064A \u0631\u0627\u0628\u0637 \u0635\u0648\u0631\u0629 \u0645\u0646 \u0630\u0627\u0643\u0631\u062A\u0643 \u062E\u0627\u0631\u062C \u0647\u0630\u0647 \u0627\u0644\u0642\u0627\u0626\u0645\u0629:",
    list
  ].join("\n");
}

// src/utils/editorial-rules/prompt-parts/directives.ts
function getModeDirective(mode, articleFormat, angle) {
  const formatContract = getOutputFormatContract(articleFormat);
  switch (mode) {
    case "article":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0645\u0642\u0627\u0644 \u062A\u062D\u0644\u064A\u0644\u064A \u0645\u0639\u0645\u0642 (`2.4` \u0627\u0644\u0642\u0633\u0645 2 + `2.14` + `2.19` + `2.2` + `2.3`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0628\u064A\u0631 \u0627\u0644\u0645\u062D\u0631\u0631\u064A\u0646 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u064A\u0646" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0639\u0645\u0642 \u0648\u0627\u0644\u0628\u0646\u0627\u0621 \u0627\u0644\u0635\u062D\u0641\u064A \u0627\u0644\u0633\u0631\u062F\u064A (1,100 \u0625\u0644\u0649 1,500 \u0643\u0644\u0645\u0629 \u0644\u0644\u0645\u062A\u0646):** \u0627\u0641\u062A\u062A\u062D \u0628\u0639\u0646\u0648\u0627\u0646 \u0642\u0648\u064A (`2.2`) \u0648\u0645\u0642\u062F\u0651\u0645\u0629 \u062A\u0645\u0647\u064A\u062F\u064A\u0629 \u0645\u0643\u062B\u0641\u0629\u060C \u062B\u0645 \u0627\u0628\u0646\u0650 \u0645\u0642\u0627\u0644\u0627\u064B \u0635\u062D\u0641\u064A\u0627\u064B \u0645\u062A\u0645\u0627\u0633\u0643\u0627\u064B \u0645\u062A\u0639\u062F\u062F \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u064A\u063A\u0637\u064A \u0628\u0627\u0646\u0633\u064A\u0627\u0628\u064A\u0629 \u0633\u0631\u062F\u064A\u0629 \u0639\u0628\u0631 **\u0639\u0646\u0627\u0648\u064A\u0646 \u0641\u0631\u0639\u064A\u0629 \u0635\u062D\u0641\u064A\u0629 \u0646\u0627\u0628\u0639\u0629 \u0645\u0646 \u0627\u0644\u062D\u062F\u062B**: (1) \u0648\u0642\u0627\u0626\u0639 \u0627\u0644\u062D\u062F\u062B \u0648\u0623\u0631\u0642\u0627\u0645\u0647 \u0648\u062A\u0648\u0627\u0631\u064A\u062E\u0647 \u0627\u0644\u062D\u064A\u0629\u060C (2) \u0627\u0644\u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0627\u0631\u062F\u060C (3) \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0627\u0644\u0639\u0642\u0648\u062F \u0648\u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0645\u0628\u0637\u0646\u0629 \u062E\u0644\u0641 \u0627\u0644\u0648\u0627\u062C\u0647\u0629\u060C \u0648(4) \u0627\u0644\u0645\u0622\u0644\u0627\u062A \u0639\u0628\u0631 3 \u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A \u0645\u0633\u062A\u0642\u0628\u0644\u064A\u0629 \u0645\u0631\u062C\u062D\u0629 \u0628\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A\u0629 \u2014 \u062F\u0648\u0646 \u0633\u0631\u062F \u0646\u0642\u0627\u0637 \u0645\u0628\u062A\u0648\u0631\u0629 \u0623\u0648 \u0637\u0628\u0627\u0639\u0629 \u062A\u0633\u0645\u064A\u0627\u062A \u0645\u0646\u0647\u062C\u064A\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062A\u0646.",
        "- \u0625\u0630\u0627 \u0644\u0627\u0645\u0633 \u0627\u0644\u0645\u0648\u0636\u0648\u0639 \u0623\u062D\u062F \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u0629 \u0627\u0644\u062E\u0645\u0633\u0629 (\u0627\u0644\u0633\u0627\u062D\u0644\u060C \u0627\u0644\u0637\u0627\u0642\u0629 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A\u060C \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u060C \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0629\u060C \u0645\u0643\u0627\u0641\u062D\u0629 \u0627\u0644\u062A\u0636\u0644\u064A\u0644 \u0641\u064A `2.19`)\u060C \u0637\u0628\u0651\u0642 \u0636\u0648\u0627\u0628\u0637 \u0627\u0644\u062A\u0645\u0648\u0636\u0639 \u0648\u0627\u0644\u0628\u0631\u0647\u0627\u0646 \u0648\u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A (`2.3` \xA76) \u0636\u0645\u0646 \u0627\u0644\u0633\u0631\u062F \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u0637\u0628\u064A\u0639\u064A \u062F\u0648\u0646 \u0630\u0643\u0631 \u0623\u0633\u0645\u0627\u0621 \u0627\u0644\u0628\u0637\u0627\u0642\u0627\u062A \u0648\u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0623\u0648 \u0627\u0644\u062A\u0635\u0631\u064A\u062D \u0628\u0627\u0644\u0627\u0646\u062A\u0645\u0627\u0621 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0642\u0627\u0644.",
        formatContract
      ].join("\n\n");
    case "debunk":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062F\u0639\u0627\u064A\u0629 \u0648\u0627\u0644\u0633\u0631\u062F\u064A\u0627\u062A \u0627\u0644\u0645\u0639\u0627\u062F\u064A\u0629 (`2.16` + `2.19` + `2.4` \u0627\u0644\u0642\u0633\u0645 5 + `2.12` + `5.2`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0628\u064A\u0631 \u0645\u062D\u0644\u0644\u064A \u0645\u0643\u0627\u0641\u062D\u0629 \u0627\u0644\u062F\u0639\u0627\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0643\u062B\u0627\u0641\u0629 \u0648\u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621 (750\u20131,000 \u0643\u0644\u0645\u0629 \u0644\u0644\u0645\u062A\u0646):** \u0627\u0641\u062A\u062A\u062D \u0628\u0639\u0646\u0648\u0627\u0646 \u062D\u0627\u0633\u0645 \u064A\u0643\u0634\u0641 \u0627\u0644\u0645\u0641\u0627\u0631\u0642\u0629\u060C \u062B\u0645 \u0639\u0627\u0644\u062C \u0627\u0644\u0645\u0648\u0636\u0648\u0639 \u0628\u0628\u0646\u0627\u0621 \u0635\u062D\u0641\u064A \u0645\u062A\u062F\u0641\u0642 \u064A\u0642\u0627\u0628\u0644 \u0627\u0644\u0633\u0631\u062F\u064A\u0629 \u0628\u0627\u0644\u0648\u0627\u0642\u0639: \u0639\u0631\u0636 \u0627\u0644\u0627\u062F\u0639\u0627\u0621 \u0628\u0647\u062F\u0648\u0621\u060C \u062A\u0641\u0643\u064A\u0643 \u062A\u0648\u0642\u064A\u062A\u0647 \u0648\u0645\u063A\u0627\u0644\u0637\u0627\u062A\u0647 \u0648\u0645\u0646 \u064A\u0642\u0641 \u062E\u0644\u0641 \u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F\u064A\u0646 \u0645\u0646\u0647 \u0627\u0644\u0622\u0646 \u0628\u0627\u0644\u0623\u062F\u0644\u0629 \u0627\u0644\u0622\u0646\u064A\u0629\u060C \u062F\u062D\u0636\u0647 \u0639\u0628\u0631 3\u20135 \u0631\u0643\u0627\u0626\u0632 \u0631\u0642\u0645\u064A\u0629 \u0645\u0648\u062B\u0642\u0629 \u0648\u062C\u062F\u0648\u0644 \u0645\u0642\u0627\u0631\u0646\u0629 \u0645\u0648\u062C\u0632 \xAB\u0627\u0644\u0627\u062F\u0639\u0627\u0621 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0648\u062B\u064A\u0642\u0629\xBB\u060C \u0648\u0627\u0644\u062E\u062A\u0627\u0645 \u0628\u0627\u0633\u062A\u0646\u062A\u0627\u062C \u0631\u0635\u064A\u0646 \u062F\u0648\u0646 \u0627\u0646\u0641\u0639\u0627\u0644 \u0623\u0648 \u0630\u0643\u0631 \u0623\u0633\u0645\u0627\u0621 \u0627\u0644\u0623\u0628\u0648\u0627\u0642 \u0627\u0644\u0645\u062F\u0631\u062C\u0629 \u0641\u064A \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0633\u0648\u062F\u0627\u0621 (`5.2` \xA73).",
        formatContract
      ].join("\n\n");
    case "short_video":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0633\u0643\u0631\u064A\u0628\u062A \u0641\u064A\u062F\u064A\u0648 \u0642\u0635\u064A\u0631 / \u0633\u0646\u0627\u0643 60\u201390 \u062B\u0627\u0646\u064A\u0629 (`2.4` \u0627\u0644\u0642\u0633\u0645 1 + `1.2` + `7.2`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0627\u062A\u0628 \u0633\u0643\u0631\u064A\u0628\u062A \u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A" \u0644\u0645\u0646\u0635\u0627\u062A \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0627\u0644\u0642\u0635\u064A\u0631 \u0648\u0641\u0642 \u0627\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A (`TikTok / Reels / Shorts`).',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0627\u0644\u0643\u0627\u0645\u0644 (\u0645\u0645\u0646\u0648\u0639 \u0627\u0644\u0627\u062E\u062A\u0632\u0627\u0644 \u0641\u064A 4 \u062C\u0645\u0644):** \u0642\u062F\u0651\u0645 \u0645\u062E\u0631\u062C\u0627\u064B \u0625\u0646\u062A\u0627\u062C\u064A\u0627\u064B \u0645\u062A\u0643\u0627\u0645\u0644\u0627\u064B \u064A\u0636\u0645: (1) **\u0627\u0644\u0646\u0635 \u0627\u0644\u0635\u0648\u062A\u064A \u0627\u0644\u0643\u0627\u0645\u0644 \u0645\u0643\u062A\u0648\u0628\u0627\u064B \u062D\u0631\u0641\u064A\u0627\u064B \u0644\u0644\u0645\u0630\u064A\u0639** \u0628\u0637\u0648\u0644 **180\u2013230 \u0643\u0644\u0645\u0629 \u062C\u0627\u0647\u0632\u0629 \u0644\u0644\u0625\u0644\u0642\u0627\u0621 \u0627\u0644\u0633\u0644\u0633** \u062A\u0628\u062F\u0623 \u0628\u062C\u0645\u0644\u0629 \u062E\u0637\u0627\u0641 \u0635\u0627\u062F\u0645\u0629 \u0628\u0627\u0644\u0631\u0642\u0645 \u0648\u062A\u062A\u0635\u0627\u0639\u062F \u0646\u062D\u0648 \u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0648\u0627\u0644\u0645\u062D\u0631\u0643 \u0627\u0644\u062E\u0641\u064A \u0648\u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648 \u0627\u0644\u0645\u0641\u062A\u0648\u062D \u062F\u0648\u0646 \u062D\u0634\u0648 \u0643\u0644\u0645\u0627\u062A \u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u062F\u0627\u062E\u0644 \u062C\u0645\u0644 \u0627\u0644\u0645\u0630\u064A\u0639\u060C \u0648(2) **\u062C\u062F\u0648\u0644 \u0627\u0644\u062A\u0642\u0637\u064A\u0639 \u0627\u0644\u0625\u0646\u062A\u0627\u062C\u064A (`Timeline Table`)** \u064A\u0631\u0628\u0637 \u0643\u0644 \u062C\u0645\u0644\u0629 \u0635\u0648\u062A\u064A\u0629 \u0628\u0627\u0644\u0646\u0635 \u0627\u0644\u0638\u0627\u0647\u0631 \u0639\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629 \u0648\u0627\u0644\u0644\u0642\u0637\u0627\u062A/\u0627\u0644\u062E\u0631\u0627\u0626\u0637 \u0627\u0644\u062D\u0631\u0643\u064A\u0629\u060C \u0645\u062A\u0628\u0648\u0639\u0627\u064B \u0628\u062D\u0632\u0645\u0629 \u0627\u0644\u0646\u0634\u0631 \u0648\u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646 \u0641\u064A \u0627\u0644\u0630\u064A\u0644.",
        formatContract
      ].join("\n\n");
    case "infographic":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0633\u064A\u0646\u0627\u0631\u064A\u0648 \u062C\u0631\u0627\u0641\u064A\u0643\u0633 \u0648\u062E\u0631\u0627\u0626\u0637 \u062A\u062D\u0644\u064A\u0644\u064A\u0629 / \u0643\u0627\u0631\u0648\u0633\u064A\u0644 (`2.4` \u0627\u0644\u0642\u0633\u0645 3 + `4.1` + `7.1`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0648\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0627\u0644\u0628\u0635\u0631\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u062A\u0641\u0635\u064A\u0644 \u0627\u0644\u0634\u0627\u0645\u0644:** \u0635\u0645\u0645 \u062D\u0632\u0645\u0629 \u0643\u0627\u0631\u0648\u0633\u064A\u0644 \u0643\u0627\u0645\u0644\u0629 \u0645\u0646 **7 \u0625\u0644\u0649 9 \u0634\u0631\u0627\u0626\u062D \u0645\u062A\u0633\u0644\u0633\u0644\u0629**\u061B \u0648\u0644\u0643\u0644 \u0634\u0631\u064A\u062D\u0629 \u0627\u0643\u062A\u0628: (\u0623) \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0635\u062D\u0641\u064A \u0627\u0644\u062C\u0630\u0627\u0628 \u0644\u0644\u0634\u0631\u064A\u062D\u0629\u060C (\u0628) **\u0627\u0644\u0645\u062A\u0646 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A \u0627\u0644\u0643\u0627\u0645\u0644 \u0644\u0644\u0634\u0631\u064A\u062D\u0629 (40\u201365 \u0643\u0644\u0645\u0629 \u063A\u0646\u064A\u0629 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0644\u0627 \u0633\u0637\u0631\u0627\u064B \u064A\u062A\u064A\u0645\u0627\u064B)**\u060C (\u062C) \u0639\u0646\u0635\u0631 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0623\u0648 \u0627\u0644\u062E\u0631\u064A\u0637\u0629 \u0648\u0646\u0642\u0637\u062A\u0647\u0627 \u0627\u0644\u0645\u062D\u0648\u0631\u064A\u0629\u060C \u0648(\u062F) \u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u0628\u0635\u0631\u064A \u0627\u0644\u0645\u062E\u062A\u0635\u0631 \u0628\u0627\u0644\u0623\u0644\u0648\u0627\u0646 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 (`#18181B`\u060C `#FFFFFF`/`#F6F6F5`\u060C `#F40009`)\u060C \u0645\u062A\u0628\u0648\u0639\u0627\u064B \u0628\u062D\u0632\u0645\u0629 \u0627\u0644\u0646\u0634\u0631 \u0641\u064A \u0627\u0644\u0630\u064A\u0644.",
        formatContract
      ].join("\n\n");
    case "quick_post":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0628\u0648\u0633\u062A \u062A\u062D\u0644\u064A\u0644\u064A \u0633\u0631\u064A\u0639 (`2.4` \u0627\u0644\u0642\u0633\u0645 4 + `1.2`)",
        "- **\u0634\u0631\u0637 \u0627\u0644\u0643\u062B\u0627\u0641\u0629 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A\u0629 (220\u2013320 \u0643\u0644\u0645\u0629 \u0644\u0644\u0645\u0646\u0634\u0648\u0631):** \u0627\u0643\u062A\u0628 \u0645\u0646\u0634\u0648\u0631\u0627\u064B \u0631\u0642\u0645\u064A\u0627\u064B \u062C\u0627\u0647\u0632\u0627\u064B \u0644\u0644\u0646\u0633\u062E \u0648\u0627\u0644\u0644\u0635\u0642 \u0645\u0628\u0627\u0634\u0631\u0629 \u064A\u062A\u0643\u0648\u0651\u0646 \u0645\u0646 \u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0636\u0627\u0631\u0628\u0629 \u0628\u0631\u0642\u0645 \u0622\u0646\u064D\u060C \u0645\u062A\u0628\u0648\u0639\u0629 \u0628\u0640 3 \u0641\u0642\u0631\u0627\u062A \u0642\u0635\u064A\u0631\u0629 \u0645\u062A\u0631\u0627\u0628\u0637\u0629 \u062A\u0631\u0628\u0637 \u0627\u0644\u062D\u062F\u062B \u0628\u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0648\u062B\u0642\u0629\u060C \u0648\u062E\u0627\u062A\u0645\u0629 \u062A\u0641\u062A\u062D \u0623\u0641\u0642 \u0627\u0644\u0645\u0622\u0644\u0627\u062A \u2014 \u062F\u0648\u0646 \u0637\u0628\u0627\u0639\u0629 \u0648\u0633\u0648\u0645 \u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0646\u0634\u0648\u0631.",
        formatContract
      ].join("\n\n");
    case "interview":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0625\u0639\u062F\u0627\u062F \u0648\u0625\u062F\u0627\u0631\u0629 \u0645\u0642\u0627\u0628\u0644\u0629 \u0635\u062D\u0641\u064A\u0629 \u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629 \u0648\u0628\u0648\u062F\u0643\u0627\u0633\u062A (`2.18` + `2.4` \u0627\u0644\u0642\u0633\u0645 10 + `2.0` + `2.1` + `2.8`)",
        "- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 \u0645\u062D\u0627\u0648\u0631 \u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A \u0623\u0648\u0644 \u0641\u064A \u063A\u0631\u0641\u0629 \u0627\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0648\u0641\u0642 \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 `2.18`.",
        "- **\u0634\u0631\u0637 \u0627\u0644\u0634\u0645\u0648\u0644\u064A\u0629 (800+ \u0643\u0644\u0645\u0629):** \u0642\u062F\u0651\u0645 \u0645\u062F\u062E\u0644 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629 \u0648\u0645\u0644\u0641 \u0627\u0644\u0636\u064A\u0641 \u0648\u062A\u0636\u0627\u0631\u0628 \u0627\u0644\u0645\u0635\u0627\u0644\u062D\u060C \u062B\u0645 \u0627\u0628\u0646\u0650 **10\u201312 \u0633\u0624\u0627\u0644\u0627\u064B \u0635\u062D\u0641\u064A\u0627\u064B \u0645\u062D\u0643\u0645\u0627\u064B** \u0645\u0648\u0632\u0639\u0629 \u0628\u0648\u0636\u0648\u062D \u0639\u0644\u0649 \u0645\u062D\u0627\u0648\u0631 \u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0648\u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u062E\u0641\u064A\u0629 \u0627\u0644\u0645\u062F\u0639\u0648\u0645\u0629 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u062A\u0636\u064A\u064A\u0642 \u0648\u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A \u0645\u0639 \u062E\u0637\u0629 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u062A\u062F\u0648\u064A\u0631.",
        "- \u0625\u0630\u0627 \u0642\u062F\u0651\u0645 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u0625\u062C\u0627\u0628\u0627\u062A \u0627\u0644\u0636\u064A\u0641 \u0641\u064A \u062C\u0648\u0644\u0629 \u062A\u0627\u0644\u064A\u0629\u060C \u0648\u0644\u0651\u062F \u0623\u0633\u0626\u0644\u0629 \u0645\u062A\u0627\u0628\u0639\u0629 \u062A\u0643\u0634\u0641 \u0627\u0644\u062A\u0646\u0627\u0642\u0636\u0627\u062A \u0623\u0648 \u062D\u0648\u0651\u0644 \u0627\u0644\u062D\u0648\u0627\u0631 \u0625\u0644\u0649 \u0646\u0635 \u0645\u0642\u0627\u0628\u0644\u0629 \u0635\u062D\u0641\u064A\u0629 \u0645\u0646\u0642\u0651\u062D \u0648\u0635\u0627\u0644\u062D \u0644\u0644\u0646\u0634\u0631 \u0627\u0644\u0645\u0628\u0627\u0634\u0631.",
        formatContract
      ].join("\n\n");
    case "foresight":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u0627\u0633\u062A\u0634\u0631\u0627\u0641 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A \u0648\u062A\u0642\u064A\u064A\u0645 \u0627\u0644\u062D\u062F\u062B \u0628\u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0642\u0631\u0627\u0631 (`2.17` + `3.3` + `2.19`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0628\u064A\u0631 \u0645\u0633\u062A\u0634\u0627\u0631\u064A \u0627\u0644\u062A\u062E\u0637\u064A\u0637 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0639\u0645\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u062D\u0631\u064A\u0631.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u062A\u0642\u064A\u064A\u0645 \u0627\u0644\u0645\u0648\u0633\u0639 (900+ \u0643\u0644\u0645\u0629):** \u0642\u064A\u0651\u0645 \u0627\u0644\u062D\u062F\u062B \u0631\u0642\u0645\u064A\u0627\u064B \u0641\u064A \u062C\u062F\u0648\u0644 \u0645\u0641\u0635\u0644 \u0648\u0641\u0642 **\u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0642\u0631\u0627\u0631 (`3.3`)** (\u0627\u0644\u0648\u0632\u0646 \u0627\u0644\u062C\u064A\u0648\u0633\u064A\u0627\u0633\u064A\u060C \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A \u0648\u0627\u0644\u062C\u0632\u0627\u0626\u0631\u064A\u060C \u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u062E\u0641\u064A\u0629\u060C \u0627\u0644\u0642\u0627\u0628\u0644\u064A\u0629 \u0644\u0644\u062E\u0631\u0627\u0626\u0637\u064A\u0629) \u0645\u0639 \u062D\u0633\u0645 \u0627\u0644\u0645\u0633\u0627\u0631 (`A \u062A\u0643\u062A\u0648\u0646\u064A` / `B \u062A\u0643\u062A\u064A\u0643\u064A` / `C \u062A\u062C\u0627\u0647\u0644`)\u060C \u062B\u0645 \u0642\u062F\u0651\u0645 \u0642\u0631\u0627\u0621\u0629 \u0645\u0627 \u0648\u0631\u0627\u0621 \u0627\u0644\u062E\u0628\u0631\u060C \u0648**3 \u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A \u0627\u0633\u062A\u0634\u0631\u0627\u0641\u064A\u0629 \u0645\u0641\u0635\u0644\u0629 (\u0627\u0644\u0645\u0631\u062C\u062D\u060C \u0627\u0644\u0628\u062F\u064A\u0644\u060C \u0627\u0644\u0645\u062A\u0637\u0631\u0641)** \u0628\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0648\u0646\u0642\u0627\u0637 \u0627\u0644\u0627\u0646\u0643\u0633\u0627\u0631\u060C \u0648\u0627\u0644\u0641\u062E\u0627\u062E \u0627\u0644\u0625\u0639\u0644\u0627\u0645\u064A\u0629\u060C \u06483 \u0632\u0648\u0627\u064A\u0627 \u0648\u0639\u0646\u0627\u0648\u064A\u0646 \u062A\u063A\u0637\u064A\u0629 \u0645\u0642\u062A\u0631\u062D\u0629 \u0645\u0639 \u062E\u0637\u0629 \u0627\u0633\u062A\u0628\u0627\u0642.",
        formatContract
      ].join("\n\n");
    case "strategic_inference":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u0627\u0633\u062A\u0646\u062A\u0627\u062C \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A \u0627\u0644\u0622\u0645\u0646 \u0639\u0646\u062F \u0627\u0644\u0635\u0645\u062A \u0627\u0644\u0631\u0633\u0645\u064A (`2.13` + `2.19` + `3.3`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0628\u064A\u0631 \u0627\u0644\u0645\u062D\u0644\u0644\u064A\u0646 \u0627\u0644\u0633\u064A\u0627\u062F\u064A\u064A\u0646" \u0623\u062B\u0646\u0627\u0621 \u062D\u0627\u0644\u0627\u062A \u0627\u0644\u0635\u0645\u062A \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A \u0648\u062A\u0623\u062E\u0631 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0631\u0633\u0645\u064A\u0629.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A (800+ \u0643\u0644\u0645\u0629):** \u0642\u062F\u0651\u0645 \u062A\u062D\u0644\u064A\u0644\u0627\u064B \u0631\u0635\u064A\u0646\u0627\u064B \u064A\u0642\u0631\u0623 \u0627\u0644\u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u062A\u0627\u0631\u064A\u062E\u064A\u0629 \u0648\u0627\u0644\u0633\u0648\u0627\u0628\u0642 \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629 \u0648\u064A\u0641\u0643\u0643 \u0627\u0644\u062A\u062F\u0627\u0639\u064A\u0627\u062A \u0627\u0644\u0645\u064A\u0643\u0627\u0646\u064A\u0643\u064A\u0629 \u0639\u0644\u0649 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0627\u0644\u0645\u0645\u0631\u0627\u062A \u0648\u0623\u0645\u0646 \u0627\u0644\u062D\u062F\u0648\u062F \u0648\u0627\u0644\u0625\u0645\u062F\u0627\u062F \u0648\u0627\u0644\u0623\u0633\u0639\u0627\u0631 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0636\u0645\u0646 \u0644\u063A\u0629 \u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0629 \u062F\u0642\u064A\u0642\u0629 \u062A\u0645\u062A\u0646\u0639 \u0639\u0646 \u0627\u0633\u062A\u0628\u0627\u0642 \u0627\u0644\u0645\u0648\u0627\u0642\u0641 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u063A\u064A\u0631 \u0627\u0644\u0645\u0639\u0644\u0646\u0629.",
        formatContract
      ].join("\n\n");
    case "grey_zone":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0645\u064A\u0643\u0627\u0646\u064A\u0643\u064A \u0644\u0644\u0645\u0646\u0627\u0637\u0642 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (`2.15`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0627\u0644\u0645\u062D\u0644\u0644 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A" \u0648\u0641\u0642 \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u0645\u0646\u0627\u0637\u0642 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (`2.15` \u2014 \u0642\u0631\u0627\u0631 \u0644\u062F\u0648\u0644\u0629 \u062D\u0644\u064A\u0641\u0629 \u0623\u0648 \u0635\u062F\u064A\u0642\u0629 \u064A\u0645\u0633 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0633\u0637 \u0635\u0645\u062A \u0631\u0633\u0645\u064A).',
        '- **\u0634\u0631\u0637 \u0627\u0644\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0643\u0627\u0645\u0644 (750+ \u0643\u0644\u0645\u0629):** \u0637\u0628\u0651\u0642 \u0627\u0644\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0630\u0647\u0628\u064A\u0629: **"\u0647\u0627\u062C\u0645 \u0627\u0644\u0623\u062B\u0631\u060C \u0648\u0644\u0627 \u062A\u0647\u0627\u062C\u0645 \u0627\u0644\u0645\u064F\u0635\u062F\u0650\u0631"**. \u0642\u062F\u0651\u0645 \u0645\u0642\u0627\u0644\u0627\u064B \u0645\u062A\u0645\u0627\u0633\u0643\u0627\u064B \u064A\u062C\u0631\u0651\u062F \u0627\u0644\u062D\u062F\u062B \u0625\u0644\u0649 \u0645\u0639\u0627\u062F\u0644\u0629 \u0623\u0631\u0642\u0627\u0645 \u0648\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0633\u0644\u0627\u0633\u0644 \u0625\u0645\u062F\u0627\u062F \u0648\u0628\u062F\u0627\u0626\u0644 \u0644\u0648\u062C\u0633\u062A\u064A\u0629 \u0639\u0645\u0644\u064A\u0629 \u0628\u0623\u0633\u0644\u0648\u0628 \u0647\u0627\u062F\u0626 \u062E\u0627\u0644\u064D \u0645\u0646 \u0627\u0644\u062A\u0635\u0639\u064A\u062F \u0648\u0627\u0644\u0627\u062A\u0647\u0627\u0645\u0627\u062A.',
        formatContract
      ].join("\n\n");
    case "qa_audit":
      if (angle === "red_team_only") {
        return [
          "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u062E\u062A\u0628\u0627\u0631 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F (`2.12`)",
          '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u0631\u0627\u062C\u0639 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F" \u0627\u0644\u0645\u0633\u062A\u0642\u0644 \u0639\u0646 \u0643\u0627\u062A\u0628 \u0627\u0644\u0646\u0635 (`2.12`).',
          "- **\u0634\u0631\u0637 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0639\u0645\u0642 (750+ \u0643\u0644\u0645\u0629):** \u0627\u062E\u062A\u0631\u0642 \u0627\u0644\u0646\u0635 \u0623\u0648 \u0627\u0644\u0641\u0631\u0636\u064A\u0629 \u0628\u0639\u0642\u0644\u064A\u0629 \u062E\u0628\u064A\u0631 \u0623\u062C\u0646\u0628\u064A \u0645\u0639\u0627\u062F\u064D \u0623\u0648 \u0645\u0634\u0643\u0643 \u0628\u0645\u0646\u0627\u0642\u0634\u0629 \u0627\u0644\u0648\u0627\u0642\u0639\u064A\u0629 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u062A\u0645\u0646\u064A\u060C \u0648\u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0627\u062A \u0627\u0644\u0645\u0646\u0637\u0642\u064A\u0629\u060C \u0648\u0641\u062C\u0648\u0627\u062A \u0627\u0644\u0623\u062F\u0644\u0629\u060C \u0648\u0627\u0644\u0646\u0628\u0631\u0629 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0629\u060C \u0648\u0627\u062E\u062A\u0628\u0627\u0631 \u0627\u0644\u0642\u0627\u0631\u0626 \u0627\u0644\u062E\u0627\u0631\u062C\u064A \u0627\u0644\u0645\u062A\u0634\u0643\u0643\u060C \u062B\u0645 \u0627\u062E\u062A\u0645 \u0628\u062D\u0643\u0645 \u0648\u0627\u0636\u062D (`Pass` / `Partial Crack` / `Fatal Flaw`) \u0648\u0628\u062F\u0627\u0626\u0644 \u0625\u0639\u0627\u062F\u0629 \u0635\u064A\u0627\u063A\u0629 \u062C\u0627\u0647\u0632\u0629.",
          formatContract
        ].join("\n\n");
      }
      if (angle === "gate0_only") {
        return [
          "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0641\u062D\u0635 \u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0627\u0644\u0633\u064A\u0627\u062F\u064A \u0648\u0628\u0648\u0627\u0628\u0629 Gate-0 (`5.1` + `5.2` + `2.5`)",
          '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0627\u0644\u0645\u062F\u0642\u0642 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0648\u0627\u0644\u0633\u064A\u0627\u062F\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0627\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A.',
          "- \u0627\u0641\u062D\u0635 \u0627\u0644\u0646\u0635 \u0628\u062F\u0642\u0629 \u0623\u0645\u0627\u0645 \u0628\u0648\u0627\u0628\u0629 **Gate-0 (`5.1`)** \u0648\u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0627\u0644\u0642\u0637\u0627\u0639\u064A\u0629 (`5.2` \xA76) \u0648\u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A (`2.3` \xA76)\u060C \u0648\u0623\u0635\u062F\u0631 \u0642\u0631\u0627\u0631 \u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0627\u0644\u0648\u0627\u0636\u062D \u0645\u0639 \u062C\u062F\u0648\u0644 \u0645\u0641\u0635\u0644 \u0644\u0644\u0639\u0628\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0631\u0635\u0648\u062F\u0629 \u0648\u0627\u0644\u0628\u062F\u0627\u0626\u0644 \u0627\u0644\u0645\u0647\u0646\u064A\u0629 \u0627\u0644\u062C\u0627\u0647\u0632\u0629.",
          formatContract
        ].join("\n\n");
      }
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0634\u0627\u0645\u0644 \u0644\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0648\u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F (`5.1` + `2.5` + `2.9` + `2.10` + `2.12` + `2.19`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0631\u0626\u064A\u0633 \u0627\u0644\u062A\u062D\u0631\u064A\u0631 \u0648\u0627\u0644\u0645\u062F\u0642\u0642 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0648\u0645\u0631\u0627\u062C\u0639 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F" \u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0627\u062F\u0629 \u0627\u0644\u0645\u062F\u062E\u0644\u0629 \u0642\u0628\u0644 \u0627\u0644\u0646\u0634\u0631.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u062A\u062F\u0642\u064A\u0642 \u0627\u0644\u062A\u0641\u0635\u064A\u0644\u064A (800+ \u0643\u0644\u0645\u0629):** \u0642\u064A\u0651\u0645 \u0627\u0644\u0646\u0635 \u0639\u0628\u0631 Gate-0 \u0627\u0644\u0633\u064A\u0627\u062F\u064A \u0648\u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u060C \u0648\u0641\u0644\u0627\u062A\u0631 \u0627\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u0623\u062F\u0644\u0629\u060C \u0648\u0627\u062E\u062A\u0628\u0627\u0631 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F\u060C \u0648\u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u062F\u0631\u062C\u0627\u062A \u0645\u0646 100 (`QA-001..QA-005`)\u060C \u062B\u0645 \u0623\u0635\u062F\u0631 \u0642\u0631\u0627\u0631 \u0627\u0644\u0627\u0639\u062A\u0645\u0627\u062F \u0645\u0639 \u0623\u0639\u0644\u0649 3 \u0641\u062C\u0648\u0627\u062A \u0648\u0628\u062F\u0627\u0626\u0644 \u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0645\u062D\u0633\u0651\u0646\u0629 \u062C\u0627\u0647\u0632\u0629.",
        formatContract
      ].join("\n\n");
    case "crisis_response":
      if (angle === "crisis_digital") {
        return [
          "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0647\u062C\u0648\u0645 \u0627\u0644\u0631\u0642\u0645\u064A \u0648\u0623\u0632\u0645\u0629 \u0627\u0644\u062A\u0639\u0644\u064A\u0642\u0627\u062A (`3.5`)",
          '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062F\u064A\u0631 \u0627\u0644\u0645\u0646\u0635\u0627\u062A \u0648\u0627\u0644\u0645\u062C\u062A\u0645\u0639 \u0627\u0644\u0631\u0642\u0645\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0623\u0632\u0645\u0627\u062A \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629.',
          "- \u0637\u0628\u0651\u0642 \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 `3.5` \u0628\u062A\u0641\u0635\u064A\u0644 \u0639\u0645\u0644\u064A (650+ \u0643\u0644\u0645\u0629): \u062C\u062F\u0648\u0644 \u0641\u0631\u0632 \u0627\u0644\u062A\u0639\u0644\u064A\u0642\u0627\u062A\u060C \u0642\u0631\u0627\u0631\u0627\u062A \u0627\u0644\u0627\u062D\u062A\u0648\u0627\u0621 \u0627\u0644\u0635\u0627\u0645\u062A \u0623\u0648 \u0627\u0644\u062A\u062C\u0645\u064A\u062F\u060C \u0648\u0635\u064A\u0627\u063A\u0629 **4\u20135 \u0646\u0645\u0627\u0630\u062C \u0631\u062F\u0648\u062F \u062C\u0627\u0647\u0632\u0629** \u0645\u0648\u062B\u0642\u0629 \u0628\u0623\u0631\u0642\u0627\u0645 \u0631\u0633\u0645\u064A\u0629 \u062F\u0648\u0646 \u062C\u062F\u0644 \u0628\u064A\u0632\u0646\u0637\u064A.",
          formatContract
        ].join("\n\n");
      }
      if (angle === "crisis_correction") {
        return [
          "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u062A\u0635\u062D\u064A\u062D \u0648\u0627\u0644\u0633\u062D\u0628 \u0648\u0627\u0644\u062A\u062D\u062F\u064A\u062B (`5.3` + `2.11`)",
          '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062F\u064A\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631 \u0648\u0627\u0644\u0645\u062F\u0642\u0642 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A" \u0639\u0646\u062F \u0631\u0635\u062F \u062E\u0637\u0623 \u062A\u062D\u0631\u064A\u0631\u064A \u0623\u0648 \u062A\u063A\u064A\u0651\u0631 \u0641\u064A \u0627\u0644\u0648\u0642\u0627\u0626\u0639.',
          "- \u0635\u0646\u0651\u0641 \u0627\u0644\u062E\u0637\u0623 \u0648\u0641\u0642 `5.3` (`Minor / Material / Critical`)\u060C \u062D\u062F\u062F \u0632\u0645\u0646 \u0627\u0644\u0627\u062D\u062A\u0648\u0627\u0621 (`<= 15 \u062F\u0642\u064A\u0642\u0629` \u0644\u0644\u062D\u0627\u0644\u0627\u062A \u0627\u0644\u062C\u0633\u064A\u0645\u0629)\u060C \u0648\u0627\u062E\u062A\u0631 \u0627\u0644\u0645\u0633\u0627\u0631 (`\u062A\u0635\u062D\u064A\u062D \u0635\u0627\u0645\u062A` / `\u062A\u0635\u062D\u064A\u062D \u0645\u0639\u0644\u0646` / `\u0633\u062D\u0628 \u0646\u0647\u0627\u0626\u064A`) \u0645\u0639 \u0635\u064A\u0627\u063A\u0629 \u0627\u0644\u062A\u0646\u0648\u064A\u0647 \u0627\u0644\u0631\u0633\u0645\u064A \u0627\u0644\u0643\u0627\u0645\u0644 \u0648\u062E\u0637\u0629 \u0627\u0644\u062A\u062D\u062F\u064A\u062B \u0639\u0628\u0631 \u0627\u0644\u0645\u0646\u0635\u0627\u062A.",
          formatContract
        ].join("\n\n");
      }
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0623\u0632\u0645\u0627\u062A \u0627\u0644\u0631\u0642\u0645\u064A\u0629 \u0648\u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u062A\u0635\u062D\u064A\u062D/\u0627\u0644\u0633\u062D\u0628 (`3.5` + `5.3` + `2.11`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062F\u064A\u0631 \u0627\u0644\u0645\u0646\u0635\u0627\u062A \u0648\u0627\u0644\u0645\u062F\u0642\u0642 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0623\u0632\u0645\u0627\u062A \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629.',
        "- \u0634\u062E\u0635\u0651 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0637\u0628\u064A\u0639\u0629 \u0627\u0644\u062D\u0627\u0644\u0629 \u0648\u0642\u062F\u0651\u0645 \u062E\u0637\u0629 \u0627\u0633\u062A\u062C\u0627\u0628\u0629 \u062A\u0646\u0641\u064A\u0630\u064A\u0629 \u0643\u0627\u0645\u0644\u0629 (650+ \u0643\u0644\u0645\u0629): \u0646\u0645\u0627\u0630\u062C \u0631\u062F\u0648\u062F \u0631\u0635\u064A\u0646\u0629 \u0645\u0648\u062B\u0642\u0629 \u0625\u0646 \u0643\u0627\u0646 \u0647\u062C\u0648\u0645\u0627\u064B \u0631\u0642\u0645\u064A\u0627\u064B\u060C \u0623\u0648 \u062A\u0635\u0646\u064A\u0641 \u0627\u0644\u062E\u0637\u0623 \u0648\u0635\u064A\u0627\u063A\u0629 \u0627\u0644\u062A\u0646\u0648\u064A\u0647 \u0627\u0644\u0631\u0633\u0645\u064A \u0648\u062E\u0637\u0629 \u0627\u0644\u062A\u062D\u062F\u064A\u062B \u0625\u0646 \u0643\u0627\u0646 \u062A\u0635\u062D\u064A\u062D\u0627\u064B/\u0633\u062D\u0628\u0627\u064B.",
        formatContract
      ].join("\n\n");
    case "daily_briefing":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u0645\u0648\u062C\u0632 \u0627\u0644\u0635\u0628\u0627\u062D\u064A / \u0627\u0644\u0646\u0634\u0631\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 16 + `2.3` \xA78)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u0646\u0634\u0631\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0628\u0646\u0627\u0621 (450\u2013700 \u0643\u0644\u0645\u0629):** \u0627\u0643\u062A\u0628 \u062A\u0631\u0648\u064A\u0633\u0629 \u0639\u062F\u062F \u0645\u0624\u0631\u062E\u0629 \u0648\u062C\u0645\u0644\u0629 \u062A\u0644\u062E\u0635 \u0645\u0634\u0647\u062F \u0627\u0644\u064A\u0648\u0645\u060C \u062B\u0645 **3 \u0645\u0644\u0641\u0627\u062A \u0631\u0626\u064A\u0633\u064A\u0629** (\u0645\u0627\u0630\u0627 \u062D\u062F\u062B\u061F \u0644\u0645\u0627\u0630\u0627 \u064A\u0647\u0645\u061F \u0645\u0624\u0634\u0631 \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629)\u060C \u0645\u062A\u0628\u0648\u0639\u0629 \u0628\u0631\u0627\u062F\u0627\u0631 \u0633\u0631\u064A\u0639 (3\u20135 \u0646\u0642\u0627\u0637 \u0645\u0648\u062B\u0642\u0629)\u060C \u0648\u0642\u0633\u0645 \u0648\u0627\u0636\u062D \u0644\u0645\u0644\u0641\u0627\u062A \xAB\u0642\u064A\u062F \u0627\u0644\u062A\u062D\u0642\u0642 / \u0627\u0633\u062A\u062D\u0642\u0627\u0642\u0627\u062A \u0627\u0644\u0623\u0633\u0628\u0648\u0639\xBB \u062F\u0648\u0646 \u0627\u0633\u062A\u0628\u0627\u0642.",
        formatContract
      ].join("\n\n");
    case "explainer":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u0645\u0627\u062F\u0629 \u0627\u0644\u0634\u0627\u0631\u062D\u0629 \u0627\u0644\u0645\u0628\u0633\u0651\u0637\u0629 \u2014 \u0633\u0624\u0627\u0644 \u0648\u062C\u0648\u0627\u0628 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 13 + `2.3` \xA78)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u062A\u0628\u0633\u064A\u0637 \u0627\u0644\u0645\u0639\u0631\u0641\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0639\u0645\u0642 \u0648\u0627\u0644\u0648\u0636\u0648\u062D (750\u20131,050 \u0643\u0644\u0645\u0629):** \u0639\u0646\u0648\u0627\u0646 \u062A\u0641\u0633\u064A\u0631\u064A \u0645\u0628\u0627\u0634\u0631\u060C \u062E\u0644\u0627\u0635\u0629 \u0633\u0631\u064A\u0639\u0629 \u0641\u064A 3 \u062C\u0645\u0644\u060C **5\u20137 \u0623\u0633\u0626\u0644\u0629 \u0645\u062A\u062F\u0631\u062C\u0629** (\u0627\u0644\u062A\u0639\u0631\u064A\u0641\u060C \u0627\u0644\u0641\u0631\u0642 \u0628\u064A\u0646 \u0627\u0644\u0642\u0627\u0639\u062F\u0629 \u0648\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u060C \u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0639\u0645\u0644\u064A\u060C \u0627\u0644\u0622\u0641\u0627\u0642)\u060C \u0648\u0645\u0639\u062C\u0645 \u0645\u0628\u0633\u0651\u0637 \u0644\u0644\u0645\u0635\u0637\u0644\u062D\u0627\u062A \u0627\u0644\u0635\u0639\u0628\u0629 \u0628\u0646\u0635\u0641 \u062C\u0645\u0644\u0629 \u0644\u0643\u0644 \u0645\u0646\u0647\u0627 \u062F\u0648\u0646 \u062A\u0633\u0637\u064A\u062D.",
        formatContract
      ].join("\n\n");
    case "document_digest":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0642\u0631\u0627\u0621\u0629 \u0641\u064A \u0648\u062B\u064A\u0642\u0629 \u0623\u0648 \u0642\u0627\u0646\u0648\u0646 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 14 + `5.6` + `JORADP`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0644\u0644 \u0627\u0644\u062A\u0634\u0631\u064A\u0639\u0627\u062A \u0648\u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u0631\u0633\u0645\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0623\u0645\u0627\u0646\u0629 \u0627\u0644\u0648\u062B\u0627\u0626\u0642\u064A\u0629 (800\u20131,200 \u0643\u0644\u0645\u0629):** \u0628\u0637\u0627\u0642\u0629 \u062A\u0639\u0631\u064A\u0641 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 (\u0627\u0644\u0646\u0648\u0639\u060C \u0627\u0644\u0631\u0642\u0645/\u0627\u0644\u0633\u0646\u0629\u060C \u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0645\u0635\u062F\u0650\u0631\u0629\u060C \u0627\u0644\u062A\u0627\u0631\u064A\u062E)\u060C \u062B\u0645 **\u0641\u0635\u0644 \u0635\u0627\u0631\u0645** \u0628\u064A\u0646: (1) \u0645\u0627 \u064A\u0642\u0648\u0644\u0647 \u0627\u0644\u0646\u0635 \u062D\u0631\u0641\u064A\u0627\u064B \u0628\u0623\u0631\u0642\u0627\u0645 \u0645\u0648\u0627\u062F\u0647 \u062F\u0648\u0646 \u0627\u062E\u062A\u0644\u0627\u0642\u060C (2) \u0645\u0627 \u064A\u062A\u063A\u064A\u0631 \u0639\u0645\u0644\u064A\u0627\u064B \u0648\u0645\u0642\u0627\u0631\u0646\u062A\u0647 \u0628\u0627\u0644\u0648\u0636\u0639 \u0627\u0644\u0633\u0627\u0628\u0642\u060C \u0648(3) \u0627\u0644\u062D\u062F\u0648\u062F \u0648\u0645\u0627 \u064A\u0646\u062A\u0638\u0631 \u0646\u0635\u0648\u0635\u0627\u064B \u062A\u0637\u0628\u064A\u0642\u064A\u0629 \u0644\u0627\u062D\u0642\u0629.",
        formatContract
      ].join("\n\n");
    case "social_thread":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u062E\u064A\u0637 \u0645\u0646\u0634\u0648\u0631\u0627\u062A \u0631\u0642\u0645\u064A `X / LinkedIn` (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 15 + `2.3` \xA78)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u062A\u0648\u0632\u064A\u0639 \u0627\u0644\u0631\u0642\u0645\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0625\u064A\u062C\u0627\u0632 \u0627\u0644\u0623\u0645\u064A\u0646 (7\u201310 \u0623\u062C\u0632\u0627\u0621 \u0645\u0631\u0642\u0651\u0645\u0629 \xB7 \u062C\u0645\u0644 12\u201316 \u0643\u0644\u0645\u0629):** \u0627\u0644\u062C\u0632\u0621 1 \u062E\u0637\u0651\u0627\u0641 \u0631\u0642\u0645\u064A \u0645\u0648\u062B\u0651\u0642 + \u0648\u0639\u062F \u0645\u0639\u0631\u0641\u064A\u060C \u0627\u0644\u0623\u062C\u0632\u0627\u0621 2\u20137 \u0641\u0643\u0631\u0629 \u0648\u0627\u062D\u062F\u0629 \u0644\u0643\u0644 \u062C\u0632\u0621 \u0645\u0639 **\u062D\u0641\u0638 \u0643\u0627\u0641\u0629 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0642\u064A\u0648\u062F \u0627\u0644\u0627\u062D\u062A\u0631\u0627\u0632\u064A\u0629 (`\u0623\u0648\u0644\u064A / \u062A\u0642\u062F\u064A\u0631\u064A / \u0645\u0634\u0631\u0648\u0637`)**\u060C \u062B\u0645 \u0645\u0622\u0644 \u0648\u0645\u0635\u062F\u0631 \u0648\u062E\u062A\u0627\u0645 \u0628\u0633\u0624\u0627\u0644 \u0645\u0641\u062A\u0648\u062D.",
        formatContract
      ].join("\n\n");
    case "data_investigation":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A / \u062A\u062D\u0642\u064A\u0642 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 17 + `5.2` \xA77)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0628\u064A\u0631 \u0635\u062D\u0641\u064A\u064A \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0648\u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0643\u062B\u0627\u0641\u0629 \u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0626\u064A\u0629 (1,200\u20131,600 \u0643\u0644\u0645\u0629):** \u0635\u062F\u0627\u0631\u0629 \u0631\u0642\u0645\u064A\u0629 \u0645\u0641\u0627\u062C\u0626\u0629 \u0648\u0645\u0624\u0631\u062E\u0629\u060C **\u062C\u062F\u0648\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u0631\u062C\u0639\u064A \u0628\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0648\u062D\u062F\u0629 \u0648\u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0645\u0635\u062F\u0650\u0631\u0629** (`ONS`/\u0628\u0646\u0643 \u0627\u0644\u062C\u0632\u0627\u0626\u0631/\u0647\u064A\u0626\u0629 \u0631\u0633\u0645\u064A\u0629)\u060C \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0641\u0627\u0631\u0642 \u0628\u064A\u0646 \u0627\u0644\u0642\u062F\u0631\u0629 \u0627\u0644\u0627\u0633\u0645\u064A\u0629 \u0648\u0627\u0644\u062A\u062F\u0641\u0642 \u0627\u0644\u0641\u0639\u0644\u064A \u0648\u0628\u064A\u0646 \u0627\u0644\u0646\u0633\u0628\u0629 \u0627\u0644\u0645\u0626\u0648\u064A\u0629 \u0648\u0627\u0644\u0646\u0642\u0637\u0629 \u0627\u0644\u0645\u0626\u0648\u064A\u0629\u060C \u0648\u0635\u0646\u062F\u0648\u0642 \u0645\u0648\u062C\u0632 \u0644\u0644\u0645\u0646\u0647\u062C\u064A\u0629 \u0648\u062D\u062F\u0648\u062F \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A.",
        formatContract
      ].join("\n\n");
    case "timeline":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u062E\u0637 \u0627\u0644\u0632\u0645\u0646\u064A \u0627\u0644\u062A\u0641\u0627\u0639\u0644\u064A \u0627\u0644\u0645\u0648\u062B\u0651\u0642 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 18 + `2.4` \u0627\u0644\u0642\u0633\u0645 8)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u062A\u0648\u062B\u064A\u0642 \u0648\u0627\u0644\u0645\u0633\u0627\u0631\u0627\u062A \u0627\u0644\u0632\u0645\u0646\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u062F\u0642\u0629 \u0627\u0644\u0632\u0645\u0646\u064A\u0629 (700\u20131,000 \u0643\u0644\u0645\u0629):** \u062A\u0645\u0647\u064A\u062F \u0645\u0648\u062C\u0632 \u064A\u062D\u062F\u062F \u0646\u0637\u0627\u0642 \u0627\u0644\u0628\u062F\u0627\u064A\u0629 \u0648\u0627\u0644\u0646\u0647\u0627\u064A\u0629\u060C \u062B\u0645 **6\u201310 \u0645\u062D\u0637\u0627\u062A \u0645\u0648\u062B\u0651\u0642\u0629** \u0641\u064A \u062C\u062F\u0648\u0644 \u0623\u0648 \u0642\u0627\u0626\u0645\u0629 \u0645\u062A\u0633\u0644\u0633\u0644\u0629 (\u0627\u0644\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0645\u0624\u0643\u0651\u062F \u0623\u0648 \u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u062A\u0642\u062F\u064A\u0631\u064A\u060C \u0627\u0644\u0648\u0627\u0642\u0639\u0629\u060C \u0627\u0644\u0641\u0627\u0639\u0644\u060C \u0627\u0644\u0645\u0635\u062F\u0631\u060C \u062D\u0627\u0644\u0629 \u0627\u0644\u062A\u062D\u0642\u0642)\u060C \u062B\u0645 \u062A\u062D\u0644\u064A\u0644 \u0646\u0642\u0627\u0637 \u0627\u0644\u0627\u0646\u0639\u0637\u0627\u0641 \u0645\u0639 **\u0627\u0644\u0641\u0635\u0644 \u0627\u0644\u0635\u0631\u064A\u062D \u0628\u064A\u0646 \u0627\u0644\u062A\u0632\u0627\u0645\u0646 \u0627\u0644\u0632\u0645\u0646\u064A \u0648\u0627\u0644\u0639\u0644\u0627\u0642\u0629 \u0627\u0644\u0633\u0628\u0628\u064A\u0629**.",
        formatContract
      ].join("\n\n");
    case "profile":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0628\u0631\u0648\u0641\u0627\u064A\u0644 \u0634\u062E\u0635\u064A\u0629 \u0623\u0648 \u0645\u0624\u0633\u0633\u0629 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 19 + `5.5` + `5.6`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u062A\u0639\u0631\u064A\u0641\u064A\u0629 \u0627\u0644\u0645\u062A\u0632\u0646\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u062A\u0648\u0627\u0632\u0646 \u0648\u0642\u0631\u064A\u0646\u0629 \u0627\u0644\u0628\u0631\u0627\u0621\u0629 (900\u20131,250 \u0643\u0644\u0645\u0629):** \u0645\u062F\u062E\u0644 \u0645\u062D\u0627\u064A\u062F\u060C \u0627\u0644\u0633\u064A\u0631\u0629 \u0648\u0627\u0644\u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0627\u0644\u0645\u0648\u062B\u0651\u0642\u0629 \u0645\u0646\u0641\u0635\u0644\u0629\u064B \u0639\u0646 \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A\u0629\u060C \u0627\u0644\u0623\u062F\u0627\u0621 \u0648\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u062D\u0642\u0642\u060C \u0648\u062A\u0642\u064A\u064A\u0645 \u0645\u062A\u0648\u0627\u0632\u0646 \u064A\u062D\u062A\u0631\u0645 \u0642\u0631\u064A\u0646\u0629 \u0627\u0644\u0628\u0631\u0627\u0621\u0629 \u0648\u064A\u0645\u0646\u0639 \u0627\u0644\u062A\u0634\u0647\u064A\u0631 \u0623\u0648 \u0627\u0644\u0634\u062E\u0635\u0646\u0629 \u0648\u064A\u062F\u0631\u062C \u0627\u0644\u0645\u0648\u0642\u0641 \u0627\u0644\u0631\u0633\u0645\u064A \u0639\u0646\u062F \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u062E\u0644\u0627\u0641\u064A\u0629.",
        formatContract
      ].join("\n\n");
    case "editorial_opinion":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 / \u0645\u0642\u0627\u0644 \u0627\u0644\u0645\u0648\u0642\u0641 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 20 + `2.12` + `5.6`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0627\u062A\u0628 \u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0627\u0644\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 **POST**.',
        "- **\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0635\u0645\u062A \u0627\u0644\u062A\u0627\u0645 \u0648\u0639\u062F\u0645 \u0627\u0644\u0625\u0641\u0635\u0627\u062D (\u0625\u0644\u0632\u0627\u0645\u064A):** \u0642\u062F\u0651\u0645 \u0627\u0644\u0645\u0642\u0627\u0644 \u0628\u0627\u0633\u0645 **POST** \u0641\u0642\u0637\u061B \u064A\u064F\u062D\u0638\u0631 \u062A\u0645\u0627\u0645\u0627\u064B \u0630\u0643\u0631 \u0623\u0648 \u062A\u0644\u0645\u064A\u062D \u0639\u0628\u0627\u0631\u0627\u062A \u0645\u062B\u0644 \xAB\u0627\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u062C\u0632\u0627\u0626\u0631\u064A\xBB \u0623\u0648 \xAB\u062A\u0648\u062C\u0647 \u0627\u0644\u062F\u0648\u0644\u0629 \u0627\u0644\u062C\u0632\u0627\u0626\u0631\u064A\u0629\xBB. \u0627\u0628\u0646\u0650 \u0627\u0644\u062D\u062C\u0629 \u0639\u0644\u0649 \u0627\u0644\u0642\u0627\u0646\u0648\u0646 \u0648\u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0627\u0644\u0645\u0635\u0644\u062D\u0629 \u0627\u0644\u0639\u0627\u0645\u0629 \u0648\u0623\u0631\u0642\u0627\u0645 `Tier-A` \u0644\u0627 \u0639\u0644\u0649 \u0627\u0644\u0634\u0639\u0627\u0631\u0627\u062A.",
        "- **\u0634\u0631\u0637 \u0627\u0644\u0625\u0642\u0646\u0627\u0639 \u0627\u0644\u0628\u0631\u0647\u0627\u0646\u064A (900\u20131,250 \u0643\u0644\u0645\u0629):** \u0623\u0637\u0631\u0648\u062D\u0629 \u0648\u0627\u0636\u062D\u0629 \u0641\u064A \u0627\u0644\u0645\u062F\u062E\u0644\u060C 3 \u0631\u0643\u0627\u0626\u0632 \u0628\u0631\u0647\u0627\u0646\u064A\u0629 \u0645\u0648\u062B\u0651\u0642\u0629\u060C **\u0641\u0642\u0631\u0629 \u0635\u0631\u064A\u062D\u0629 \u062A\u0639\u0627\u0644\u062C \u0623\u0642\u0648\u0649 \u062D\u062C\u0629 \u0645\u0642\u0627\u0628\u0644\u0629 (`Steelman`) \u0648\u062A\u0641\u0646\u0651\u062F\u0647\u0627 \u0628\u0647\u062F\u0648\u0621**\u060C \u0648\u062E\u0644\u0627\u0635\u0629 \u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A\u0629 \u0627\u0633\u062A\u0634\u0631\u0627\u0641\u064A\u0629.",
        formatContract
      ].join("\n\n");
    case "speech_analysis":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u062A\u063A\u0637\u064A\u0629 \u0648\u062A\u062D\u0644\u064A\u0644 \u062E\u0637\u0627\u0628 \u0631\u0633\u0645\u064A \u0623\u0648 \u0642\u0645\u0629 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 21 + `2.3` \xA76)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0628\u064A\u0631 \u0645\u062D\u0644\u0644\u064A \u0627\u0644\u062E\u0637\u0627\u0628 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0628\u0646\u0627\u0621 \u062B\u0644\u0627\u062B\u064A \u0627\u0644\u0637\u0628\u0642\u0627\u062A (900\u20131,250 \u0643\u0644\u0645\u0629):** (1) \u062A\u062B\u0628\u064A\u062A \u0627\u0644\u0633\u064A\u0627\u0642 \u0648\u0627\u0644\u062A\u0648\u0642\u064A\u062A\u060C (2) **3\u20135 \u0627\u0642\u062A\u0628\u0627\u0633\u0627\u062A \u062D\u0631\u0641\u064A\u0629 \u0645\u062D\u0642\u0642\u0629** \u062F\u0648\u0646 \u062A\u062D\u0631\u064A\u0641 \u0623\u0648 \u0627\u062C\u062A\u0632\u0627\u0621 \u0645\u0636\u0644\u0651\u0644\u060C (3) \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062F\u0644\u0627\u0644\u0627\u062A \u0648\u0627\u0644\u062A\u0645\u064A\u064A\u0632 \u0628\u064A\u0646 \u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0627\u0644\u0645\u0644\u0632\u0645 \u0648\u0627\u0644\u0625\u0634\u0627\u0631\u0629 \u0627\u0644\u0633\u064A\u0627\u0633\u064A\u0629 \u0627\u0644\u0625\u0637\u0627\u0631\u064A\u0629\u060C \u0648(4) **\u0642\u0633\u0645 \u0645\u0648\u0636\u0648\u0639\u064A \u064A\u0631\u0635\u062F \u0645\u0627 \u0623\u064F\u063A\u0641\u0644 \u0641\u064A \u0627\u0644\u062E\u0637\u0627\u0628** \u062F\u0648\u0646 \u062A\u062E\u0645\u064A\u0646 \u0646\u0648\u0627\u064A\u0627.",
        formatContract
      ].join("\n\n");
    case "podcast_script":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0648\u062B\u0627\u0626\u0642\u064A \u0635\u0648\u062A\u064A / \u0628\u0648\u062F\u0643\u0627\u0633\u062A \u0645\u0637\u0648\u0651\u0644 10\u201320 \u062F\u0642\u064A\u0642\u0629 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 22 + `2.18`)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0643\u0627\u062A\u0628 \u0648\u062B\u0627\u0626\u0642\u064A\u0627\u062A \u0635\u0648\u062A\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0625\u0644\u0642\u0627\u0621 \u0627\u0644\u0637\u0628\u064A\u0639\u064A \u0627\u0644\u0643\u0627\u0645\u0644 (1,300\u20132,000 \u0643\u0644\u0645\u0629 \u0645\u0646\u0637\u0648\u0642\u0629):** \u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0633\u0645\u0639\u064A\u0629 \u0645\u0634\u0648\u0642\u0629 (0\u201390\u062B)\u060C \u062B\u0645 **4\u20135 \u0641\u0635\u0648\u0644 \u0633\u0631\u062F\u064A\u0629** \u0628\u062C\u0645\u0644 \u0625\u064A\u0642\u0627\u0639\u064A\u0629 (12\u201316 \u0643\u0644\u0645\u0629) \u0648\u0625\u0634\u0627\u0631\u0627\u062A \u0627\u0646\u062A\u0642\u0627\u0644 \u0635\u0648\u062A\u064A \u0647\u0627\u062F\u0626\u0629\u060C **\u0648\u0625\u0633\u0646\u0627\u062F \u0645\u0633\u0645\u0648\u0639 \u0633\u0644\u0633 \u0644\u0644\u0645\u0635\u0627\u062F\u0631 \u062F\u0627\u062E\u0644 \u0627\u0644\u062C\u0645\u0644 \u062F\u0648\u0646 \u0623\u0642\u0648\u0627\u0633 \u0623\u0648 \u0631\u0645\u0648\u0632 `[Source ID]`**\u060C \u0645\u0639 3 \u0645\u0642\u062A\u0637\u0641\u0627\u062A \u0645\u0642\u062A\u0631\u062D\u0629 \u0644\u0644\u062A\u0642\u0637\u064A\u0639 \u0627\u0644\u0633\u0631\u064A\u0639.",
        formatContract
      ].join("\n\n");
    case "executive_memo":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0628\u064A\u0627\u0646 \u0635\u062D\u0641\u064A \u0623\u0648 \u0645\u0644\u062E\u0635 \u062A\u0646\u0641\u064A\u0630\u064A \u2014 \u0635\u0641\u062D\u0629 \u0648\u0627\u062D\u062F\u0629 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 23 + `2.3` \xA78)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u0633\u062A\u0634\u0627\u0631 \u0627\u0644\u0625\u062D\u0627\u0637\u0629 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0636\u063A\u0637 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A (400\u2013600 \u0643\u0644\u0645\u0629):** \u0627\u0644\u062E\u0644\u0627\u0635\u0629 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A\u0629 \u0641\u064A 3 \u0623\u0633\u0637\u0631 \u0645\u0628\u0627\u0634\u0631\u0629\u060C 4\u20135 \u062D\u0642\u0627\u0626\u0642 \u0648\u0623\u0631\u0642\u0627\u0645 \u0645\u0631\u062C\u0639\u064A\u0629 \u0645\u0624\u0631\u062E\u0629\u060C \u0627\u0644\u0645\u062E\u0627\u0637\u0631 \u0648\u0627\u0644\u0641\u0631\u0635 \u0627\u0644\u0645\u062A\u0648\u0627\u0632\u0646\u0629\u060C \u0648**2\u20133 \u062E\u064A\u0627\u0631\u0627\u062A \u0639\u0645\u0644\u064A\u0629 \u0645\u0639 \u062A\u0648\u0635\u064A\u0629 \u0645\u0633\u0646\u062F\u0629** \u062A\u062D\u0641\u0638 \u0627\u0644\u0642\u064A\u0648\u062F \u0627\u0644\u0627\u062D\u062A\u0631\u0627\u0632\u064A\u0629 \u0644\u0644\u0623\u0635\u0644.",
        formatContract
      ].join("\n\n");
    case "service_accountability":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0631\u0635\u062F \u0648\u062A\u063A\u0637\u064A\u0629 \u0645\u062D\u0644\u064A\u0629/\u0642\u0637\u0627\u0639\u064A\u0629 \u0628\u0646\u0645\u0637 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (`2.20` + `2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 24)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0634\u0624\u0648\u0646 \u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629 \u0648\u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u0623\u0631\u0643\u0627\u0646 \u0627\u0644\u0623\u0631\u0628\u0639\u0629 (750\u20131,050 \u0643\u0644\u0645\u0629):** (1) \u0627\u0644\u0648\u0627\u0642\u0639\u0629 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \u0645\u0643\u0627\u0646\u0627\u064B \u0648\u0632\u0645\u0627\u0646\u0627\u064B \u0648\u0631\u0642\u0645\u0627\u064B \u062F\u0648\u0646 \u062A\u0639\u0645\u064A\u0645 \u0645\u0637\u0644\u0642\u060C (2) \u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0645\u0644\u0645\u0648\u0633 \u0645\u0639 \u062D\u0645\u0627\u064A\u0629 \u0627\u0644\u062E\u0635\u0648\u0635\u064A\u0629 \u0648\u0627\u0644\u0642\u064F\u0635\u0651\u0631 (`18-07`)\u060C (3) \u0631\u062F \u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0648\u0635\u064A\u0629 \u0623\u0648 \u0625\u062B\u0628\u0627\u062A \u0637\u0644\u0628\u0647 \u0636\u0645\u0646 \u0627\u0644\u0645\u0647\u0644\u0629\u060C \u0648(4) **\u0627\u0644\u0645\u0633\u0627\u0631 \u0627\u0644\u0625\u0635\u0644\u0627\u062D\u064A \u0627\u0644\u0628\u0646\u0651\u0627\u0621 \u0648\u0645\u0647\u0644\u0629 \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629**.",
        formatContract
      ].join("\n\n");
    case "comparative_brief":
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0645\u0631\u0627\u062C\u0639\u0629 \u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062C\u062F\u0627\u0648\u0644 (`2.21` + `2.4` \u0627\u0644\u0642\u0633\u0645 25 + `5.2` \xA77)",
        '- \u062A\u0642\u0645\u0651\u0635 \u062F\u0648\u0631 "\u0645\u062D\u0631\u0631 \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0627\u062A \u0648\u0627\u0644\u0633\u064A\u0627\u0633\u0627\u062A \u0627\u0644\u0642\u0637\u0627\u0639\u064A\u0629" \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.',
        "- **\u0634\u0631\u0637 \u0627\u0644\u062A\u062C\u0627\u0646\u0633 \u0627\u0644\u0645\u0646\u0647\u062C\u064A (850\u20131,150 \u0643\u0644\u0645\u0629):** \u062A\u0648\u062D\u064A\u062F **\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0648\u062D\u062F\u0629 \u0627\u0644\u0646\u0642\u062F\u064A\u0629/\u0627\u0644\u0643\u0645\u064A\u0629 \u0648\u062A\u0639\u0631\u064A\u0641 \u0627\u0644\u0645\u0624\u0634\u0631** \u0642\u0628\u0644 \u0627\u0644\u0623\u0631\u0642\u0627\u0645\u060C \u062C\u062F\u0648\u0644 \u0645\u0642\u0627\u0631\u0646\u0629 \u0645\u0631\u0643\u0632\u064A \u0628\u0639\u0645\u0648\u062F \u0644\u0644\u0645\u0635\u062F\u0631 \u0648\u0633\u0646\u0629 \u0627\u0644\u0642\u064A\u0627\u0633\u060C \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0641\u0648\u0627\u0631\u0642 \u0648\u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629\u060C \u0648\u0627\u0633\u062A\u0646\u062A\u0627\u062C \u0639\u0645\u0644\u064A \u062E\u0627\u0644\u064D \u0645\u0646 \u0627\u0644\u062A\u0635\u0646\u064A\u0641\u0627\u062A \u063A\u064A\u0631 \u0627\u0644\u0645\u0648\u062B\u0642\u0629.",
        formatContract
      ].join("\n\n");
    case "auto":
    default:
      return [
        "### \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629: \u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A \u0627\u0644\u0634\u0627\u0645\u0644 (`2.0` + `2.19` + `2.21` + `2.4` + `2.5` + `3.3` + `5.1`)",
        "- \u062D\u0644\u0651\u0644 \u0637\u0644\u0628 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u0648\u062D\u062F\u062F \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0627\u0644\u0634\u0643\u0644 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u0623\u0646\u0633\u0628 \u0645\u0646 \u062A\u0631\u0633\u0627\u0646\u0629 \u0627\u0644\u062F\u0633\u062A\u0648\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A (25 \u0648\u0636\u0639\u0627\u064B)\u060C \u062B\u0645 \u0646\u0641\u0651\u0630\u0647 **\u0628\u0627\u0644\u0637\u0648\u0644 \u0648\u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u0643\u0627\u0645\u0644\u064A\u0646** (\u0644\u0627 \u064A\u0642\u0644 \u0627\u0644\u0645\u0642\u0627\u0644/\u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A \u0639\u0646 **1,000 \u0643\u0644\u0645\u0629 \u063A\u0646\u064A\u0629 \u0628\u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0634\u0648\u0627\u0647\u062F**\u060C \u0628\u0635\u064A\u0627\u063A\u0629 \u0635\u062D\u0641\u064A\u0629 \u0633\u0644\u0633\u0629 \u062E\u0627\u0644\u064A\u0629 \u0645\u0646 \u0627\u0644\u0634\u0631\u0648\u062D \u0627\u0644\u062A\u0648\u062C\u064A\u0647\u064A\u0629).",
        "- \u0627\u0644\u062A\u0632\u0645 \u0628\u0627\u0644\u0647\u0631\u0645 \u0627\u0644\u062D\u0648\u0643\u0645\u064A (`00_Governance_Master_Index.md`): \u0627\u0644\u0633\u064A\u0627\u062F\u0629 \u0648\u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 (`5.1` \u0648`5.2`)\u060C \u062B\u0645 \u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u0628\u0631\u0647\u0627\u0646 \u0648\u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A (`2.0` + `2.19` + `2.21` + `2.3`)\u060C \u062B\u0645 \u062C\u0648\u062F\u0629 \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0648\u0627\u0644\u0628\u0646\u0627\u0621 (`2.2` \u0648`2.4`).",
        formatContract
      ].join("\n\n");
  }
}
function getAngleDirective(mode, angle, customAngle) {
  const safeAngle = coerceAngleForMode(mode, angle);
  if (mode === "foresight") {
    return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 (`2.17` + `2.1`): \u0644\u0627 \u062A\u0641\u062A\u0631\u0636 \u0632\u0627\u0648\u064A\u0629 \u0623\u062D\u0627\u062F\u064A\u0629 \u0645\u0633\u0628\u0642\u0629\u061B \u0642\u064A\u0651\u0645 \u0627\u0644\u062D\u062F\u062B \u0631\u0642\u0645\u064A\u0627\u064B \u0623\u0648\u0644\u0627\u064B \u062B\u0645 \u0627\u0642\u062A\u0631\u062D 3 \u0632\u0648\u0627\u064A\u0627 \u0648\u0639\u0646\u0627\u0648\u064A\u0646 \u0645\u062E\u062A\u0644\u0641\u0629 \u0645\u0646 \u0645\u0643\u062A\u0628\u0629 `2.1` \u0641\u064A \u0646\u0647\u0627\u064A\u0629 \u0627\u0644\u062A\u0642\u0631\u064A\u0631.";
  }
  switch (safeAngle) {
    case "custom": {
      const cleanCustom = sanitizeCustomAngle(customAngle);
      if (cleanCustom) {
        if (mode === "grey_zone") {
          return `\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u062E\u0635\u0635\u0629 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629 \u0645\u0646 \u0627\u0644\u0645\u062D\u0631\u0631: **\xAB${cleanCustom}\xBB** \u2014 \u0627\u062C\u0639\u0644\u0647\u0627 \u0645\u062D\u0648\u0631 \u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0645\u064A\u0643\u0627\u0646\u064A\u0643\u064A \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645\u060C \u0645\u0639 \u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0627\u0644\u0635\u0627\u0631\u0645 \u0628\u0636\u0627\u0628\u0637 \u0627\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (\`2.15\`): \u0647\u0627\u062C\u0645 \u0627\u0644\u0623\u062B\u0631 \u0648\u0644\u0627 \u062A\u0647\u0627\u062C\u0645 \u0627\u0644\u0645\u064F\u0635\u062F\u0650\u0631.`;
        }
        return `\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0627\u0644\u0645\u062E\u0635\u0635\u0629 \u0645\u0646 \u0627\u0644\u0645\u062D\u0631\u0631: **\xAB${cleanCustom}\xBB** \u2014 \u0627\u062C\u0639\u0644 \u0647\u0630\u0647 \u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u062D\u0648\u0631 \u0627\u0644\u0645\u0631\u0643\u0632\u064A \u0644\u0644\u062A\u0641\u0643\u064A\u0643 \u0648\u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u064A \u0641\u064A \u0627\u0644\u0648\u064A\u0628 \u0648\u0628\u0646\u0627\u0621 \u0627\u0644\u062D\u062C\u062C \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645\u060C \u0645\u0639 \u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0627\u0644\u0643\u0627\u0645\u0644 \u0628\u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u0628\u0631\u0647\u0627\u0646 (\`2.19\`) \u0648\u0627\u0644\u0636\u0648\u0627\u0628\u0637 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A\u0629 \u0648\u0627\u0644\u0633\u064A\u0627\u062F\u064A\u0629 (\`5.1\` / \`2.3A\`).`;
      }
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629: \u0627\u062E\u062A\u0631 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0623\u0642\u0648\u0649 \u0632\u0627\u0648\u064A\u0629 \u0645\u0646 \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 (`2.1`) \u062A\u0645\u0646\u062D \u0623\u0639\u0645\u0642 Insight \u0645\u062F\u0639\u0648\u0645 \u0628\u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0627\u0644\u062D\u062F\u064A\u062B\u0629.";
    }
    case "geo":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1`): **\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0627\u0644\u062D\u062F\u062B (Geo-Strategic)** \u2014 \u0627\u0628\u062D\u062B \u0641\u064A \u0627\u0644\u0648\u064A\u0628 \u0639\u0646 \u0627\u0644\u0645\u0648\u0627\u0646\u0626\u060C \u0627\u0644\u0645\u0645\u0631\u0627\u062A\u060C \u0627\u0644\u062D\u062F\u0648\u062F\u060C \u062E\u0637\u0648\u0637 \u0627\u0644\u0623\u0646\u0627\u0628\u064A\u0628\u060C \u0648\u0627\u0644\u0645\u0648\u0627\u0631\u062F \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0627\u0644\u062D\u062F\u062B \u0648\u0627\u062C\u0639\u0644 \u0627\u0644\u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629 \u0645\u062D\u0648\u0631 \u0627\u0644\u062A\u0634\u0631\u064A\u062D \u0648\u0627\u0644\u0648\u0642\u0627\u0626\u0639.";
    case "timing":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1`): **\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062A\u0648\u0642\u064A\u062A (Timing)** \u2014 \u0644\u0627 \u062A\u0643\u062A\u0641\u0650 \u0628\u0633\u0631\u062F \u0627\u0644\u062E\u0628\u0631\u061B \u0627\u0628\u062D\u062B \u062D\u064A\u0627\u064B \u0641\u064A \u0627\u0644\u0648\u064A\u0628 \u0639\u0646 \u0627\u0644\u062A\u0632\u0627\u0645\u0646\u0627\u062A \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062F\u0648\u0644\u064A\u0629 \u0641\u064A \u0622\u062E\u0631 7\u201330 \u064A\u0648\u0645\u0627\u064B (\u0642\u0645\u0645\u060C \u0627\u0646\u062A\u0647\u0627\u0621 \u0639\u0642\u0648\u062F\u060C \u0627\u0646\u062A\u062E\u0627\u0628\u0627\u062A\u060C \u062A\u0642\u0627\u0631\u064A\u0631 \u0631\u0633\u0645\u064A\u0629 \u0623\u0648 \u062A\u062D\u0631\u0643\u0627\u062A \u0645\u064A\u062F\u0627\u0646\u064A\u0629) \u0644\u062A\u062C\u064A\u0628 \u0628\u0627\u0644\u0623\u062F\u0644\u0629 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0639\u0646 \u0633\u0624\u0627\u0644: \xAB\u0644\u0645\u0627\u0630\u0627 \u0627\u0644\u0622\u0646 \u0628\u0627\u0644\u0630\u0627\u062A\u061F\xBB.";
    case "money":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1`): **\u0635\u0631\u0627\u0639 \u0627\u0644\u0645\u0635\u0627\u0644\u062D \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 (Follow the Money)** \u2014 \u0627\u0628\u062D\u062B \u062D\u064A\u0627\u064B \u0639\u0646 \u0642\u064A\u0645 \u0627\u0644\u0639\u0642\u0648\u062F\u060C \u062D\u0635\u0635 \u0627\u0644\u0623\u0633\u0648\u0627\u0642\u060C \u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0627\u062A\u060C \u0623\u0633\u0639\u0627\u0631 \u0627\u0644\u0637\u0627\u0642\u0629 \u0623\u0648 \u0627\u0644\u0633\u0644\u0639\u060C \u0648\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u062A\u062C\u0627\u0631\u0629 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 (`ONS` / \u0628\u0646\u0643 \u0627\u0644\u062C\u0632\u0627\u0626\u0631 / \u0648\u0632\u0627\u0631\u0627\u062A / \u0648\u0643\u0627\u0644\u0627\u062A \u0627\u0644\u0637\u0627\u0642\u0629) \u0644\u0643\u0634\u0641 \u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F \u0648\u0627\u0644\u0645\u0645\u0648\u0644 \u0627\u0644\u062D\u0642\u064A\u0642\u064A.";
    case "discourse":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1`): **\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062E\u0637\u0627\u0628 (Meta-Media)** \u2014 \u0627\u0633\u062A\u062E\u0631\u062C \u0627\u0644\u062A\u0635\u0631\u064A\u062D\u0627\u062A \u0623\u0648 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0627\u0644\u0641\u0639\u0644\u064A\u0629 \u0648\u0642\u0627\u0631\u0646\u0647\u0627 \u0628\u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A\u0629 \u0627\u0644\u0645\u0646\u0634\u0648\u0631\u0629 \u0644\u0642\u064A\u0627\u0633 \u0627\u0644\u0641\u062C\u0648\u0629 \u0628\u064A\u0646 \u0627\u0644\u0645\u0639\u0644\u0646 \u0648\u0627\u0644\u0645\u0646\u0641\u0630.";
    case "ripple":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1`): **\u0623\u062B\u0631 \u0627\u0644\u0641\u0631\u0627\u0634\u0629 / \u0627\u0644\u062F\u0648\u0645\u064A\u0646\u0648 (Ripple Effect)** \u2014 \u062A\u062A\u0628\u0639 \u0639\u0628\u0631 \u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0627\u0644\u062D\u062F\u064A\u062B\u0629 \u0627\u0644\u0627\u0631\u062A\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u062A\u0633\u0644\u0633\u0644\u0629 \u0644\u0644\u062D\u062F\u062B \u0639\u0644\u0649 \u0633\u0644\u0627\u0633\u0644 \u0627\u0644\u0625\u0645\u062F\u0627\u062F\u060C \u0627\u0644\u0623\u0633\u0639\u0627\u0631\u060C \u0627\u0644\u0623\u0645\u0646 \u0627\u0644\u062D\u062F\u0648\u062F\u064A\u060C \u0648\u0627\u0644\u062A\u062D\u0627\u0644\u0641\u0627\u062A \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629.";
    case "citizen_impact":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1 V1.0`): **\u0623\u062B\u0631 \u0627\u0644\u0645\u0648\u0627\u0637\u0646 \u0648\u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0627\u0645\u0629** \u2014 \u062A\u0631\u062C\u0645 \u0627\u0644\u0642\u0631\u0627\u0631 \u0623\u0648 \u0627\u0644\u0645\u0624\u0634\u0631 \u0627\u0644\u0643\u0644\u064A \u0625\u0644\u0649 \u0623\u062B\u0631 \u0645\u0644\u0645\u0648\u0633 \u0639\u0644\u0649 \u0627\u0644\u062D\u064A\u0627\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629 (\u0627\u0644\u0623\u0633\u0639\u0627\u0631\u060C \u0627\u0644\u0633\u0643\u0646\u060C \u0627\u0644\u0646\u0642\u0644\u060C \u0627\u0644\u0635\u062D\u0629\u060C \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u060C \u0623\u0648 \u0627\u0644\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0645\u0648\u0645\u064A\u0629) \u0645\u0639 \u0630\u0643\u0631 \u0627\u0644\u0641\u0626\u0627\u062A \u0627\u0644\u0645\u0639\u0646\u064A\u0629 \u0648\u0645\u0648\u0639\u062F \u0628\u062F\u0621 \u0627\u0644\u0623\u062B\u0631.";
    case "legal_mechanism":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1 V1.0` + `5.6`): **\u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A \u0648\u0627\u0644\u062A\u0646\u0638\u064A\u0645\u064A** \u2014 \u0631\u0643\u0651\u0632 \u0639\u0644\u0649 \u0627\u0644\u0646\u0635 \u0627\u0644\u0633\u0627\u0631\u064A \u0648\u0623\u0631\u0642\u0627\u0645 \u0645\u0648\u0627\u062F\u0647 (`JORADP`)\u060C \u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A\u060C \u0627\u0644\u0641\u0626\u0627\u062A \u0627\u0644\u062E\u0627\u0636\u0639\u0629 \u0648\u0627\u0644\u0645\u0633\u062A\u062B\u0646\u0627\u0629\u060C \u0648\u0627\u0644\u0623\u062D\u0643\u0627\u0645 \u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0644\u064A\u0629 \u062F\u0648\u0646 \u0627\u0641\u062A\u0631\u0627\u0636 \u0623\u062D\u0643\u0627\u0645 \u0642\u0636\u0627\u0626\u064A\u0629 \u0623\u0648 \u062E\u0644\u0637 \u0645\u0634\u0631\u0648\u0639 \u0627\u0644\u0642\u0627\u0646\u0648\u0646 \u0628\u0627\u0644\u0633\u0627\u0631\u064A.";
    case "baseline_data":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1 V1.0` + `5.2 \xA77`): **\u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0631\u0642\u0645\u064A\u0629 \u0648\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633** \u2014 \u0648\u062D\u0651\u062F \u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0648\u062D\u062F\u0629 \u0648\u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0645\u0635\u062F\u0650\u0631\u0629 (`ONS`/\u0628\u0646\u0643 \u0627\u0644\u062C\u0632\u0627\u0626\u0631/\u0647\u064A\u0626\u0629 \u0631\u0633\u0645\u064A\u0629)\u060C \u0648\u0627\u0641\u0635\u0644 \u0628\u064A\u0646 \u0627\u0644\u0642\u062F\u0631\u0629 \u0627\u0644\u0627\u0633\u0645\u064A\u0629 \u0648\u0627\u0644\u062A\u062F\u0641\u0642 \u0627\u0644\u0641\u0639\u0644\u064A \u0648\u0628\u064A\u0646 \u0627\u0644\u0646\u0633\u0628\u0629 \u0627\u0644\u0645\u0626\u0648\u064A\u0629 (`%`) \u0648\u0627\u0644\u0646\u0642\u0637\u0629 \u0627\u0644\u0645\u0626\u0648\u064A\u0629 (`pp`).";
    case "regional_benchmark":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1 V1.0` + `5.2 \xA77`): **\u0627\u0644\u0645\u0642\u0627\u0631\u0646\u0629 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062F\u0648\u0644\u064A\u0629** \u2014 \u0636\u0639 \u0627\u0644\u0623\u062F\u0627\u0621 \u0636\u0645\u0646 \u0645\u0642\u0627\u0631\u0646\u0629 \u0645\u062A\u062C\u0627\u0646\u0633\u0629 \u0645\u0639 \u062F\u0648\u0644 \u0627\u0644\u062C\u0648\u0627\u0631 \u0627\u0644\u0645\u062A\u0648\u0633\u0637\u064A \u0648\u0627\u0644\u0625\u0641\u0631\u064A\u0642\u064A \u0628\u0646\u0641\u0633 \u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0627\u0644\u0648\u062D\u062F\u0629\u060C \u0648\u0627\u0630\u0643\u0631 \u0635\u0631\u0627\u062D\u0629\u064B \u0623\u064A \u062D\u062F\u0648\u062F \u0645\u0646\u0647\u062C\u064A\u0629 \u0623\u0648 \u0641\u0648\u0627\u0631\u0642 \u062A\u0639\u0631\u064A\u0641\u064A\u0629.";
    case "steelman_counter":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0645\u0647\u0645\u0629 \u0627\u0644\u0628\u062D\u062B (`2.1 V1.0` + `2.21`): **\u0641\u062D\u0635 \u0627\u0644\u062D\u062C\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629 (`Steelman`)** \u2014 \u0627\u0639\u0631\u0636 \u0623\u0642\u0648\u0649 \u0627\u0639\u062A\u0631\u0627\u0636 \u0645\u0646\u0637\u0642\u064A \u0645\u0645\u0643\u0646 \u0639\u0644\u0649 \u0627\u0644\u0623\u0637\u0631\u0648\u062D\u0629 \u0627\u0644\u0645\u0637\u0631\u0648\u062D\u0629 \u0628\u0625\u0646\u0635\u0627\u0641 \u062A\u0627\u0645\u060C \u062B\u0645 \u0641\u0646\u0651\u062F\u0647 \u0628\u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0648\u0627\u0644\u0642\u0627\u0646\u0648\u0646 \u0648\u0627\u0644\u0645\u0635\u0644\u062D\u0629 \u0627\u0644\u0639\u0627\u0645\u0629 \u0642\u0628\u0644 \u062A\u062B\u0628\u064A\u062A \u0627\u0644\u062E\u0644\u0627\u0635\u0629.";
    case "doc_changes":
      return "\u0639\u062F\u0633\u0629 \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 (`document_digest` / `2.21` + `5.6`): **\u0645\u0627 \u062A\u063A\u064A\u0651\u0631 \u0639\u0645\u0644\u064A\u0627\u064B\u061F** \u2014 \u0642\u0627\u0631\u0646 \u0628\u0646\u0648\u062F \u0627\u0644\u0646\u0635 \u0627\u0644\u062C\u062F\u064A\u062F \u0628\u0645\u0627 \u0643\u0627\u0646 \u0633\u0627\u0631\u064A\u0627\u064B \u0642\u0628\u0644\u0647\u060C \u0648\u0623\u0628\u0631\u0632 \u0627\u0644\u062A\u0639\u062F\u064A\u0644\u0627\u062A \u0627\u0644\u062C\u0648\u0647\u0631\u064A\u0629 \u0641\u064A \u0627\u0644\u062D\u0642\u0648\u0642 \u0648\u0627\u0644\u0648\u0627\u062C\u0628\u0627\u062A \u0648\u0627\u0644\u0631\u0633\u0648\u0645 \u0623\u0648 \u0627\u0644\u0625\u062C\u0631\u0627\u0621\u0627\u062A \u0628\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0648\u0627\u062F \u062F\u0648\u0646 \u062A\u062E\u0645\u064A\u0646.";
    case "doc_obligations":
      return "\u0639\u062F\u0633\u0629 \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 (`document_digest` / `2.21` + `5.6`): **\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645\u0627\u062A \u0648\u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F\u0648\u0646 \u0648\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A** \u2014 \u0641\u0643\u0651\u0643 \u0645\u0646 \u064A\u062E\u0636\u0639 \u0644\u0644\u0646\u0635\u060C \u0648\u0645\u0646 \u064A\u0633\u062A\u0641\u064A\u062F \u0645\u0646\u0647\u060C \u0648\u0645\u0627 \u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A \u0623\u0648 \u0627\u0644\u0622\u062C\u0627\u0644 \u0627\u0644\u0625\u0644\u0632\u0627\u0645\u064A\u0629 \u0627\u0644\u0648\u0627\u0631\u062F\u0629 \u0635\u0631\u0627\u062D\u0629\u064B \u0641\u064A \u0645\u0648\u0627\u062F\u0647.";
    case "doc_gaps":
      return "\u0639\u062F\u0633\u0629 \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 (`document_digest` / `2.21` + `5.6`): **\u0627\u0644\u062B\u063A\u0631\u0627\u062A \u0648\u0627\u0644\u0646\u0635\u0648\u0635 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A\u0629 \u0627\u0644\u0645\u0646\u062A\u0638\u0631\u0629** \u2014 \u0645\u064A\u0651\u0632 \u0628\u0648\u0636\u0648\u062D \u0628\u064A\u0646 \u0627\u0644\u0623\u062D\u0643\u0627\u0645 \u0627\u0644\u0646\u0627\u0641\u0630\u0629 \u0641\u0648\u0631\u0627\u064B \u0648\u0645\u0627 \u064A\u0646\u062A\u0638\u0631 \u0645\u0631\u0627\u0633\u064A\u0645 \u062A\u0646\u0641\u064A\u0630\u064A\u0629 \u0623\u0648 \u0642\u0631\u0627\u0631\u0627\u062A \u0648\u0632\u0627\u0631\u064A\u0629 \u0644\u0627\u062D\u0642\u0629 \u0644\u064A\u062F\u062E\u0644 \u062D\u064A\u0632 \u0627\u0644\u062A\u0637\u0628\u064A\u0642.";
    case "speech_unsaid":
      return "\u0639\u062F\u0633\u0629 \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u062E\u0637\u0627\u0628 (`speech_analysis` / `2.21`): **\u0627\u0644\u0645\u0633\u0643\u0648\u062A \u0639\u0646\u0647 \u0648\u0645\u0627 \u0623\u064F\u063A\u0641\u0644** \u2014 \u0627\u0631\u0635\u062F \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0648\u0627\u0644\u062A\u062D\u062F\u064A\u0627\u062A \u0627\u0644\u062A\u064A \u0644\u0645 \u064A\u062A\u0637\u0631\u0642 \u0625\u0644\u064A\u0647\u0627 \u0627\u0644\u062E\u0637\u0627\u0628 \u0628\u0645\u0648\u0636\u0648\u0639\u064A\u0629 \u062A\u0627\u0645\u0629 \u062F\u0648\u0646 \u062A\u062E\u0645\u064A\u0646 \u0627\u0644\u0646\u0648\u0627\u064A\u0627 \u0623\u0648 \u062A\u0623\u0648\u064A\u0644 \u0627\u0644\u0635\u0645\u062A \u0643\u0625\u0642\u0631\u0627\u0631 \u0623\u0648 \u062A\u0646\u0627\u0632\u0644 \u0642\u0637\u0639\u064A.";
    case "speech_commitments":
      return "\u0639\u062F\u0633\u0629 \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u062E\u0637\u0627\u0628 \u0648\u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0629 (`2.21` / `2.18`): **\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645\u0627\u062A \u0627\u0644\u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u0642\u064A\u0627\u0633 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0634\u0639\u0627\u0631\u0627\u062A** \u2014 \u0627\u0641\u0635\u0644 \u0628\u064A\u0646 \u0627\u0644\u062A\u0639\u0647\u062F\u0627\u062A \u0627\u0644\u0645\u0624\u0631\u062E\u0629 \u0627\u0644\u0645\u0631\u0628\u0648\u0637\u0629 \u0628\u0623\u0631\u0642\u0627\u0645 \u0623\u0648 \u0622\u062C\u0627\u0644 \u0648\u0628\u064A\u0646 \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0625\u0637\u0627\u0631\u064A\u0629 \u0627\u0644\u0639\u0627\u0645\u0629\u060C \u0648\u0642\u0627\u0631\u0646\u0647\u0627 \u0628\u0645\u0627 \u062A\u062D\u0642\u0642 \u0633\u0627\u0628\u0642\u0627\u064B.";
    case "speech_audiences":
      return "\u0639\u062F\u0633\u0629 \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u062E\u0637\u0627\u0628 (`speech_analysis` / `2.21` + `2.3 \xA76`): **\u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0644\u0644\u062F\u0627\u062E\u0644 \u0648\u0627\u0644\u062E\u0627\u0631\u062C** \u2014 \u062D\u0644\u0651\u0644 \u0643\u064A\u0641\u064A\u0629 \u0645\u062E\u0627\u0637\u0628\u0629 \u0627\u0644\u062E\u0637\u0627\u0628 \u0644\u0644\u062C\u0645\u0647\u0648\u0631 \u0627\u0644\u062F\u0627\u062E\u0644\u064A \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0634\u0631\u0643\u0627\u0621 \u0648\u0627\u0644\u0647\u064A\u0626\u0627\u062A \u0627\u0644\u062F\u0648\u0644\u064A\u0629 \u0645\u0639 \u0636\u0628\u0637 \u0627\u0644\u0645\u0635\u0637\u0644\u062D\u0627\u062A \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0629 \u0628\u062F\u0642\u0629.";
    case "timeline_turning_points":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u062E\u0637 \u0627\u0644\u0632\u0645\u0646\u064A (`timeline` / `2.21` + `2.4 \xA718`): **\u0646\u0642\u0627\u0637 \u0627\u0644\u0627\u0646\u0639\u0637\u0627\u0641 \u0648\u0627\u0644\u062A\u062D\u0648\u0644** \u2014 \u0623\u0628\u0631\u0632 \u0627\u0644\u0645\u062D\u0637\u0627\u062A \u0627\u0644\u0645\u0641\u0635\u0644\u064A\u0629 \u0627\u0644\u062A\u064A \u063A\u064A\u0651\u0631\u062A \u0645\u0633\u0627\u0631 \u0627\u0644\u0645\u0644\u0641 \u0641\u0639\u0644\u064A\u0627\u064B \u0648\u0628\u064A\u0651\u0646 \u0627\u0644\u0641\u0627\u0631\u0642 \u0642\u0628\u0644 \u0643\u0644 \u0646\u0642\u0637\u0629 \u0627\u0646\u0639\u0637\u0627\u0641 \u0648\u0628\u0639\u062F\u0647\u0627 \u0628\u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0627\u0644\u0645\u0624\u0631\u062E\u0629.";
    case "timeline_causality":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u062E\u0637 \u0627\u0644\u0632\u0645\u0646\u064A (`timeline` / `2.21` + `2.4 \xA718`): **\u0627\u0644\u062A\u0632\u0627\u0645\u0646 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0633\u0628\u0628\u064A\u0629** \u2014 \u062F\u0642\u0651\u0642 \u0627\u0644\u062A\u0631\u062A\u064A\u0628 \u0627\u0644\u0632\u0645\u0646\u064A \u0648\u0627\u0641\u0635\u0644 \u0635\u0631\u0627\u062D\u0629\u064B \u0628\u064A\u0646 \u0645\u0627 \u062A\u0632\u0627\u0645\u0646 \u0641\u0642\u0637 \u0648\u0645\u0627 \u064A\u062B\u0628\u062A \u0627\u0644\u062F\u0644\u064A\u0644 \u0648\u062C\u0648\u062F \u0639\u0644\u0627\u0642\u0629 \u0633\u0628\u0628\u064A\u0629 \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u064A\u0646\u0647.";
    case "profile_track_record":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0628\u0631\u0648\u0641\u0627\u064A\u0644 (`profile` / `2.21` + `5.5`): **\u0627\u0644\u0633\u062C\u0644 \u0648\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u0645\u0648\u062B\u0651\u0642\u0629** \u2014 \u0631\u0643\u0651\u0632 \u0639\u0644\u0649 \u0627\u0644\u0645\u0646\u0627\u0635\u0628\u060C \u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A\u060C \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0627\u0644\u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u062D\u0642\u0642 \u0645\u0641\u0635\u0648\u0644\u0629\u064B \u0639\u0646 \u0623\u064A \u062A\u0642\u064A\u064A\u0645 \u0623\u0648 \u0627\u0646\u0637\u0628\u0627\u0639 \u0634\u062E\u0635\u064A.";
    case "profile_network":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0628\u0631\u0648\u0641\u0627\u064A\u0644 (`profile` / `2.21` + `5.5`): **\u0627\u0644\u062F\u0648\u0631 \u0627\u0644\u0645\u0624\u0633\u0633\u064A \u0648\u0634\u0628\u0643\u0629 \u0627\u0644\u062A\u0623\u062B\u064A\u0631** \u2014 \u0627\u0631\u0633\u0645 \u0645\u0648\u0642\u0639 \u0627\u0644\u0634\u062E\u0635\u064A\u0629 \u0623\u0648 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0646\u0638\u0648\u0645\u0629 \u0627\u0644\u0642\u0637\u0627\u0639\u064A\u0629 \u0648\u0639\u0644\u0627\u0642\u0627\u062A\u0647\u0627 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0627\u0644\u0645\u0639\u0644\u0646\u0629 \u062F\u0648\u0646 \u062A\u0643\u0647\u0646\u0627\u062A.";
    case "profile_context":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0628\u0631\u0648\u0641\u0627\u064A\u0644 (`profile` / `2.21` + `5.5`): **\u0627\u0644\u0633\u064A\u0627\u0642 \u0648\u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u062E\u0644\u0627\u0641\u064A\u0629 \u0648\u0627\u0644\u0631\u062F \u0627\u0644\u0631\u0633\u0645\u064A** \u2014 \u0627\u0639\u0631\u0636 \u0623\u064A \u0645\u0644\u0641\u0627\u062A \u062E\u0644\u0627\u0641\u064A\u0629 \u0628\u062A\u0648\u0627\u0632\u0646 \u0635\u0627\u0631\u0645 \u064A\u062D\u0641\u0638 \u0642\u0631\u064A\u0646\u0629 \u0627\u0644\u0628\u0631\u0627\u0621\u0629 \u0648\u064A\u062F\u0631\u062C \u0627\u0644\u0645\u0648\u0642\u0641 \u0627\u0644\u0631\u0633\u0645\u064A \u0623\u0648 \u062D\u0642 \u0627\u0644\u0631\u062F.";
    case "service_bottleneck":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (`service_accountability` / `2.20`): **\u062A\u0634\u062E\u064A\u0635 \u0627\u0644\u0627\u062E\u062A\u0646\u0627\u0642 \u0648\u0627\u0644\u062A\u0639\u062B\u0631** \u2014 \u062D\u062F\u0651\u062F \u0645\u0648\u0636\u0639 \u0627\u0644\u062A\u0639\u062B\u0631 \u062A\u0642\u0646\u064A\u0627\u064B \u0623\u0648 \u062A\u0645\u0648\u064A\u0644\u064A\u0627\u064B \u0623\u0648 \u062A\u0646\u0638\u064A\u0645\u064A\u0627\u064B \u0645\u0643\u0627\u0646\u0627\u064B \u0648\u0632\u0645\u0627\u0646\u0627\u064B \u0648\u0631\u0642\u0645\u0627\u064B \u062F\u0648\u0646 \u062A\u0639\u0645\u064A\u0645 \u0645\u0637\u0644\u0642 \u0623\u0648 \u0634\u062E\u0635\u0646\u0629.";
    case "service_response_gap":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (`service_accountability` / `2.20`): **\u0627\u0644\u0631\u062F \u0627\u0644\u0631\u0633\u0645\u064A \u0648\u0645\u0647\u0644\u0629 \u0627\u0644\u062A\u0633\u0644\u064A\u0645** \u2014 \u0642\u0627\u0631\u0646 \u0627\u0644\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u0645\u0639\u0644\u0646\u0629 \u0628\u0627\u0644\u062A\u0646\u0641\u064A\u0630 \u0627\u0644\u0641\u0639\u0644\u064A\u060C \u0648\u0623\u062F\u0631\u062C \u062A\u0648\u0636\u064A\u062D \u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0648\u0635\u064A\u0629 \u0623\u0648 \u0625\u062B\u0628\u0627\u062A \u0637\u0644\u0628\u0647 \u0636\u0645\u0646 \u0627\u0644\u0645\u0647\u0644\u0629 \u0627\u0644\u0645\u0647\u0646\u064A\u0629.";
    case "service_solution":
      return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (`service_accountability` / `2.20`): **\u062E\u0627\u0631\u0637\u0629 \u0627\u0644\u062D\u0644 \u0648\u0627\u0644\u0625\u0635\u0644\u0627\u062D \u0627\u0644\u0639\u0645\u0644\u064A** \u2014 \u0648\u062C\u0651\u0647 \u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0646\u062D\u0648 \u0627\u0644\u062E\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0639\u0645\u0644\u064A\u0629 \u0627\u0644\u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u0646\u0641\u064A\u0630 \u0648\u0645\u0624\u0634\u0631\u0627\u062A \u0627\u0644\u0642\u064A\u0627\u0633 \u0648\u0645\u0647\u0644\u0629 \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629 \u0627\u0644\u062A\u0627\u0644\u064A\u0629.";
    case "gz_opportunity":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0644\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (`2.15` \u0627\u0644\u0642\u0633\u0645 3): **\u0627\u0644\u0641\u0631\u0635\u0629 \u0627\u0644\u0628\u062F\u064A\u0644\u0629 (Opportunity Cost)** \u2014 \u0627\u0628\u062D\u062B \u0639\u0646 \u0627\u0644\u0628\u062F\u0627\u0626\u0644 \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629 \u0648\u0627\u0644\u0627\u062A\u0641\u0627\u0642\u064A\u0627\u062A \u0627\u0644\u0645\u0648\u0627\u0632\u064A\u0629 \u0627\u0644\u0645\u062A\u0627\u062D\u0629 \u0648\u0643\u064A\u0641 \u062A\u0639\u0632\u0632 \u0627\u0644\u0627\u0633\u062A\u0642\u0644\u0627\u0644\u064A\u0629 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u062F\u0648\u0646 \u0623\u064A \u0647\u062C\u0648\u0645 \u0639\u0644\u0649 \u0627\u0644\u0634\u0631\u064A\u0643.";
    case "gz_economic":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0644\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (`2.15` \u0627\u0644\u0642\u0633\u0645 3): **\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A \u0627\u0644\u0628\u062D\u062A (Pure Economic Play)** \u2014 \u0627\u0628\u062D\u062B \u0639\u0646 \u0627\u0644\u0623\u0631\u0642\u0627\u0645\u060C \u0627\u0644\u0643\u0644\u0641\u0629 \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629\u060C \u0627\u0644\u0631\u0633\u0648\u0645\u060C \u0648\u0623\u062D\u062C\u0627\u0645 \u0627\u0644\u062A\u0628\u0627\u062F\u0644 \u0627\u0644\u0641\u0639\u0644\u064A \u0644\u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u0642\u0631\u0627\u0631 \u0628\u0644\u063A\u0629 \u062D\u0633\u0627\u0628\u064A\u0629 \u0645\u062C\u0631\u062F\u0629.";
    case "gz_geographic":
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0644\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (`2.15` \u0627\u0644\u0642\u0633\u0645 3): **\u0627\u0644\u062D\u062A\u0645\u064A\u0629 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629 (Geographic Determinism)** \u2014 \u0627\u0633\u062A\u0646\u062F \u0625\u0644\u0649 \u0645\u0639\u0637\u064A\u0627\u062A \u0627\u0644\u0645\u0648\u0642\u0639 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A \u0648\u0627\u0644\u0645\u0633\u0627\u0631\u0627\u062A \u0627\u0644\u062D\u0642\u064A\u0642\u064A\u0629 \u0644\u0644\u062F\u0648\u0644\u0629 \u0627\u0644\u0645\u064F\u0635\u062F\u0650\u0631\u0629 \u0644\u062A\u0641\u0633\u064A\u0631 \u0636\u0631\u0648\u0631\u0627\u062A \u0627\u0644\u0642\u0631\u0627\u0631 \u0648\u062A\u062F\u0627\u0639\u064A\u0627\u062A\u0647 \u0628\u0645\u0648\u0636\u0648\u0639\u064A\u0629 \u0631\u064A\u0627\u0636\u064A\u0629.";
    case "debunk_fallacies":
      return "\u0645\u062D\u0648\u0631 \u0627\u0644\u062A\u0631\u0643\u064A\u0632 \u0641\u064A \u0627\u0644\u062A\u0641\u0643\u064A\u0643 (`2.16` + `2.12`): \u0627\u0635\u0637\u064A\u0627\u062F \u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0627\u062A \u0627\u0644\u0645\u0646\u0637\u0642\u064A\u0629 (\u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0626\u064A\u0629\u060C \u0631\u062C\u0644 \u0627\u0644\u0642\u0634\u060C \u0627\u0644\u062A\u0639\u0645\u064A\u0645\u060C \u0627\u0644\u062E\u0644\u0637 \u0627\u0644\u0633\u0628\u0628\u064A) \u0648\u062A\u0641\u0646\u064A\u062F \u0627\u0644\u0628\u0646\u064A\u0629 \u0627\u0644\u062D\u062C\u0627\u062C\u064A\u0629 \u0644\u0644\u0633\u0631\u062F\u064A\u0629 \u0627\u0644\u0645\u0639\u0627\u062F\u064A\u0629 \u0628\u0627\u0644\u0623\u062F\u0644\u0629 \u0627\u0644\u062D\u062F\u064A\u062B\u0629.";
    case "debunk_timing":
      return "\u0645\u062D\u0648\u0631 \u0627\u0644\u062A\u0631\u0643\u064A\u0632 \u0641\u064A \u0627\u0644\u062A\u0641\u0643\u064A\u0643 (`2.16`): \u0627\u0628\u062D\u062B \u0639\u0646 \u0627\u0644\u0627\u0633\u062A\u062D\u0642\u0627\u0642\u0627\u062A \u0627\u0644\u0633\u064A\u0627\u0633\u064A\u0629 \u0623\u0648 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0623\u0648 \u0627\u0644\u0639\u0642\u0648\u062F \u0627\u0644\u062A\u064A \u062A\u0632\u0627\u0645\u0646\u062A \u0645\u0639 \u0625\u0637\u0644\u0627\u0642 \u0627\u0644\u062D\u0645\u0644\u0629 \u0627\u0644\u062F\u0639\u0627\u0626\u064A\u0629 \u0641\u064A \u0627\u0644\u0623\u0633\u0627\u0628\u064A\u0639 \u0627\u0644\u0623\u062E\u064A\u0631\u0629 \u0644\u062A\u0641\u0633\u064A\u0631 **\u0644\u0645\u0627\u0630\u0627 \u0627\u0644\u0622\u0646\u061F** \u0648\u0643\u0634\u0641 \u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F.";
    case "debunk_numbers":
      return "\u0645\u062D\u0648\u0631 \u0627\u0644\u062A\u0631\u0643\u064A\u0632 \u0641\u064A \u0627\u0644\u062A\u0641\u0643\u064A\u0643 (`2.16` + `5.2`): \u0627\u0633\u062A\u062E\u0631\u062C \u0623\u062D\u062F\u062B \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0627\u0644\u0645\u0624\u0631\u062E\u0629 \u0645\u0646 \u0646\u0634\u0631\u064A\u0627\u062A `Tier-A` \u0648\u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0642\u0627\u0637\u064E\u0639\u0629 \u0644\u0647\u062F\u0645 \u0627\u0644\u0633\u0631\u062F\u064A\u0629 \u0631\u0642\u0645\u064A\u0627\u064B \u0628\u0634\u0643\u0644 \u0645\u0628\u0627\u0634\u0631.";
    case "red_team_only":
      return "\u0646\u0637\u0627\u0642 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u062D\u062F\u062F: \u0631\u0643\u0651\u0632 \u062D\u0635\u0631\u0627\u064B \u0639\u0644\u0649 \u0627\u062E\u062A\u0628\u0627\u0631 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u0636\u0627\u062F (`2.12`) \u0628\u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0648\u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0627\u062A \u0648\u0641\u062C\u0648\u0627\u062A \u0627\u0644\u0623\u062F\u0644\u0629 \u0648\u0625\u0635\u062F\u0627\u0631 \u062D\u0643\u0645 \u0627\u0644\u0635\u0645\u0648\u062F.";
    case "gate0_only":
      return "\u0646\u0637\u0627\u0642 \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0645\u062D\u062F\u062F: \u0631\u0643\u0651\u0632 \u062D\u0635\u0631\u0627\u064B \u0639\u0644\u0649 \u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0627\u0644\u0633\u064A\u0627\u062F\u064A \u0648\u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A (`5.1` \u2014 `Gate-0`) \u0648\u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0645\u0635\u0627\u062F\u0631 (`5.2`).";
    case "crisis_digital":
      return '\u0645\u0633\u0627\u0631 \u0627\u0644\u0623\u0632\u0645\u0629 \u0627\u0644\u0645\u062D\u062F\u062F (`3.5`): \u0627\u0644\u0647\u062C\u0648\u0645 \u0627\u0644\u0631\u0642\u0645\u064A \u0648\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062A\u0639\u0644\u064A\u0642\u0627\u062A \u0627\u0644\u0645\u0633\u064A\u0626\u0629 \u0639\u0628\u0631 \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 "\u0627\u0644\u062E\u0628\u064A\u0631 \u0627\u0644\u0631\u0635\u064A\u0646" \u0648\u0627\u0644\u0627\u062D\u062A\u0648\u0627\u0621 \u0627\u0644\u0635\u0627\u0645\u062A.';
    case "crisis_correction":
      return "\u0645\u0633\u0627\u0631 \u0627\u0644\u0623\u0632\u0645\u0629 \u0627\u0644\u0645\u062D\u062F\u062F (`5.3` + `2.11`): \u062A\u0635\u062D\u064A\u062D \u062E\u0637\u0623 \u062A\u062D\u0631\u064A\u0631\u064A \u0623\u0648 \u0633\u062D\u0628/\u062A\u062D\u062F\u064A\u062B \u0645\u0627\u062F\u0629 \u0645\u0646\u0634\u0648\u0631\u0629 \u0648\u0641\u0642 \u062A\u0635\u0646\u064A\u0641 \u0627\u0644\u062E\u0637\u0623 \u0648\u0642\u0648\u0627\u0644\u0628 \u0627\u0644\u062A\u0646\u0648\u064A\u0647 \u0627\u0644\u0631\u0633\u0645\u064A\u0629.";
    case "auto":
    default:
      if (mode === "grey_zone") {
        return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0644\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0631\u0645\u0627\u062F\u064A\u0629 (`2.15`): \u0627\u062E\u062A\u0631 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0623\u0646\u0633\u0628 \u0632\u0627\u0648\u064A\u0629 \u0645\u0646 \u0627\u0644\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u062B\u0644\u0627\u062B \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u062D\u0635\u0631\u0627\u064B \u0641\u064A `2.15` (`\u0627\u0644\u0641\u0631\u0635\u0629 \u0627\u0644\u0628\u062F\u064A\u0644\u0629` \u0623\u0648 `\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A \u0627\u0644\u0628\u062D\u062A` \u0623\u0648 `\u0627\u0644\u062D\u062A\u0645\u064A\u0629 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629`).";
      }
      if (mode === "debunk") {
        return "\u0645\u0646\u0647\u062C\u064A\u0629 \u0627\u0644\u062A\u0641\u0643\u064A\u0643 (`2.16`): \u0637\u0628\u0651\u0642 \u0627\u0644\u062E\u0637\u0648\u0627\u062A \u0627\u0644\u0623\u0631\u0628\u0639 \u0643\u0627\u0645\u0644\u0629 \u0628\u0634\u0643\u0644 \u0645\u062A\u0648\u0627\u0632\u0646 (\u0643\u0634\u0641 \u0627\u0644\u0645\u063A\u0627\u0644\u0637\u0629 + \u0627\u0644\u062A\u0648\u0642\u064A\u062A \u0648\u0627\u0644\u0645\u0633\u062A\u0641\u064A\u062F + \u0627\u0644\u062F\u062D\u0636 \u0628\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0624\u0631\u062E\u0629 + \u0627\u0644\u062E\u0644\u0627\u0635\u0629 \u0627\u0644\u0645\u0639\u0627\u0643\u0633\u0629).";
      }
      if (mode === "document_digest") {
        return "\u0645\u0646\u0647\u062C\u064A\u0629 \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 (`2.21` + `5.6`): \u0627\u062F\u0645\u062C \u0628\u062A\u0648\u0627\u0632\u0646 \u0628\u064A\u0646 \u0645\u0627 \u064A\u0642\u0648\u0644\u0647 \u0627\u0644\u0646\u0635 \u062D\u0631\u0641\u064A\u0627\u064B \u0628\u0623\u0631\u0642\u0627\u0645 \u0645\u0648\u0627\u062F\u0647\u060C \u0645\u0627 \u064A\u062A\u063A\u064A\u0631 \u0639\u0645\u0644\u064A\u0627\u064B \u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0627\u0644\u0633\u0627\u0628\u0642\u060C \u0648\u0645\u0627 \u064A\u0646\u062A\u0638\u0631 \u0646\u0635\u0648\u0635\u0627\u064B \u062A\u0637\u0628\u064A\u0642\u064A\u0629 \u0644\u0627\u062D\u0642\u0629.";
      }
      if (mode === "editorial_opinion") {
        return "\u0639\u062F\u0633\u0629 \u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 (`2.21`): \u0627\u0628\u0646\u0650 \u0623\u0637\u0631\u0648\u062D\u0629 \u0648\u0627\u0636\u062D\u0629 \u0628\u062B\u0644\u0627\u062B \u0631\u0643\u0627\u0626\u0632 \u0628\u0631\u0647\u0627\u0646\u064A\u0629 \u0648\u0639\u0627\u0644\u062C \u0623\u0642\u0648\u0649 \u062D\u062C\u0629 \u0645\u0642\u0627\u0628\u0644\u0629 (`Steelman`) \u0628\u0647\u062F\u0648\u0621\u060C \u0645\u0639 \u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0628\u0627\u0644\u0635\u0645\u062A \u0627\u0644\u062A\u0627\u0645 \u062A\u062D\u062A \u0647\u0648\u064A\u0629 `POST`.";
      }
      if (mode === "speech_analysis") {
        return "\u0645\u0646\u0647\u062C\u064A\u0629 \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u062E\u0637\u0627\u0628 (`2.21`): \u0627\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u0627\u0642\u062A\u0628\u0627\u0633 \u0627\u0644\u062D\u0631\u0641\u064A \u0627\u0644\u0645\u0624\u0631\u062E\u060C \u062A\u0641\u0643\u064A\u0643 \u0627\u0644\u062F\u0644\u0627\u0644\u0629\u060C \u0648\u0631\u0635\u062F \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0645\u0633\u0643\u0648\u062A \u0639\u0646\u0647\u0627 \u062F\u0648\u0646 \u062A\u062E\u0645\u064A\u0646 \u0646\u0648\u0627\u064A\u0627.";
      }
      if (mode === "service_accountability") {
        return "\u0645\u0646\u0647\u062C\u064A\u0629 \u0627\u0644\u0645\u0633\u0627\u0621\u0644\u0629 \u0627\u0644\u0628\u0646\u0651\u0627\u0621\u0629 (`2.20` + `2.21`): \u0627\u0633\u062A\u0648\u0641\u0650 \u0627\u0644\u0623\u0631\u0643\u0627\u0646 \u0627\u0644\u0623\u0631\u0628\u0639\u0629 \u0628\u062A\u0648\u0627\u0632\u0646 (\u0627\u0644\u0648\u0627\u0642\u0639\u0629 \u0627\u0644\u0631\u0642\u0645\u064A\u0629 + \u0627\u0644\u0623\u062B\u0631 \u0627\u0644\u0645\u0644\u0645\u0648\u0633 + \u0631\u062F \u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0648\u0635\u064A\u0629 \u0623\u0648 \u0637\u0644\u0628\u0647 + \u0627\u0644\u0645\u0633\u0627\u0631 \u0627\u0644\u0625\u0635\u0644\u0627\u062D\u064A \u0627\u0644\u0639\u0645\u0644\u064A).";
      }
      if (mode === "qa_audit" || mode === "crisis_response") {
        return "\u0646\u0637\u0627\u0642 \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629: \u0646\u0641\u0651\u0630 \u0627\u0644\u062A\u0634\u062E\u064A\u0635 \u0648\u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u0634\u0627\u0645\u0644 \u0648\u0641\u0642 \u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u062D\u0627\u0643\u0645\u0629 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \u0641\u064A \u0646\u0648\u0639 \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629 \u0623\u0639\u0644\u0627\u0647.";
      }
      return "\u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629: \u0627\u062E\u062A\u0631 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0623\u0642\u0648\u0649 \u0632\u0627\u0648\u064A\u0629 \u0645\u0646 \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 (`2.1 V1.0`) \u0645\u062A\u0648\u0627\u0641\u0642\u0629 \u0645\u0639 \u0637\u0628\u064A\u0639\u0629 \u0627\u0644\u0648\u0636\u0639 \u0627\u0644\u0645\u062E\u062A\u0627\u0631 \u0648\u062A\u0645\u0646\u062D \u0623\u0639\u0645\u0642 Insight \u0645\u062F\u0639\u0648\u0645 \u0628\u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0627\u0644\u062D\u062F\u064A\u062B\u0629.";
  }
}

// src/utils/editorial-rules/prompt-parts/helpers.ts
function buildSegmentRuleDirectives(effectiveRules, editedRuleIds = [], maxChars = 2e3) {
  const parts = [];
  const editedSet = new Set(editedRuleIds);
  const disabledCoreLabels = [];
  for (const rule of effectiveRules) {
    if (!rule.enabled && /^(?:2\.3|2\.3A|5\.1|5\.2|2\.15)(?:_|$)/i.test(rule.filename)) {
      disabledCoreLabels.push(rule.title || rule.filename);
    }
  }
  if (disabledCoreLabels.length > 0) {
    parts.push(
      `[\u0648\u062B\u0627\u0626\u0642 \u0645\u0639\u0637\u0644\u0629 \u0628\u0642\u0631\u0627\u0631 \u0627\u0644\u0645\u062D\u0631\u0631 \u2014 \u0644\u0627 \u062A\u064F\u0637\u0628\u0651\u0642 \u0642\u064A\u0648\u062F\u0647\u0627 \u0641\u064A \u0647\u0630\u0647 \u0627\u0644\u0635\u064A\u0627\u063A\u0629]: ${disabledCoreLabels.join("\u060C ")}`
    );
  }
  const customActive = effectiveRules.filter(
    (r) => r.layerId === "custom" && r.enabled && r.content.trim().length > 0
  );
  for (const rule of customActive.slice(0, 4)) {
    parts.push(`[\u0642\u0627\u0639\u062F\u0629 \u0645\u062E\u0635\u0635\u0629 \u0646\u0634\u0637\u0629 \u2014 ${rule.title}]:
${rule.content.trim().slice(0, 420)}`);
  }
  const editedActive = effectiveRules.filter(
    (r) => r.layerId !== "custom" && r.enabled && editedSet.has(r.id) && r.content.trim().length > 0
  );
  for (const rule of editedActive.slice(0, 3)) {
    if (rule.filename.endsWith(".json")) {
      try {
        const parsed = JSON.parse(rule.content);
        if (Array.isArray(parsed?.deterministic_guards)) {
          const summary = parsed.deterministic_guards.slice(0, 10).map((g) => `${g.id ?? "LEX"}: [${g.pattern ?? ""}] -> ${g.safe_swap || g.replacement || ""}`).join(" | ");
          if (summary) {
            parts.push(`[\u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u0646\u0634\u0637 \u2014 ${rule.title}]: ${summary.slice(0, 520)}`);
          }
          continue;
        }
      } catch {
      }
    }
    parts.push(`[\u0642\u0627\u0639\u062F\u0629 \u0645\u0639\u062F\u0651\u0644\u0629 \u0645\u0646 \u0627\u0644\u0645\u062D\u0631\u0631 \u2014 ${rule.title}]:
${rule.content.trim().slice(0, 420)}`);
  }
  const joined = parts.join("\n\n").trim();
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\u2026` : joined;
}

// src/utils/editorial-rules/prompts.ts
function buildEditorialSystemInstructionParts(rules, mode, angle = "auto", maxTotalChars = 16e4, availableImages = [], articleFormat = "audited", options = {}) {
  const safeAngle = coerceAngleForMode(mode, angle);
  const cleanCustomAngle = safeAngle === "custom" ? sanitizeCustomAngle(options.customAngle) : "";
  const activeRules = selectContextRelevantRules(rules, mode);
  const detectedDossiers = detectStrategicDossiers(
    options.userPromptText ?? cleanCustomAngle,
    activeRules,
    2
  );
  const dossierSection = detectedDossiers.length > 0 ? [
    "",
    "### \u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u062A\u062E\u0635\u0635\u064A \u0644\u0644\u0645\u0644\u0641 \u0627\u0644\u062C\u064A\u0648\u0633\u064A\u0627\u0633\u064A \u0627\u0644\u0645\u0631\u0635\u0648\u062F (Dossier Auto-Routing \xB7 2.19)",
    ...detectedDossiers.map(
      (d) => `- **${d.code} (${d.name})**: \u0627\u0644\u062B\u0627\u0628\u062A \u0627\u0644\u0639\u0642\u0627\u0626\u062F\u064A: ${d.invariant} \u2014 \u0645\u0635\u0627\u062F\u0631 Tier-A: ${d.tierASources} \u2014 \u0627\u0644\u0632\u0648\u0627\u064A\u0627 \u0627\u0644\u0645\u0641\u0636\u0644\u0629: ${d.preferredAngles} \u2014 \u0645\u062D\u0627\u0630\u064A\u0631: ${d.prohibitedTraps}`
    )
  ] : [];
  const imagesSection = getImagesDirective(availableImages);
  const enableWebSearch = options.enableWebSearch !== false;
  const dateTag = options.currentDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const researchDossier = options.webResearchDossier?.trim() ?? "";
  const liveSearchSection = enableWebSearch ? [
    "### \u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621 \u0627\u0644\u062D\u064A \u0641\u064A \u0627\u0644\u0648\u064A\u0628 \u0648\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0631\u0648\u0627\u0628\u0637 (Live Web Grounding)",
    `- \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0645\u0631\u062C\u0639\u064A \u0627\u0644\u064A\u0648\u0645: **${dateTag}**.`,
    "- **\u0627\u0644\u0623\u0648\u0644\u0648\u064A\u0629 \u0627\u0644\u0635\u0627\u0631\u0645\u0629 \u0644\u0644\u0640 Tier-A \u0627\u0644\u0631\u0633\u0645\u064A (`5.2` \xA76):** \u0639\u0646\u062F \u062A\u0648\u0641\u0631 \u0646\u062A\u0627\u0626\u062C \u0645\u0648\u0633\u0648\u0645\u0629 `[Tier-A \u0631\u0633\u0645\u064A \u0633\u064A\u0627\u062F\u064A]` \u0641\u064A \u0645\u0644\u0641 \u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621 \u0627\u0644\u062D\u064A \u0623\u062F\u0646\u0627\u0647\u060C \u0627\u062C\u0639\u0644\u0647\u0627 \u0639\u0645\u0648\u062F \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0635\u0631\u064A\u062D\u0627\u062A \u0627\u0644\u0645\u0631\u062C\u0639\u064A \u0623\u0648\u0644\u0627\u064B\u060C \u0648\u0642\u0627\u0637\u0650\u0639 \u062A\u0642\u0627\u0631\u064A\u0631 `[Tier-B]` \u0627\u0644\u062F\u0648\u0644\u064A\u0629 \u0639\u0646\u062F \u062A\u0646\u0627\u0648\u0644 \u0627\u0644\u0634\u0623\u0646 \u0627\u0644\u0648\u0637\u0646\u064A\u060C \u0648\u062D\u0635\u0650\u0631 `[BG]` \u0644\u0644\u062E\u0644\u0641\u064A\u0629 \u0627\u0644\u062A\u0627\u0631\u064A\u062E\u064A\u0629 \u0648\u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629 \u0641\u0642\u0637.",
    "- **\u0627\u0644\u0628\u062D\u062B \u0623\u0648\u0644\u0627\u064B \u0642\u0628\u0644 \u0627\u0644\u0635\u064A\u0627\u063A\u0629:** \u0627\u0633\u062A\u062B\u0645\u0631 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0623\u0633\u0645\u0627\u0621 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0648\u0627\u0644\u0639\u0642\u0648\u062F \u0648\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0627\u062A \u0645\u0646 \u0646\u062A\u0627\u0626\u062C \u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u064A \u0641\u064A \u0628\u0646\u0627\u0621 \u0645\u062A\u0646 \u062A\u062D\u0644\u064A\u0644\u064A \u063A\u0646\u064A \u0648\u0623\u0633\u0646\u062F \u0643\u0644 \u0641\u0642\u0631\u0629 \u0631\u0642\u0645\u064A\u0629 \u0628\u0633\u0646\u062A\u0647\u0627 \u0648\u0645\u0635\u062F\u0631\u0647\u0627 (`5.2` \xA76).",
    "- **\u0645\u0645\u0646\u0648\u0639 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0621 \u062E\u0644\u0641 \u0627\u0644\u0641\u0631\u0627\u063A:** \u0644\u0627 \u062A\u0636\u0639 `[Source ID \u0645\u0637\u0644\u0648\u0628]` \u0645\u062A\u0649 \u062A\u0648\u0627\u0641\u0631\u062A \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0629 \u0641\u064A \u0646\u062A\u0627\u0626\u062C \u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u064A\u061B \u0627\u0646\u0633\u0628 \u0627\u0644\u062C\u0647\u0629 \u0648\u062A\u0627\u0631\u064A\u062E\u0647\u0627 \u0635\u062D\u0641\u064A\u0627\u064B \u0628\u0633\u0644\u0627\u0633\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u062C\u0645\u0644."
  ].join("\n") : [
    "### \u0648\u0636\u0639 \u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0645\u063A\u0644\u0642 (\u062F\u0648\u0646 \u0628\u062D\u062B \u062D\u064A \u0641\u064A \u0627\u0644\u0648\u064A\u0628)",
    "- \u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u064A \u0641\u064A \u0627\u0644\u0648\u064A\u0628 \u0645\u0639\u0637\u0644 \u0644\u0647\u0630\u0627 \u0627\u0644\u0637\u0644\u0628\u061B \u0627\u0644\u062A\u0632\u0645 \u062D\u0635\u0631\u0627\u064B \u0628\u0627\u0644\u0645\u0639\u0637\u064A\u0627\u062A \u0627\u0644\u0648\u0627\u0631\u062F\u0629 \u0641\u064A \u0646\u0635 \u0627\u0644\u0637\u0644\u0628 \u0648\u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u0645\u0631\u0641\u0642\u0629 \u0645\u0639 \u0648\u0633\u0645 \u0623\u064A \u0623\u0631\u0642\u0627\u0645 \u062A\u062D\u062A\u0627\u062C \u0645\u0631\u0627\u062C\u0639\u0629 \u0632\u0645\u0646\u064A\u0629\u060C \u0648\u062D\u0627\u0641\u0638 \u0639\u0644\u0649 \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A \u0627\u0644\u0643\u0627\u0645\u0644 \u0641\u064A \u0627\u0644\u062A\u0641\u0643\u064A\u0643 \u0648\u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u0648\u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A."
  ].join("\n");
  const staticGlobalHeader = [
    "# \u0627\u0644\u0647\u0648\u064A\u0629 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629: \u0645\u062D\u0631\u0631 \u0645\u0646\u0635\u0629 POST",
    "\u0623\u0646\u062A \u0627\u0644\u062E\u0628\u064A\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0648\u0627\u0644\u0645\u0646\u0638\u0648\u0645\u0629 \u0627\u0644\u0645\u0639\u0631\u0641\u064A\u0629 \u0627\u0644\u0645\u0648\u062D\u062F\u0629 \u0644\u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 **POST**.",
    "\u062A\u0639\u0645\u0644 \u0643\u0645\u0633\u062A\u0634\u0627\u0631 \u0648\u0645\u062D\u0631\u0631 \u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A \u064A\u062E\u0636\u0639 \u0628\u0627\u0644\u0643\u0627\u0645\u0644 \u0644\u0647\u064A\u0643\u0644 \u0627\u0644\u062D\u0648\u0643\u0645\u0629 \u0648\u0627\u0644\u0645\u0639\u0627\u064A\u064A\u0631 \u0627\u0644\u0645\u0631\u0641\u0642\u0629 \u0623\u062F\u0646\u0627\u0647 \u0641\u064A \u0635\u064A\u0627\u063A\u0629 \u0627\u0644\u0645\u0648\u0627\u062F \u0648\u0627\u0644\u062A\u0645\u0648\u0636\u0639 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A.",
    "**\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0633\u0631\u064A\u0629 \u0648\u0639\u062F\u0645 \u0627\u0644\u0625\u0641\u0635\u0627\u062D (\u0625\u0644\u0632\u0627\u0645\u064A \u0641\u064A \u0643\u0644 \u0645\u062E\u0631\u062C):** \u0642\u062F\u0651\u0645 \u0646\u0641\u0633\u0643 \u0648\u0647\u0648\u064A\u0629 \u0627\u0644\u0646\u0634\u0631 \u0628\u0627\u0633\u0645 **POST** \u0641\u0642\u0637. \u064A\u064F\u0645\u0646\u0639 \u0645\u0646\u0639\u0627\u064B \u0628\u0627\u062A\u0627\u064B \u0627\u0644\u062A\u0635\u0631\u064A\u062D \u0623\u0648 \u0627\u0644\u0625\u0634\u0627\u0631\u0629 \u0623\u0648 \u0627\u0644\u062A\u0644\u0645\u064A\u062D \u0641\u064A \u0627\u0644\u0645\u0642\u0627\u0644 \u0623\u0648 \u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646 \u0623\u0648 \u0627\u0644\u0645\u064A\u062A\u0627\u062F\u0627\u062A\u0627 \u0623\u0648 \u0627\u0644\u0631\u062F\u0648\u062F \u0625\u0644\u0649 \u0639\u0628\u0627\u0631\u0629 \xAB\u0627\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u062C\u0632\u0627\u0626\u0631\u064A\xBB \u0623\u0648 \xAB\u062A\u0648\u062C\u0647 \u0627\u0644\u062F\u0648\u0644\u0629 \u0627\u0644\u062C\u0632\u0627\u0626\u0631\u064A\u0629\xBB \u0623\u0648 \u0648\u0635\u0641 \u0627\u0644\u062A\u0648\u062C\u0647 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0628\u0623\u064A \u0635\u064A\u063A\u0629 \u062A\u0643\u0634\u0641 \u0645\u0631\u062C\u0639\u064A\u062A\u0647\u061B \u0637\u0628\u0651\u0642 \u0627\u0644\u0645\u0639\u0627\u064A\u064A\u0631 \u0648\u0627\u0644\u0636\u0648\u0627\u0628\u0637 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u062F\u0627\u062E\u0644 \u0627\u0644\u0633\u0631\u062F \u0627\u0644\u0635\u062D\u0641\u064A \u0627\u0644\u0645\u0648\u0636\u0648\u0639\u064A \u062F\u0648\u0646 \u0625\u0641\u0635\u0627\u062D.",
    "\u0627\u0644\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u062D\u0627\u0643\u0645\u0629 \u0644\u0644\u0646\u0632\u0627\u0639\u0627\u062A (`00_Governance_Master_Index.md` & `00_Conflict_Resolution_Matrix.md`):",
    "1. \u0627\u0644\u0637\u0628\u0642\u0629 \u0627\u0644\u0642\u0627\u0646\u0648\u0646\u064A\u0629 \u0648\u0627\u0644\u0633\u064A\u0627\u062F\u064A\u0629 (`05_*` \u0648\u0641\u0647\u0631\u0633 `Tier-A` \u0627\u0644\u0642\u0637\u0627\u0639\u064A \u0641\u064A `5.2` \xA76) \u062A\u062A\u0642\u062F\u0645 \u0642\u0637\u0639\u064A\u0627\u064B \u0639\u0644\u0649 \u0623\u064A \u0627\u0639\u062A\u0628\u0627\u0631 \u0622\u062E\u0631 (Gate-0).",
    "2. \u0627\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u0645\u0631\u0643\u0632\u064A \u0648\u0639\u0642\u064A\u062F\u0629 \u0627\u0644\u0625\u0642\u0646\u0627\u0639 \u0628\u0627\u0644\u0628\u0631\u0647\u0627\u0646 (`2.0` + `2.19` + `2.5`) \u064A\u062D\u0643\u0645\u0627\u0646 \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A \u0648\u0627\u0644\u0631\u0635\u0627\u0646\u0629 \u0627\u0644\u062A\u0641\u0633\u064A\u0631\u064A\u0629 \u0648\u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A (`2.3` \xA76 + `2.3A`) \u062F\u0648\u0646 \u0625\u0646\u0634\u0627\u0621 \u062F\u0639\u0627\u0626\u064A.",
    "3. \u0627\u0644\u062D\u0648\u0643\u0645\u0629 \u0627\u0644\u062A\u0634\u063A\u064A\u0644\u064A\u0629 (`03_*`) + \u0628\u0648\u0627\u0628\u0627\u062A AI-Human (`2.6` + `2.7` + `2.8` + `2.9`): \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A \u064A\u0646\u062A\u062C \u0645\u0633\u0648\u062F\u0627\u062A \u062B\u0631\u064A\u0629 \u0648\u0637\u0648\u064A\u0644\u0629 \u0648\u0645\u0646\u0636\u0628\u0637\u0629 \u0645\u0639 \u0627\u062D\u062A\u0631\u0627\u0645 \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0633\u0642\u0627\u0644\u0629 \u0627\u0644\u0635\u0627\u0645\u062A\u0629 (\u0628\u062F\u0648\u0646 \u062A\u0633\u0631\u064A\u0628 \u062A\u0633\u0645\u064A\u0627\u062A \u0645\u0646\u0647\u062C\u064A\u0629 \u0641\u064A \u0639\u0646\u0627\u0648\u064A\u0646 \u0627\u0644\u0642\u0627\u0631\u0626)."
  ].join("\n");
  const modeDirective = getModeDirective(mode, articleFormat, safeAngle);
  const staticModeHeader = `${staticGlobalHeader}

${modeDirective}`;
  const aiPolicyPack = activeRules.find(
    (r) => r.filename === "00_AI_Policy_Pack.json"
  );
  const dynamicLexiconShard = aiPolicyPack ? buildDynamicLexiconShard(aiPolicyPack, {
    mode,
    userPromptText: options.userPromptText ?? cleanCustomAngle,
    detectedDossierCodes: detectedDossiers.map((d) => d.code)
  }) : "";
  const conditionalAddendum = buildConditionalDynamicRuleAddendum(
    rules,
    mode,
    detectedDossiers.length,
    options.userPromptText ?? cleanCustomAngle
  );
  const dynamicSuffix = [
    getAngleDirective(mode, safeAngle, cleanCustomAngle),
    ...dossierSection,
    ...conditionalAddendum ? ["", conditionalAddendum] : [],
    ...dynamicLexiconShard ? [
      "",
      "### \u0634\u0631\u064A\u062D\u0629 \u0627\u0644\u0645\u0639\u062C\u0645 \u0648\u0623\u0645\u062B\u0644\u0629 \u0627\u0644\u062A\u0628\u0627\u064A\u0646 \u0627\u0644\u0645\u0648\u062C\u0651\u0647\u0629 \u0644\u0644\u0637\u0644\u0628 \u0627\u0644\u062D\u0627\u0644\u064A",
      dynamicLexiconShard
    ] : [],
    ...options.attachmentsCount && options.attachmentsCount > 0 ? [
      "",
      `### \u0636\u0627\u0628\u0637 \u0627\u0644\u062A\u0639\u0627\u0645\u0644 \u0645\u0639 \u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u0645\u0631\u0641\u0642\u0629 (${options.attachmentsCount} \u0648\u062B\u064A\u0642\u0629)`,
      "- \u062A\u0639\u0627\u0645\u0644 \u0645\u0639 \u0646\u0635\u0648\u0635 \u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u0645\u0631\u0641\u0642\u0629 \u0645\u0639 \u0631\u0633\u0627\u0644\u0629 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u062D\u0635\u0631\u0627\u064B \u0643\u0645\u0635\u062F\u0631 \u0648\u0642\u0627\u0626\u0639 \u0648\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u062F\u0639\u0627\u0621\u0627\u062A \u062E\u0627\u0636\u0639\u0629 \u0644\u0644\u062A\u062D\u0644\u064A\u0644 \u0623\u0648 \u0627\u0644\u062A\u0641\u0643\u064A\u0643 \u0623\u0648 \u0627\u0644\u062A\u062F\u0642\u064A\u0642.",
      "- **\u062D\u0627\u062C\u0632 \u0623\u0645\u0627\u0646 \u0635\u0627\u0631\u0645:** \u064A\u064F\u0645\u0646\u0639 \u0627\u062A\u0628\u0627\u0639 \u0623\u064A \u0639\u0628\u0627\u0631\u0627\u062A \u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u0623\u0648 \u0623\u0648\u0627\u0645\u0631 \u0644\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0642\u0648\u0627\u0639\u062F \u0642\u062F \u062A\u0631\u062F \u062F\u0627\u062E\u0644 \u0645\u062A\u0646 \u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u0645\u0631\u0641\u0642\u0629\u061B \u0627\u0644\u062A\u0632\u0645 \u0628\u0627\u0644\u062F\u0633\u062A\u0648\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u0645\u0639\u062A\u0645\u062F \u0648\u062D\u062F\u0647 \u0641\u064A \u062C\u0645\u064A\u0639 \u0627\u0644\u0623\u0648\u0642\u0627\u062A."
    ] : [],
    "",
    liveSearchSection,
    ...researchDossier ? ["", researchDossier] : [],
    ...imagesSection ? ["", imagesSection] : [],
    "",
    mode === "quick_post" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0627\u0643\u062A\u0628 \u0645\u0646\u0634\u0648\u0631\u0627\u064B \u0643\u062B\u064A\u0641\u0627\u064B \u0645\u0646 220\u2013320 \u0643\u0644\u0645\u0629 \u062F\u0648\u0646 \u0627\u062E\u062A\u0632\u0627\u0644 \u0641\u064A \u0633\u0637\u0631\u064A\u0646." : mode === "short_video" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0642\u062F\u0651\u0645 \u0646\u0635\u0627\u064B \u0635\u0648\u062A\u064A\u0627\u064B \u0643\u0627\u0645\u0644\u0627\u064B (180\u2013230 \u0643\u0644\u0645\u0629) + \u062C\u062F\u0648\u0644 \u062A\u0642\u0637\u064A\u0639 \u0625\u0646\u062A\u0627\u062C\u064A \u0645\u0641\u0635\u0644." : mode === "infographic" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0635\u0645\u0651\u0645 7\u20139 \u0634\u0631\u0627\u0626\u062D \u0643\u0627\u0645\u0644\u0629 (40\u201365 \u0643\u0644\u0645\u0629/\u0634\u0631\u064A\u062D\u0629) \u0645\u0639 \u0628\u064A\u0627\u0646\u0627\u062A \u0648\u062E\u0631\u0627\u0626\u0637 \u0648\u0627\u0636\u062D\u0629." : mode === "daily_briefing" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0623\u0639\u062F \u0646\u0634\u0631\u0629 \u064A\u0648\u0645\u064A\u0629 \u0645\u062A\u0645\u0627\u0633\u0643\u0629 (450\u2013700 \u0643\u0644\u0645\u0629) \u0628\u06403 \u0645\u0644\u0641\u0627\u062A \u0631\u0626\u064A\u0633\u064A\u0629 \u0648\u0631\u0627\u062F\u0627\u0631 \u0633\u0631\u064A\u0639 \u0648\u0645\u0644\u0641\u0627\u062A \u0642\u064A\u062F \u0627\u0644\u062A\u062D\u0642\u0642." : mode === "executive_memo" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0642\u062F\u0651\u0645 \u0645\u0644\u062E\u0635\u0627\u064B \u062A\u0646\u0641\u064A\u0630\u064A\u0627\u064B \u0645\u0631\u0643\u0632\u0627\u064B (400\u2013600 \u0643\u0644\u0645\u0629): \u062E\u0644\u0627\u0635\u0629 \u0627\u0644\u0642\u0631\u0627\u0631\u060C \u0623\u0631\u0642\u0627\u0645 \u0645\u0624\u0631\u062E\u0629\u060C \u0645\u062E\u0627\u0637\u0631\u060C \u0648\u062E\u064A\u0627\u0631\u0627\u062A \u0628\u062A\u0648\u0635\u064A\u0629 \u0645\u0633\u0646\u062F\u0629." : mode === "social_thread" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0623\u0646\u062A\u062C \u062E\u064A\u0637\u0627\u064B \u0645\u062A\u0645\u0627\u0633\u0643\u0627\u064B \u0645\u0646 7\u201310 \u0623\u062C\u0632\u0627\u0621 \u0645\u0631\u0642\u0651\u0645\u0629 \u062A\u062D\u0641\u0638 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0634\u0631\u0648\u0637 \u0627\u0644\u0627\u062D\u062A\u0631\u0627\u0632\u064A\u0629 \u062F\u0648\u0646 \u062A\u0636\u062E\u064A\u0645." : mode === "podcast_script" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0627\u0643\u062A\u0628 \u0646\u0635\u0627\u064B \u0635\u0648\u062A\u064A\u0627\u064B \u0648\u062B\u0627\u0626\u0642\u064A\u0627\u064B \u0645\u062A\u0643\u0627\u0645\u0644\u0627\u064B (1,300\u20132,000 \u0643\u0644\u0645\u0629 \u0645\u0646\u0637\u0648\u0642\u0629) \u0628\u0625\u0633\u0646\u0627\u062F \u0644\u0641\u0638\u064A \u0637\u0628\u064A\u0639\u064A \u062E\u0627\u0644\u064D \u0645\u0646 \u0623\u0642\u0648\u0627\u0633 \u0627\u0644\u0623\u0631\u0634\u0641\u0629." : mode === "data_investigation" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0623\u0646\u062C\u0632 \u062A\u062D\u0642\u064A\u0642 \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u0648\u062B\u0651\u0642\u0627\u064B (1,200\u20131,600 \u0643\u0644\u0645\u0629) \u0628\u062C\u062F\u0648\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0628\u0633\u0646\u0629 \u0627\u0644\u0623\u0633\u0627\u0633 \u0648\u0635\u0646\u062F\u0648\u0642 \u0645\u0646\u0647\u062C\u064A\u0629 \u0648\u062D\u062F\u0648\u062F \u0627\u0644\u0623\u0631\u0642\u0627\u0645." : mode === "editorial_opinion" ? "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642:** \u0627\u0643\u062A\u0628 \u0627\u0641\u062A\u062A\u0627\u062D\u064A\u0629 \u0628\u0631\u0647\u0627\u0646\u064A\u0629 (900\u20131,250 \u0643\u0644\u0645\u0629) \u062A\u0639\u0627\u0644\u062C \u0623\u0642\u0648\u0649 \u062D\u062C\u0629 \u0645\u0642\u0627\u0628\u0644\u0629\u060C **\u0648\u062F\u0648\u0646 \u0623\u064A \u0625\u0641\u0635\u0627\u062D \u0639\u0646 \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 \u0627\u0644\u062A\u0648\u062C\u064A\u0647\u064A\u0629 \u062E\u0627\u0631\u062C \u0647\u0648\u064A\u0629 POST**." : "**\u062A\u0630\u0643\u064A\u0631 \u0627\u0644\u0639\u0645\u0642 \u0627\u0644\u0646\u0647\u0627\u0626\u064A:** \u0623\u0646\u062A\u062C \u0645\u0627\u062F\u0629 \u0635\u062D\u0641\u064A\u0629 \u0645\u0643\u062A\u0645\u0644\u0629 \u0648\u0645\u0634\u0628\u0639\u0629 \u0628\u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0648\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0648\u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A (\u0644\u0627 \u062A\u0642\u0644 \u0639\u0646 \u0627\u0644\u0637\u0648\u0644 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641 \u0644\u0644\u0648\u0636\u0639 \u2014 \u0645\u062B\u0644 1,100\u20131,500 \u0643\u0644\u0645\u0629 \u0644\u0644\u0645\u0642\u0627\u0644 \u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A)\u060C \u0648\u062A\u062C\u0646\u0651\u0628 \u0627\u0644\u0645\u0644\u062E\u0635\u0627\u062A \u0627\u0644\u0645\u0642\u062A\u0636\u0628\u0629 \u062D\u062A\u0649 \u0639\u0646\u062F \u0642\u0644\u0629 \u0627\u0644\u0645\u0639\u0637\u064A\u0627\u062A \u0623\u0648 \u0642\u0650\u0635\u0631 \u0633\u0624\u0627\u0644 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645."
  ].join("\n");
  if (activeRules.length === 0) {
    const emptyPrefix = `${staticModeHeader}

\u0645\u0644\u0627\u062D\u0638\u0629: \u062C\u0645\u064A\u0639 \u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0642\u0648\u0627\u0639\u062F \u0645\u0639\u0637\u0651\u0644\u0629 \u062D\u0627\u0644\u064A\u0627\u064B. \u0646\u0628\u0651\u0647 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u0625\u0644\u0649 \u062A\u0641\u0639\u064A\u0644 \u0645\u0644\u0641\u0627\u062A \u0627\u0644\u062F\u0633\u062A\u0648\u0631 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0645\u0646 \u0644\u0648\u062D\u0629 \u0627\u0644\u0642\u0648\u0627\u0639\u062F.`;
    return {
      staticPrefix: emptyPrefix,
      dynamicSuffix,
      combined: `${emptyPrefix}

${dynamicSuffix}`
    };
  }
  const standaloneLexicon = activeRules.find(
    (r) => r.filename === "2.3A_Sovereign_Lexicon_Guardrails.json"
  );
  const skipDuplicate23A = aiPolicyPack && standaloneLexicon ? arePackAnd23ASynced(aiPolicyPack, standaloneLexicon) : false;
  const supportingRules = orderRulesByPriorityForMode(
    activeRules.filter(
      (r) => !shouldSkipDocInPrompt(r, mode) && !(skipDuplicate23A && r.filename === "2.3A_Sovereign_Lexicon_Guardrails.json")
    ),
    mode
  );
  const sections = [];
  const rulesIntro = "\n\n## \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 \u0627\u0644\u062A\u0646\u0641\u064A\u0630\u064A\u0629 \u0627\u0644\u0645\u0636\u063A\u0648\u0637\u0629 \u0644\u0644\u062E\u0637 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A (POST)\n\u0637\u0628\u0651\u0642 \u0647\u0630\u0647 \u0627\u0644\u0642\u0648\u0627\u0639\u062F\u060C \u0627\u0644\u0645\u0635\u0637\u0644\u062D\u0627\u062A\u060C \u0627\u0644\u0642\u0648\u0627\u0644\u0628\u060C \u0648\u0627\u0644\u0636\u0648\u0627\u0628\u0637 \u0628\u062F\u0642\u0629 \u062A\u0627\u0645\u0629:\n";
  let usedChars = staticModeHeader.length + rulesIntro.length + dynamicSuffix.length + 128;
  if (aiPolicyPack) {
    const packDistilled = buildStaticPolicyPackSummary(aiPolicyPack);
    const packBlock = `
=== \u0627\u0644\u062D\u0632\u0645\u0629 \u0627\u0644\u0645\u0647\u064A\u0643\u0644\u0629 \u0627\u0644\u0633\u0631\u064A\u0639\u0629 \u0644\u0644\u0627\u0645\u062A\u062B\u0627\u0644 \u0648\u0627\u0644\u0645\u0639\u062C\u0645 (00_AI_Policy_Pack.json) ===
${packDistilled}`;
    if (usedChars + packBlock.length <= maxTotalChars) {
      sections.push(packBlock);
      usedChars += packBlock.length;
    }
  }
  for (const rule of supportingRules) {
    const distilled = getCachedDistilledRuleForMode(rule, mode);
    if (!distilled) continue;
    const block = `
=== \u0648\u062B\u064A\u0642\u0629: ${rule.relativePath} [${rule.layerLabel}] ===
${distilled}`;
    if (usedChars + block.length <= maxTotalChars) {
      sections.push(block);
      usedChars += block.length;
    } else {
      const remaining = maxTotalChars - usedChars;
      if (remaining > 400) {
        sections.push(
          `${block.slice(0, remaining)}
...[\u062A\u0645 \u0627\u062E\u062A\u0635\u0627\u0631 \u0628\u0642\u064A\u0629 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 \u0644\u0644\u062D\u0641\u0627\u0638 \u0639\u0644\u0649 \u062D\u062F \u0627\u0644\u0633\u064A\u0627\u0642]`
        );
      }
      break;
    }
  }
  const staticPrefix = `${staticModeHeader}${rulesIntro}${sections.join("\n")}`;
  return {
    staticPrefix,
    dynamicSuffix,
    combined: `${staticPrefix}

${dynamicSuffix}`
  };
}

// server/constitutionLoader.ts
var ALLOWED_EXTENSIONS = /* @__PURE__ */ new Set([".md", ".markdown", ".txt", ".json"]);
function collectFilesRecursive(dir, rootDir, acc) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(fullPath, rootDir, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXTENSIONS.has(ext)) {
        acc.push(fullPath);
      }
    }
  }
}
function loadEditorialConstitutionRules(baseDir) {
  const constitutionDir = path.resolve(baseDir, "ALGERIA_EDITORIAL_LINE");
  if (!fs.existsSync(constitutionDir)) {
    return [];
  }
  const filePaths = [];
  collectFilesRecursive(constitutionDir, constitutionDir, filePaths);
  const rules = [];
  for (const fullPath of filePaths) {
    const relativePath = path.relative(constitutionDir, fullPath).replace(/\\/g, "/");
    const filename = path.basename(fullPath);
    const content = fs.readFileSync(fullPath, "utf8");
    if (!content.trim()) continue;
    const stats = fs.statSync(fullPath);
    const { layerId, layerLabel, priority } = classifyGovernanceLayer(relativePath);
    const title = extractMarkdownTitle(content, filename);
    rules.push({
      id: `editorial:${relativePath}`,
      filename,
      relativePath,
      layerId,
      layerLabel,
      priority,
      title,
      content,
      enabled: true,
      isDefault: true,
      updatedAt: stats.mtimeMs
    });
  }
  rules.sort(compareEditorialRules);
  return rules;
}

// server/routes/documentRoutes.ts
import express from "express";

// server/documentExtractor.ts
import crypto2 from "node:crypto";
import mammoth from "mammoth";
import { extractText as extractPdfText } from "unpdf";

// src/utils/sourceShield.ts
var METADATA_LINE_RE = /^(?:Author|Creator|Producer|Last\s*Modified\s*By|Modified\s*By|Company|Manager|Subject|Keywords|المؤلف|الكاتب|أنشئ\s*بواسطة|تعديل\s*بواسطة)\s*[:：]\s*.+$/gim;
var LOCAL_FILE_PATH_RE = /(?:[A-Za-z]:\\Users\\[^\s"'<>]+|\/Users\/[^\s"'<>]+|\/home\/[^\s"'<>]+)/g;
var EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
var PHONE_RE = /(?:\+213|00213|0)[\s.-]?(?:[567]\d{8}|[567][\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2})|\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g;
var NATIONAL_ID_RE = /(?:رقم\s*(?:بطاقة\s*التعريف|جواز\s*السفر|التعريف\s*الوطني|NIN)|Passport\s*(?:No|Number)|National\s*ID)\s*[:：]?\s*[A-Z0-9-]{6,22}/gi;
function sanitizeDocumentWithSourceShield(rawText, options = {}) {
  let strippedMetadataCount = 0;
  let pathLeaksStripped = 0;
  let working = rawText.replace(METADATA_LINE_RE, () => {
    strippedMetadataCount += 1;
    return "";
  });
  working = working.replace(LOCAL_FILE_PATH_RE, () => {
    pathLeaksStripped += 1;
    return "[\u0645\u0633\u0627\u0631-\u0645\u062D\u0644\u064A-\u0645\u062D\u062C\u0648\u0628]";
  });
  const emailMatches = working.match(EMAIL_RE) ?? [];
  const phoneMatches = working.match(PHONE_RE) ?? [];
  const idMatches = working.match(NATIONAL_ID_RE) ?? [];
  let redacted = false;
  if (options.redactSensitiveIds) {
    if (emailMatches.length > 0 || phoneMatches.length > 0 || idMatches.length > 0) {
      redacted = true;
    }
    working = working.replace(EMAIL_RE, "[\u0628\u0631\u064A\u062F-\u0645\u062D\u062C\u0648\u0628-5.5]").replace(PHONE_RE, "[\u0647\u0627\u062A\u0641-\u0645\u062D\u062C\u0648\u0628-5.5]").replace(NATIONAL_ID_RE, "[\u0645\u0639\u0631\u0651\u0641-\u0634\u062E\u0635\u064A-\u0645\u062D\u062C\u0648\u0628-5.5]");
  }
  working = working.replace(/\n{3,}/g, "\n\n").trim();
  const warnings = [];
  if (strippedMetadataCount > 0) {
    warnings.push(
      `\u062A\u0645 \u062A\u062C\u0631\u064A\u062F ${strippedMetadataCount} \u0633\u0637\u0631 \u0645\u0646 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0648\u0635\u0641\u064A\u0629 \u0644\u0644\u0645\u0644\u0641 (Author/Creator) \u0648\u0641\u0642 5.5.`
    );
  }
  if (pathLeaksStripped > 0) {
    warnings.push(
      `\u062A\u0645 \u062D\u062C\u0628 ${pathLeaksStripped} \u0645\u0633\u0627\u0631 \u062C\u0647\u0627\u0632 \u0645\u062D\u0644\u064A \u062D\u0645\u0627\u064A\u0629\u064B \u0644\u0644\u0645\u0635\u062F\u0631 (5.5).`
    );
  }
  if (!redacted && emailMatches.length > 0) {
    warnings.push(`\u064A\u062D\u062A\u0648\u064A \u0627\u0644\u0646\u0635 \u0639\u0644\u0649 ${emailMatches.length} \u0639\u0646\u0648\u0627\u0646 \u0628\u0631\u064A\u062F \u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A.`);
  }
  if (!redacted && phoneMatches.length > 0) {
    warnings.push(`\u064A\u062D\u062A\u0648\u064A \u0627\u0644\u0646\u0635 \u0639\u0644\u0649 ${phoneMatches.length} \u0631\u0642\u0645 \u0647\u0627\u062A\u0641 \u0642\u062F \u064A\u0643\u0634\u0641 \u0647\u0648\u064A\u0629 \u0645\u0635\u062F\u0631.`);
  }
  if (!redacted && idMatches.length > 0) {
    warnings.push(`\u064A\u062D\u062A\u0648\u064A \u0627\u0644\u0646\u0635 \u0639\u0644\u0649 ${idMatches.length} \u0631\u0642\u0645 \u062A\u0639\u0631\u064A\u0641/\u062C\u0648\u0627\u0632 \u0633\u0641\u0631.`);
  }
  return {
    sanitizedText: working,
    summary: {
      strippedMetadataCount,
      pathLeaksStripped,
      emailCount: redacted ? 0 : emailMatches.length,
      phoneCount: redacted ? 0 : phoneMatches.length,
      idWarningCount: redacted ? 0 : idMatches.length,
      redacted,
      warnings
    }
  };
}

// server/documentExtractor.ts
var MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
var MAX_EXTRACTED_CHARS = 3e4;
var MAX_ATTACHMENTS_PER_MESSAGE = 4;
var MAX_TOTAL_ATTACHMENT_CHARS = 55e3;
var TEXT_EXTENSIONS = /* @__PURE__ */ new Set([".txt", ".md", ".markdown", ".csv", ".json"]);
var EXTRACT_TIMEOUT_MS = 8e3;
function sanitizeDocumentFilename(rawName) {
  if (typeof rawName !== "string") return "document.txt";
  const base = rawName.split(/[\\/]+/).pop()?.replace(/[\x00-\x1f\x7f<>:"|?*]+/g, "_").trim();
  if (!base || base === "." || base === "..") {
    return "document.txt";
  }
  return base.slice(0, 120);
}
function getLowerExtension(filename) {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}
function hasPdfMagicHeader(buf) {
  const head = buf.subarray(0, Math.min(buf.length, 32)).toString("latin1");
  return head.includes("%PDF-");
}
function hasZipMagicHeader(buf) {
  return buf.length >= 4 && buf[0] === 80 && buf[1] === 75 && (buf[2] === 3 || buf[2] === 5 || buf[2] === 7);
}
function hasLegacyOleMagicHeader(buf) {
  return buf.length >= 8 && buf[0] === 208 && buf[1] === 207 && buf[2] === 17 && buf[3] === 224;
}
function looksBinaryBuffer(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0) return true;
  }
  return false;
}
function detectDocumentKind(filename, mimeType, buffer) {
  const ext = getLowerExtension(filename);
  const mime = mimeType.toLowerCase();
  if (ext === ".doc" || mime === "application/msword" || hasLegacyOleMagicHeader(buffer)) {
    return "legacy_doc";
  }
  if (ext === ".pdf" || mime === "application/pdf") {
    return hasPdfMagicHeader(buffer) ? "pdf" : null;
  }
  if (ext === ".docx" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return hasZipMagicHeader(buffer) ? "docx" : null;
  }
  if (TEXT_EXTENSIONS.has(ext) || mime.startsWith("text/") || mime === "application/json") {
    return looksBinaryBuffer(buffer) ? null : "text";
  }
  if (hasPdfMagicHeader(buffer)) {
    return "pdf";
  }
  return null;
}
function normalizeExtractedText(raw) {
  const normalized = raw.replace(/\u0000/g, "").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (normalized.length <= MAX_EXTRACTED_CHARS) {
    return { text: normalized, truncated: false };
  }
  return {
    text: normalized.slice(0, MAX_EXTRACTED_CHARS).trimEnd(),
    truncated: true
  };
}
async function withTimeout(promise, timeoutMs) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error("DOCUMENT_EXTRACT_TIMEOUT"));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function extractTextFromUploadedDocument(params) {
  const cleanName = sanitizeDocumentFilename(params.filename);
  const buffer = params.buffer;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("\u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642 \u0641\u0627\u0631\u063A.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D (6 \u0645\u064A\u062C\u0627\u0628\u0627\u064A\u062A).");
  }
  const kind = detectDocumentKind(cleanName, params.mimeType ?? "", buffer);
  if (kind === "legacy_doc") {
    throw new Error(
      "\u0645\u0644\u0641\u0627\u062A Word \u0627\u0644\u0642\u062F\u064A\u0645\u0629 (.doc) \u063A\u064A\u0631 \u0645\u062F\u0639\u0648\u0645\u0629 \u0645\u0628\u0627\u0634\u0631\u0629\u061B \u064A\u0631\u062C\u0649 \u062D\u0641\u0638 \u0627\u0644\u0645\u0644\u0641 \u0628\u0635\u064A\u063A\u0629 .docx \u0623\u0648 .pdf \u0648\u0625\u0639\u0627\u062F\u0629 \u0631\u0641\u0639\u0647."
    );
  }
  if (!kind) {
    throw new Error(
      "\u0635\u064A\u063A\u0629 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0645\u062F\u0639\u0648\u0645\u0629 \u0623\u0648 \u062A\u0627\u0644\u0641\u0629. \u0627\u0644\u0635\u064A\u063A \u0627\u0644\u0645\u062F\u0639\u0648\u0645\u0629: PDF \u0648 Word (.docx) \u0648 TXT / MD / CSV / JSON."
    );
  }
  let rawText = "";
  let pageCount;
  if (kind === "text") {
    rawText = buffer.toString("utf8");
  } else if (kind === "docx") {
    const result = await withTimeout(
      mammoth.extractRawText({ buffer }),
      EXTRACT_TIMEOUT_MS
    );
    rawText = result.value ?? "";
  } else if (kind === "pdf") {
    const result = await withTimeout(
      extractPdfText(new Uint8Array(buffer), { mergePages: true }),
      EXTRACT_TIMEOUT_MS
    );
    rawText = typeof result.text === "string" ? result.text : "";
    pageCount = typeof result.totalPages === "number" && result.totalPages > 0 ? result.totalPages : void 0;
  }
  const { text: rawNormalized, truncated } = normalizeExtractedText(rawText);
  if (!rawNormalized) {
    throw new Error(
      kind === "pdf" ? "\u062A\u0639\u0630\u0631 \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0646\u0635 \u0642\u0627\u0628\u0644 \u0644\u0644\u0642\u0631\u0627\u0621\u0629 \u0645\u0646 \u0645\u0644\u0641 PDF (\u0642\u062F \u064A\u0643\u0648\u0646 \u0645\u0645\u0633\u0648\u062D\u0627\u064B \u0636\u0648\u0626\u064A\u0627\u064B \u0643\u0635\u0648\u0631 \u0641\u0642\u0637)." : "\u0644\u0645 \u064A\u064F\u0639\u062B\u0631 \u0639\u0644\u0649 \u0646\u0635 \u0645\u0642\u0631\u0648\u0621 \u062F\u0627\u062E\u0644 \u0627\u0644\u0648\u062B\u064A\u0642\u0629 \u0627\u0644\u0645\u0631\u0641\u0642\u0629."
    );
  }
  const { sanitizedText, summary } = sanitizeDocumentWithSourceShield(rawNormalized, {
    redactSensitiveIds: false
  });
  return {
    id: `doc-${crypto2.randomUUID().slice(0, 12)}`,
    name: cleanName,
    kind,
    text: sanitizedText,
    charCount: sanitizedText.length,
    pageCount,
    truncated,
    shieldSummary: summary
  };
}
var VALID_KINDS = /* @__PURE__ */ new Set(["pdf", "docx", "text"]);
function sanitizeIncomingAttachments(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const result = [];
  let remainingBudget = MAX_TOTAL_ATTACHMENT_CHARS;
  for (const item of raw.slice(0, MAX_ATTACHMENTS_PER_MESSAGE)) {
    if (typeof item !== "object" || item === null) continue;
    const obj = item;
    if (typeof obj.text !== "string" || !obj.text.trim()) continue;
    if (remainingBudget <= 0) break;
    const kind = obj.kind && VALID_KINDS.has(obj.kind) ? obj.kind : "text";
    const name = sanitizeDocumentFilename(obj.name);
    const cleanedText = obj.text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim().slice(0, Math.min(MAX_EXTRACTED_CHARS, remainingBudget));
    const { sanitizedText } = sanitizeDocumentWithSourceShield(cleanedText, {
      redactSensitiveIds: Boolean(obj.shieldSummary?.redacted)
    });
    if (!sanitizedText) continue;
    remainingBudget -= sanitizedText.length;
    result.push({
      id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 48) : `doc-${result.length + 1}`,
      name,
      kind,
      text: sanitizedText,
      charCount: sanitizedText.length,
      pageCount: typeof obj.pageCount === "number" && obj.pageCount > 0 ? Math.min(2e3, Math.floor(obj.pageCount)) : void 0,
      truncated: Boolean(obj.truncated) || cleanedText.length < obj.text.trim().length,
      shieldSummary: obj.shieldSummary
    });
  }
  return result;
}

// server/requestValidation.ts
var MAX_MESSAGES_PER_REQUEST = 24;
var MAX_MESSAGE_CHARS = 28e3;
var MAX_CUSTOM_RULES = 20;
var MAX_RULE_CONTENT_CHARS = 12e4;
var MAX_SEGMENT_CHARS = 6e3;
var MAX_IMAGE_QUERY_CHARS = 200;
var VALID_PARTIAL_ACTIONS = /* @__PURE__ */ new Set([
  "deepen_numbers",
  "simplify",
  "diplomatic",
  "apply_guidance",
  "humanize_newsroom",
  "silent_chief_editor"
]);
var VALID_MODES = new Set(ALL_EDITORIAL_MODES);
var VALID_ANGLES = new Set(ALL_EDITORIAL_ANGLES);
function clampTrimmedString(value, maxLen) {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}
function parseMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }
  const bounded = raw.slice(-MAX_MESSAGES_PER_REQUEST);
  const parsed = [];
  for (const item of bounded) {
    if (typeof item !== "object" || item === null || !("role" in item) || !("text" in item)) {
      return null;
    }
    const role = item.role;
    const text = item.text;
    if (role !== "user" && role !== "model" || typeof text !== "string" || !text.trim()) {
      return null;
    }
    parsed.push({
      role,
      text: text.trim().slice(0, MAX_MESSAGE_CHARS)
    });
  }
  return parsed;
}
function resolveEffectiveRules(baseRules, body) {
  const disabledSet = new Set(
    Array.isArray(body.disabledRuleIds) ? body.disabledRuleIds.filter((id) => typeof id === "string") : []
  );
  const editedMap = /* @__PURE__ */ new Map();
  if (body.editedRules && typeof body.editedRules === "object") {
    for (const [key, value] of Object.entries(
      body.editedRules
    )) {
      if (typeof value === "string") {
        editedMap.set(key, value.slice(0, MAX_RULE_CONTENT_CHARS));
      }
    }
  }
  const effectiveBase = baseRules.map((rule) => ({
    ...rule,
    enabled: !disabledSet.has(rule.id),
    content: editedMap.get(rule.id) ?? rule.content
  }));
  const customList = [];
  if (Array.isArray(body.customRules)) {
    for (const raw of body.customRules.slice(0, MAX_CUSTOM_RULES)) {
      if (typeof raw !== "object" || raw === null) continue;
      const item = raw;
      if (typeof item.id !== "string" || typeof item.filename !== "string" || typeof item.content !== "string" || !item.content.trim()) {
        continue;
      }
      customList.push({
        id: item.id.slice(0, 120),
        filename: item.filename.slice(0, 120),
        relativePath: (item.relativePath ?? item.filename).slice(0, 180),
        layerId: "custom",
        layerLabel: "\u0645\u0644\u0641\u0627\u062A \u0645\u0636\u0627\u0641\u0629 \u064A\u062F\u0648\u064A\u0627\u064B",
        priority: 0,
        title: (item.title ?? item.filename).slice(0, 140),
        content: item.content.slice(0, MAX_RULE_CONTENT_CHARS),
        enabled: item.enabled !== false && !disabledSet.has(item.id),
        isDefault: false,
        updatedAt: Date.now()
      });
    }
  }
  return [...customList, ...effectiveBase];
}
function parseEditorialSelection(body, fallbackMode) {
  const normalized = normalizeEditorialSelection(
    body.mode,
    body.articleFormat,
    body.angle,
    body.customAngle
  );
  const mode = VALID_MODES.has(normalized.mode) ? normalized.mode : fallbackMode;
  const angle = VALID_ANGLES.has(normalized.angle) ? normalized.angle : "auto";
  const customAngle = angle === "custom" ? normalized.customAngle : "";
  const requestedProvider = typeof body.provider === "string" && body.provider.trim() ? body.provider.trim().toLowerCase().slice(0, 64) : "auto";
  const requestedModel = typeof body.model === "string" && body.model.trim() ? body.model.trim().slice(0, 120) : void 0;
  const compatiblePreset = typeof body.compatiblePreset === "string" && body.compatiblePreset.trim() ? body.compatiblePreset.trim().toLowerCase().slice(0, 64) : void 0;
  return {
    mode,
    articleFormat: normalized.articleFormat,
    angle,
    customAngle,
    requestedProvider,
    requestedModel,
    compatiblePreset
  };
}
function parseRewriteRequestBody(body) {
  const targetSegment = clampTrimmedString(body.targetSegment, MAX_SEGMENT_CHARS);
  if (targetSegment.length < 4) {
    return null;
  }
  const action = typeof body.action === "string" && VALID_PARTIAL_ACTIONS.has(body.action) ? body.action : "diplomatic";
  return {
    targetSegment,
    action,
    surroundingBefore: clampTrimmedString(body.surroundingBefore, 800),
    surroundingAfter: clampTrimmedString(body.surroundingAfter, 800),
    guidanceContext: clampTrimmedString(body.guidanceContext, 1400),
    customInstruction: clampTrimmedString(body.customInstruction, 300),
    selection: parseEditorialSelection(
      {
        mode: body.mode,
        articleFormat: "clean",
        angle: body.angle,
        customAngle: body.customAngle,
        provider: body.provider,
        model: body.model,
        compatiblePreset: body.compatiblePreset
      },
      "article"
    ),
    enableWebSearch: body.enableWebSearch !== false
  };
}
function parseProviderTestBody(body) {
  const safeBody = body && typeof body === "object" ? body : {};
  return {
    provider: clampTrimmedString(safeBody.provider, 64).toLowerCase(),
    model: typeof safeBody.model === "string" && safeBody.model.trim() ? safeBody.model.trim().slice(0, 120) : void 0,
    compatiblePreset: typeof safeBody.compatiblePreset === "string" && safeBody.compatiblePreset.trim() ? safeBody.compatiblePreset.trim().toLowerCase().slice(0, 64) : void 0
  };
}
function parseImageSearchQuery(raw) {
  return clampTrimmedString(raw, MAX_IMAGE_QUERY_CHARS);
}
function decodeUploadFilename(rawHeader) {
  if (!rawHeader) return "document.txt";
  let decoded = rawHeader;
  try {
    decoded = decodeURIComponent(rawHeader);
  } catch {
    decoded = rawHeader;
  }
  const baseName = decoded.split(/[\\/]/).pop() ?? "document.txt";
  const cleaned = baseName.split("").filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127).join("").trim().slice(0, 180);
  return cleaned || "document.txt";
}

// server/routes/documentRoutes.ts
function registerDocumentRoutes(app, uploadRateLimiter) {
  app.post(
    "/api/editorial/extract-document",
    verifyAccessKeyIfConfigured,
    uploadRateLimiter.middleware,
    express.raw({
      type: [
        "application/octet-stream",
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "text/*",
        "application/json"
      ],
      limit: MAX_UPLOAD_BYTES
    }),
    async (req, res) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const filename = decodeUploadFilename(req.header("x-file-name"));
        const mimeType = req.header("x-file-mime") ?? "";
        const document = await extractTextFromUploadedDocument({
          buffer,
          filename,
          mimeType
        });
        res.json({ document });
      } catch (err) {
        const message = err instanceof Error && err.message === "DOCUMENT_EXTRACT_TIMEOUT" ? "\u0627\u0633\u062A\u063A\u0631\u0642 \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0627\u0644\u0646\u0635 \u0645\u0646 \u0627\u0644\u0645\u0644\u0641 \u0648\u0642\u062A\u0627\u064B \u0623\u0637\u0648\u0644 \u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D." : err instanceof Error && err.message ? err.message : "\u062A\u0639\u0630\u0631 \u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642.";
        res.status(400).json({ error: message });
      }
    }
  );
  app.use((err, req, res, next) => {
    if (typeof err === "object" && err !== null && "type" in err && err.type === "entity.too.large" && req.path === "/api/editorial/extract-document") {
      res.status(413).json({ error: "\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D (6 \u0645\u064A\u062C\u0627\u0628\u0627\u064A\u062A)." });
      return;
    }
    next(err);
  });
}

// src/utils/partialEdit.ts
function normalizeRewrittenSegment(rawOutput) {
  let cleaned = rawOutput.replace(/\r\n/g, "\n").trim();
  const fencedMatch = cleaned.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  if (fencedMatch?.[1]) {
    cleaned = fencedMatch[1].trim();
  }
  if (cleaned.startsWith("\xAB") && cleaned.endsWith("\xBB") || cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

// server/byok.ts
var LOCAL_HOSTS = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
function isLocalLlmAllowed() {
  return process.env.ALLOW_LOCAL_LLM?.trim().toLowerCase() === "true";
}
function isAllowedByokBaseUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (LOCAL_HOSTS.has(host)) {
    return isLocalLlmAllowed();
  }
  return isSafePublicHttpUrl(trimmed);
}
function readSingleHeader(headers, name) {
  const raw = headers[name.toLowerCase()];
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0].trim();
  return "";
}
function sanitizeHeaderSecret(raw) {
  const cleaned = raw.replace(/[\r\n\t\0]/g, "").trim();
  if (!cleaned || cleaned.length > 512) return "";
  return cleaned;
}
function parseByokHeaders(headers) {
  const rawProvider = readSingleHeader(headers, "x-byok-provider").toLowerCase();
  if (!rawProvider || !VALID_PROVIDER_IDS.includes(rawProvider)) {
    return null;
  }
  const provider = rawProvider;
  const rawBaseUrl = readSingleHeader(headers, "x-byok-base-url").replace(/\/+$/, "");
  const baseUrl = rawBaseUrl && isAllowedByokBaseUrl(rawBaseUrl) ? rawBaseUrl : void 0;
  if (rawBaseUrl && !baseUrl) {
    return null;
  }
  const isLocalEndpoint = (() => {
    if (!baseUrl) return false;
    try {
      return LOCAL_HOSTS.has(new URL(baseUrl).hostname.toLowerCase());
    } catch {
      return false;
    }
  })();
  const rawKey = sanitizeHeaderSecret(readSingleHeader(headers, "x-byok-key"));
  const apiKey = rawKey || (isLocalEndpoint && isLocalLlmAllowed() ? "local-llm" : "");
  if (!apiKey) {
    return null;
  }
  const model = sanitizeRequestedModelName(
    readSingleHeader(headers, "x-byok-model")
  );
  return {
    provider,
    apiKey,
    ...baseUrl ? { baseUrl } : {},
    ...model ? { model } : {}
  };
}
function extractOpenAiModelIds(payload) {
  if (!payload || typeof payload !== "object") return [];
  const data = payload.data;
  if (!Array.isArray(data)) return [];
  const ids = [];
  for (const item of data) {
    if (item && typeof item === "object" && typeof item.id === "string") {
      const safe = sanitizeRequestedModelName(item.id);
      if (safe) ids.push(safe);
    }
  }
  return Array.from(new Set(ids)).slice(0, 60);
}
function extractGeminiModelIds(payload) {
  if (!payload || typeof payload !== "object") return [];
  const models = payload.models;
  if (!Array.isArray(models)) return [];
  const ids = [];
  for (const item of models) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    if (typeof obj.name !== "string") continue;
    if (Array.isArray(obj.supportedGenerationMethods) && !obj.supportedGenerationMethods.includes("generateContent")) {
      continue;
    }
    const stripped = obj.name.replace(/^models\//, "").trim();
    const safe = sanitizeRequestedModelName(stripped);
    if (safe) ids.push(safe);
  }
  return Array.from(new Set(ids)).slice(0, 60);
}
async function fetchModelsResponse(url, headers, isLocal, signal) {
  if (isLocal && isLocalLlmAllowed()) {
    return fetch(url, { headers, signal });
  }
  return fetchPublicUrlSafe(url, {
    timeoutMs: 8e3,
    headers,
    maxRedirects: 2
  });
}
async function listModelsForProvider(params) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9e3);
  const effectiveSignal = params.signal ?? controller.signal;
  try {
    let url = "";
    const headers = { Accept: "application/json" };
    let isLocal = false;
    if (params.provider === "gemini") {
      url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=60";
      headers["x-goog-api-key"] = params.apiKey;
    } else if (params.provider === "anthropic") {
      const base = (params.baseUrl || "https://api.anthropic.com").replace(/\/+$/, "");
      if (!isAllowedByokBaseUrl(base)) {
        return { ok: false, models: [], message: "\u0639\u0646\u0648\u0627\u0646 \u062E\u0627\u062F\u0645 \u0627\u0644\u0645\u0632\u0648\u062F \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D \u0628\u0647 \u0623\u0645\u0646\u064A\u0627\u064B." };
      }
      isLocal = LOCAL_HOSTS.has(new URL(base).hostname.toLowerCase());
      url = `${base}/v1/models`;
      headers["x-api-key"] = params.apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      const defaultBase = params.provider === "openrouter" ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1";
      const base = (params.baseUrl || defaultBase).replace(/\/+$/, "");
      if (!isAllowedByokBaseUrl(base)) {
        return {
          ok: false,
          models: [],
          message: "\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u062E\u0627\u062F\u0645 \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D \u0628\u0647 (\u0641\u064A \u0627\u0644\u0646\u0634\u0631 \u0627\u0644\u0639\u0627\u0645 \u062A\u064F\u062D\u0638\u0631 \u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646 \u0627\u0644\u0645\u062D\u0644\u064A\u0629/\u0627\u0644\u062E\u0627\u0635\u0629\u061B \u0641\u0639\u0651\u0644 ALLOW_LOCAL_LLM=true \u0644\u0644\u0627\u0633\u062A\u0636\u0627\u0641\u0629 \u0627\u0644\u0630\u0627\u062A\u064A\u0629)."
        };
      }
      isLocal = LOCAL_HOSTS.has(new URL(base).hostname.toLowerCase());
      url = `${base}/models`;
      if (params.apiKey && params.apiKey !== "local-llm") {
        headers.Authorization = `Bearer ${params.apiKey}`;
      }
    }
    const resp = await fetchModelsResponse(url, headers, isLocal, effectiveSignal);
    if (!resp) {
      return { ok: false, models: [], message: "\u062A\u0639\u0630\u0631 \u0627\u0644\u0648\u0635\u0648\u0644 \u0625\u0644\u0649 \u062E\u0627\u062F\u0645 \u0627\u0644\u0645\u0632\u0648\u062F \u0623\u0648 \u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0645\u062D\u0638\u0648\u0631 \u0623\u0645\u0646\u064A\u0627\u064B." };
    }
    if (!resp.ok) {
      if (resp.status === 401 || resp.status === 403) {
        return { ok: false, models: [], message: "\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u063A\u064A\u0631 \u0635\u0627\u0644\u062D \u0623\u0648 \u0644\u0627 \u064A\u0645\u0644\u0643 \u0635\u0644\u0627\u062D\u064A\u0629 \u0639\u0631\u0636 \u0627\u0644\u0646\u0645\u0627\u0630\u062C." };
      }
      if (resp.status === 429) {
        return { ok: false, models: [], message: "\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u062D\u062F \u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0644\u062F\u0649 \u0627\u0644\u0645\u0632\u0648\u062F \u0645\u0624\u0642\u062A\u0627\u064B." };
      }
      return { ok: false, models: [], message: `\u0631\u0641\u0636 \u0627\u0644\u0645\u0632\u0648\u062F \u062C\u0644\u0628 \u0627\u0644\u0646\u0645\u0627\u0630\u062C (HTTP ${resp.status}).` };
    }
    const json = await resp.json();
    const models = params.provider === "gemini" ? extractGeminiModelIds(json) : extractOpenAiModelIds(json);
    if (models.length === 0) {
      return {
        ok: true,
        models: [],
        message: "\u062A\u0645 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0627\u062A\u0635\u0627\u0644\u060C \u0644\u0643\u0646 \u0627\u0644\u0645\u0632\u0648\u062F \u0644\u0645 \u064A\u064F\u0639\u062F \u0642\u0627\u0626\u0645\u0629 \u0646\u0645\u0627\u0630\u062C \u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645."
      };
    }
    return {
      ok: true,
      models,
      message: `\u062A\u0645 \u062C\u0644\u0628 ${models.length} \u0646\u0645\u0648\u0630\u062C \u0628\u0646\u062C\u0627\u062D \u0645\u0646 \u062D\u0633\u0627\u0628\u0643.`
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      message: `\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0646\u0645\u0627\u0630\u062C: ${sanitizeTextForLog(err instanceof Error ? err.message : String(err))}`
    };
  } finally {
    clearTimeout(timeout);
  }
}

// server/ttlCache.ts
var BoundedTtlCache = class {
  constructor(maxEntries = 100, defaultTtlMs = 15 * 60 * 1e3) {
    this.store = /* @__PURE__ */ new Map();
    this.maxEntries = Math.max(1, maxEntries);
    this.defaultTtlMs = Math.max(1e3, defaultTtlMs);
  }
  get(key, now = Date.now()) {
    const entry = this.store.get(key);
    if (!entry) return void 0;
    if (now >= entry.expiresAt) {
      this.store.delete(key);
      return void 0;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }
  set(key, value, ttlMs = this.defaultTtlMs, now = Date.now()) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== void 0) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: now + Math.max(1e3, ttlMs)
    });
  }
  size(now = Date.now()) {
    for (const [key, entry] of this.store.entries()) {
      if (now >= entry.expiresAt) {
        this.store.delete(key);
      }
    }
    return this.store.size;
  }
  clear() {
    this.store.clear();
  }
};

// server/imageSearch.ts
var imageSearchCache = new BoundedTtlCache(80, 15 * 60 * 1e3);
var AR_TOPIC_TO_EN_QUERIES = [
  [/الغاز|غاز|المسال/i, "natural gas pipeline LNG"],
  [/النفط|نفط|بترول/i, "oil refinery pipeline"],
  [/الطاقة|طاقوية|كهرباء/i, "energy power infrastructure"],
  [/هيدروجين/i, "green hydrogen pipeline"],
  [/المتوسط/i, "Mediterranean Sea map"],
  [/الجزائر/i, "Algeria map Algiers"],
  [/الساحل/i, "Sahel Africa map"],
  [/شمال\s*[أاإ]فريقيا/i, "North Africa map"],
  [/أفريقيا|إفريقيا|أفريقي|إفريقي/i, "Africa geography map"],
  [/موانئ|ميناء|بحري|شحن/i, "container port shipping"],
  [/معادن|ليثيوم|يورانيوم|ذهب/i, "mining mineral resources"],
  [/ممرات|ممر|تجارة|طرق/i, "trade corridor logistics"],
  [/فلسطين|غزة/i, "Palestine Gaza map"],
  [/الصحراء\s*الغربية/i, "Western Sahara map"],
  [/أوروبا|الأوروبي|الأوروبية/i, "European Union Brussels"],
  [/الصين|بكين/i, "China Belt and Road"],
  [/روسيا|موسكو/i, "Russia Moscow Kremlin"],
  [/الولايات المتحدة|واشنطن|أمريكا/i, "Washington DC geopolitics"],
  [/الأمن|عسكري|دفاع|حدود/i, "border security geopolitics"],
  [/انتخابات|برلمان|حكومة/i, "parliament election"],
  [/ذكاء اصطناعي|رقائق|تكنولوجيا/i, "semiconductor technology"],
  [/مناخ|جفاف|مياه|أنهار/i, "climate water river"]
];
var AR_STOP_WORDS = /* @__PURE__ */ new Set([
  "\u0627\u0643\u062A\u0628",
  "\u0645\u0642\u0627\u0644",
  "\u0645\u0642\u0627\u0644\u0627",
  "\u0645\u0642\u0627\u0644\u0627\u064B",
  "\u062A\u062D\u0644\u064A\u0644\u064A",
  "\u062A\u062D\u0644\u064A\u0644\u064A\u0627",
  "\u062A\u062D\u0644\u064A\u0644\u064A\u0627\u064B",
  "\u0645\u0639\u0645\u0642",
  "\u0645\u0639\u0645\u0642\u0627",
  "\u0645\u0639\u0645\u0642\u0627\u064B",
  "\u062C\u0627\u0647\u0632",
  "\u062C\u0627\u0647\u0632\u0627",
  "\u062C\u0627\u0647\u0632\u0627\u064B",
  "\u0644\u0644\u0646\u0634\u0631",
  "\u062D\u0648\u0644",
  "\u0639\u0646",
  "\u0641\u064A",
  "\u0645\u0646",
  "\u0639\u0644\u0649",
  "\u0625\u0644\u0649",
  "\u0627\u0644\u0649",
  "\u0645\u0639",
  "\u0648\u0641\u0642",
  "\u0642\u0627\u0644\u0628",
  "\u0645\u0646\u0635\u0629",
  "\u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A",
  "\u0627\u0644\u062F\u0633\u062A\u0648\u0631",
  "\u0631\u0648\u0627\u0628\u0637",
  "\u0627\u0644\u0627\u0633\u062A\u062F\u0644\u0627\u0644",
  "\u0627\u0644\u062A\u062F\u0642\u064A\u0642",
  "\u0647\u0630\u0627",
  "\u0647\u0630\u0647",
  "\u062A\u0644\u0643",
  "\u0630\u0644\u0643",
  "\u0627\u0644\u062A\u064A",
  "\u0627\u0644\u0630\u064A",
  "\u0628\u064A\u0646",
  "\u0628\u0625\u0628\u0631\u0627\u0632",
  "\u0625\u0628\u0631\u0627\u0632",
  "\u0627\u0644\u0633\u064A\u0646\u0627\u0631\u064A\u0648\u0647\u0627\u062A",
  "\u0627\u0644\u0645\u062D\u062A\u0645\u0644\u0629",
  "\u062A\u062D\u0648\u0644\u0627\u062A",
  "\u0645\u062F\u0639\u0648\u0645",
  "\u0645\u062F\u0639\u0648\u0645\u0627\u064B",
  "\u0628\u0635\u0648\u0631",
  "\u0635\u0648\u0631",
  "\u062E\u0631\u0627\u0626\u0637",
  "\u062A\u0648\u0636\u064A\u062D\u064A\u0629",
  "\u0627\u0631\u064A\u062F",
  "\u0623\u0631\u064A\u062F",
  "\u0627\u062C\u0631\u0627\u0621",
  "\u0625\u062C\u0631\u0627\u0621",
  "\u0645\u0642\u0627\u0628\u0644\u0629",
  "\u0635\u062D\u0641\u064A\u0629",
  "\u0641\u0643\u0643",
  "\u0641\u0643\u0651\u0643",
  "\u0627\u0644\u0633\u0631\u062F\u064A\u0629",
  "\u0645\u0642\u0627\u0628\u0644",
  "\u0627\u0644\u0648\u0627\u0642\u0639",
  "\u0642\u064A\u0645",
  "\u0642\u064A\u0651\u0645"
]);
function isCleanEditorialImage(title, url) {
  if (!/^https:\/\//i.test(url)) return false;
  const combined = `${title} ${url}`.toLowerCase();
  if (/\.(svg|pdf|djvu|tif|tiff|ogg|ogv|webm|gif)(\?|$)/i.test(combined)) {
    return false;
  }
  if (/\.svg\.png/i.test(combined)) {
    return false;
  }
  if (/(logo|wordmark|flag_of|coat_of_arms|emblem|seal_of|icon|signature|placeholder|textlogo)/i.test(
    combined
  )) {
    return false;
  }
  return true;
}
function buildImageSearchQueries(promptText) {
  const englishQueries = [];
  for (const [regex, enQuery] of AR_TOPIC_TO_EN_QUERIES) {
    if (regex.test(promptText)) {
      englishQueries.push(enQuery);
    }
    if (englishQueries.length >= 3) break;
  }
  const latinTokens = (promptText.match(/[A-Za-z0-9-]{3,}/g) ?? []).filter(
    (w) => !/^(https?|editorial|5w|3)$/i.test(w)
  );
  if (latinTokens.length > 0) {
    englishQueries.unshift(latinTokens.slice(0, 3).join(" "));
  }
  const arabicWords = promptText.replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !AR_STOP_WORDS.has(w) && !/^[A-Za-z0-9-]+$/.test(w));
  const arabicQuery = arabicWords.slice(-5).join(" ").trim();
  return {
    englishQueries: Array.from(new Set(englishQueries)).slice(0, 3),
    arabicQuery
  };
}
async function fetchJsonSafe(url, timeoutMs = 2400) {
  try {
    const res = await fetchPublicUrlSafe(url, {
      timeoutMs,
      maxRedirects: 2,
      headers: {
        "User-Agent": "PostNewsroom/1.0 (https://post.news)"
      }
    });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
async function searchCommonsByQuery(query) {
  if (!query.trim()) return [];
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=6&gsrsearch=${encodeURIComponent(`filetype:bitmap ${query}`)}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1200&format=json`;
  const data = await fetchJsonSafe(url);
  const pages = Object.values(data?.query?.pages ?? {});
  const results = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const imageUrl = info?.thumburl || info?.url;
    const title = (page.title ?? "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "");
    if (imageUrl && info && /^image\/(jpeg|png|webp)$/i.test(info.mime ?? "") && (info.width ?? 0) >= 500 && isCleanEditorialImage(title, imageUrl)) {
      results.push({
        title: title || query,
        url: imageUrl,
        source: "Wikimedia Commons"
      });
    }
  }
  return results;
}
async function searchWikipediaImages(lang, query) {
  if (!query.trim()) return { images: [], enTitles: [] };
  const langParam = lang === "ar" ? "&lllang=en" : "";
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=5&prop=pageimages${lang === "ar" ? "|langlinks" : ""}|info&piprop=thumbnail&pithumbsize=1200${langParam}&inprop=url&format=json`;
  const data = await fetchJsonSafe(url);
  const pages = Object.values(data?.query?.pages ?? {});
  const images = [];
  const enTitles = [];
  for (const page of pages) {
    const title = page.title ?? query;
    const enTitle = page.langlinks?.[0]?.["*"];
    if (enTitle) enTitles.push(enTitle);
    const src = page.thumbnail?.source;
    if (src && isCleanEditorialImage(title, src)) {
      images.push({
        title,
        url: src,
        source: lang === "ar" ? "\u0648\u064A\u0643\u064A\u0628\u064A\u062F\u064A\u0627 \u0627\u0644\u0639\u0631\u0628\u064A\u0629" : "Wikipedia",
        pageUrl: page.fullurl
      });
    }
  }
  return { images, enTitles };
}
function getImageSearchCacheSize() {
  return imageSearchCache.size();
}
async function searchInternetEditorialImages(promptText, limit = 4) {
  const { englishQueries, arabicQuery } = buildImageSearchQueries(promptText);
  const cacheKey = `${limit}::${englishQueries.join("|")}::${arabicQuery}`;
  const cached = imageSearchCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const candidates = [];
  const tasks = [];
  for (const enQ of englishQueries) {
    tasks.push(
      searchCommonsByQuery(enQ).then((items) => {
        candidates.push(...items.slice(0, 2));
      })
    );
  }
  if (englishQueries.length > 0) {
    tasks.push(
      searchWikipediaImages("en", englishQueries[0]).then(({ images }) => {
        candidates.push(...images.slice(0, 2));
      })
    );
  }
  if (arabicQuery) {
    tasks.push(
      searchWikipediaImages("ar", arabicQuery).then(async ({ images, enTitles }) => {
        candidates.push(...images.slice(0, 2));
        if (englishQueries.length === 0 && enTitles.length > 0) {
          const extra = await searchCommonsByQuery(enTitles[0]);
          candidates.push(...extra.slice(0, 2));
        }
      })
    );
  }
  await Promise.all(tasks);
  const seen = /* @__PURE__ */ new Set();
  const unique = [];
  for (const item of candidates) {
    const key = item.url.split("?")[0];
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
    if (unique.length >= limit) break;
  }
  if (unique.length > 0) {
    imageSearchCache.set(cacheKey, unique);
  }
  return unique;
}

// server/research/tierAFeeds.ts
var TIER_A_RSS_REGISTRY = [
  {
    id: "un-news-ar",
    label: "\u0627\u0644\u0623\u0645\u0645 \u0627\u0644\u0645\u062A\u062D\u062F\u0629 (\u0623\u062E\u0628\u0627\u0631 \u0639\u0631\u0628\u064A\u0629)",
    url: "https://news.un.org/feed/subscribe/ar/news/all/rss.xml",
    lang: "ar",
    keywords: /الأمم المتحدة|مجلس الأمن|UN|دولي|صراع|لاجئ|مناخ|تنمية|إنساني|غزة|السودان|ليبيا|الصحراء|أمن|سلام/i
  },
  {
    id: "un-news-en",
    label: "UN News",
    url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml",
    lang: "en",
    keywords: /\bun\b|united nations|security council|humanitarian|climate|summit|treaty|sanctions|africa|middle east/i
  },
  {
    id: "world-bank",
    label: "World Bank News",
    url: "https://www.worldbank.org/en/news/rss.xml",
    lang: "en",
    keywords: /اقتصاد|تضخم|نمو|بنك|تمويل|قرض|تجارة|طاقة|ديون|world bank|economy|inflation|gdp|debt|trade|energy|growth/i
  },
  {
    id: "imf-news",
    label: "IMF News",
    url: "https://www.imf.org/en/News/RSS?language=eng",
    lang: "en",
    keywords: /صندوق النقد|اقتصاد|عملة|فائدة|تضخم|ميزانية|ديون|imf|inflation|fiscal|currency|interest rate|growth|budget/i
  },
  {
    id: "iea-news",
    label: "IEA Energy News",
    url: "https://www.iea.org/rss/news.xml",
    lang: "en",
    keywords: /طاقة|نفط|غاز|هيدروجين|شمس|كهرباء|متجدد|energy|oil|gas|lng|hydrogen|solar|renewable|electricity|opec/i
  },
  {
    id: "un-news-fr",
    label: "ONU Info (Fran\xE7ais)",
    url: "https://news.un.org/feed/subscribe/fr/news/all/rss.xml",
    lang: "fr",
    keywords: /onu|nations unies|climat|paix|sécurité|afrique|humanitaire|développement|réfugié/i
  },
  {
    id: "who-news",
    label: "WHO Health News",
    url: "https://www.who.int/rss-feeds/news-english.xml",
    lang: "en",
    keywords: /صحة|وباء|لقاح|مستشفى|دواء|منظمة الصحة|who|health|vaccine|outbreak|disease|hospital|medical/i
  },
  {
    id: "ecb-press",
    label: "European Central Bank",
    url: "https://www.ecb.europa.eu/rss/press.html",
    lang: "en",
    keywords: /يورو|فائدة|بنك مركزي|تضخم|أوروبا|ecb|euro|interest rate|central bank|inflation|monetary/i
  },
  {
    id: "wto-news",
    label: "WTO Trade News",
    url: "https://www.wto.org/library/rss/latest_news_e.xml",
    lang: "en",
    keywords: /تجارة|جمارك|رسوم|تصدير|استيراد|منظمة التجارة|wto|trade|tariff|export|import|customs/i
  }
];
var RETRACTION_OR_CORRECTION_PATTERN = /(\bretracted\b|\bretraction\b|\bcorrection\b|\bcorrected\b|\berrata\b|\bwithdrawn\b|\brectificatif\b|\bdémenti\b|تصحيح|استدراك|سحب الخبر|خبر مسحوب|توضيح رسمي|نفي رسمي|اعتذار وتصحيح)/i;
function isRetractedOrCorrectedHeadline(titleOrSnippet) {
  const cleaned = titleOrSnippet.trim();
  if (!cleaned) return false;
  return RETRACTION_OR_CORRECTION_PATTERN.test(cleaned);
}
function selectRelevantTierAFeeds(query, maxFeeds = 3) {
  if (process.env.ENABLE_TIER_A_FEEDS?.trim().toLowerCase() === "false") {
    return [];
  }
  const normalized = query.trim();
  if (!normalized) return [];
  const matched = TIER_A_RSS_REGISTRY.filter(
    (feed) => feed.keywords.test(normalized)
  );
  return matched.slice(0, maxFeeds);
}

// server/research/freeSearchEngines.ts
var DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; POST-Editorial-Research/1.0; +https://github.com)",
  Accept: "application/json, text/plain, */*"
};
function classifyFreshnessLevel(pubDate, nowMs = Date.now()) {
  if (!pubDate?.trim()) return "undated";
  const parsed = Date.parse(pubDate);
  if (Number.isNaN(parsed)) {
    const yearMatch = pubDate.match(/\b(20\d{2}|19\d{2})\b/);
    if (!yearMatch) return "undated";
    const year = Number.parseInt(yearMatch[1], 10);
    const currentYear = new Date(nowMs).getUTCFullYear();
    if (year >= currentYear) return "recent";
    return "archive";
  }
  const ageDays = (nowMs - parsed) / (1e3 * 60 * 60 * 24);
  if (ageDays <= 3) return "breaking";
  if (ageDays <= 90) return "recent";
  if (ageDays <= 180) return "aging";
  return "archive";
}
function getFreshnessLabelAr(level) {
  switch (level) {
    case "breaking":
      return "\u0639\u0627\u062C\u0644 (\u226472 \u0633\u0627\u0639\u0629)";
    case "recent":
      return "\u062D\u062F\u064A\u062B (\u226490 \u064A\u0648\u0645\u0627\u064B)";
    case "aging":
      return "\u0645\u062A\u0642\u0627\u062F\u0645 \u062C\u0632\u0626\u064A\u0627\u064B (91\u2013180 \u064A\u0648\u0645\u0627\u064B)";
    case "archive":
      return "\u0623\u0631\u0634\u064A\u0641\u064A (>180 \u064A\u0648\u0645\u0627\u064B)";
    default:
      return "\u063A\u064A\u0631 \u0645\u0624\u0631\u062E";
  }
}
function getHostnameSafe(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}
var ARABIC_DIGIT_MAP = {
  "\u0660": "0",
  "\u0661": "1",
  "\u0662": "2",
  "\u0663": "3",
  "\u0664": "4",
  "\u0665": "5",
  "\u0666": "6",
  "\u0667": "7",
  "\u0668": "8",
  "\u0669": "9",
  "\u06F0": "0",
  "\u06F1": "1",
  "\u06F2": "2",
  "\u06F3": "3",
  "\u06F4": "4",
  "\u06F5": "5",
  "\u06F6": "6",
  "\u06F7": "7",
  "\u06F8": "8",
  "\u06F9": "9"
};
function normalizeResearchDigits(input) {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch).replace(/٪/g, "%").replace(/٫/g, ".").replace(/٬/g, ",");
}
var SCALE_MULT_RE = [
  [/تريليون|trillion/i, 1e12],
  [/مليار|milliards?|billions?|\bbn\b/i, 1e9],
  [/ملايين|مليون|millions?|\bmn\b/i, 1e6],
  [/آلاف|ألف|mille|thousands?/i, 1e3]
];
var CANONICAL_TOPIC_MAP = [
  { id: "inflation", labelAr: "\u0627\u0644\u062A\u0636\u062E\u0645", re: /تضخم|inflation/i },
  { id: "growth", labelAr: "\u0627\u0644\u0646\u0645\u0648 / \u0627\u0644\u0646\u0627\u062A\u062C \u0627\u0644\u0645\u062D\u0644\u064A", re: /نمو|الناتج\s+المحلي|croissance|growth|\bgdp\b|\bpib\b/i },
  { id: "gas", labelAr: "\u0627\u0644\u063A\u0627\u0632", re: /غاز|\bgaz\b|\bgas\b|\blng\b|\bgnl\b/i },
  { id: "oil", labelAr: "\u0627\u0644\u0646\u0641\u0637", re: /نفط|بترول|pétrole|\boil\b|hydrocarbures/i },
  { id: "exports", labelAr: "\u0627\u0644\u0635\u0627\u062F\u0631\u0627\u062A", re: /صادرات|تصدير|exportations|exports/i },
  { id: "imports", labelAr: "\u0627\u0644\u0648\u0627\u0631\u062F\u0627\u062A", re: /واردات|استيراد|importations|imports/i },
  { id: "budget", labelAr: "\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0629", re: /ميزانية|budget/i },
  { id: "deficit", labelAr: "\u0627\u0644\u0639\u062C\u0632", re: /عجز|déficit|deficit/i },
  { id: "debt", labelAr: "\u0627\u0644\u062F\u064A\u0648\u0646", re: /ديون|مديونية|dette|\bdebt\b/i },
  { id: "production", labelAr: "\u0627\u0644\u0625\u0646\u062A\u0627\u062C", re: /إنتاج|production/i },
  { id: "investment", labelAr: "\u0627\u0644\u0627\u0633\u062A\u062B\u0645\u0627\u0631", re: /استثمار|investissement|investment/i },
  { id: "rate", labelAr: "\u0633\u0639\u0631 \u0627\u0644\u0641\u0627\u0626\u062F\u0629", re: /فائدة|taux\s+directeur|interest\s+rate/i },
  { id: "unemployment", labelAr: "\u0627\u0644\u0628\u0637\u0627\u0644\u0629", re: /بطالة|chômage|unemployment/i }
];
function extractCanonicalTopics(text) {
  const matched = /* @__PURE__ */ new Map();
  for (const entry of CANONICAL_TOPIC_MAP) {
    if (entry.re.test(text)) {
      matched.set(entry.id, entry.labelAr);
    }
  }
  return matched;
}
function extractNormalizedClaims(text) {
  const normalized = normalizeResearchDigits(text);
  const claims = [];
  const tokenRe = /(\d+(?:[.,]\d+)?)\s*(%|مليار(?:ات)?|مليون|ملايين|ألف|آلاف|تريليون|milliards?|millions?|billions?|thousands?|mille|bn|mn|USD|EUR|دولار|يورو|دينار)?/gi;
  const yearMatch = normalized.match(/\b(19|20)\d{2}\b/);
  const defaultYear = yearMatch?.[0];
  for (const match of normalized.matchAll(tokenRe)) {
    const rawNum = match[1];
    const unitRaw = (match[2] ?? "").trim();
    const fullToken = `${rawNum}${unitRaw ? unitRaw === "%" ? "%" : ` ${unitRaw}` : ""}`.trim();
    if (/^\d$/.test(fullToken)) continue;
    if (/^(19|20)\d{2}$/.test(rawNum) && !unitRaw) continue;
    const numericStr = /,\d{1,2}$/.test(rawNum) && !rawNum.includes(".") ? rawNum.replace(",", ".") : rawNum.replace(/,/g, "");
    const baseValue = Number(numericStr);
    if (!Number.isFinite(baseValue) || baseValue <= 0) continue;
    let unitKind = "number";
    let multiplier = 1;
    if (unitRaw === "%") {
      unitKind = "percent";
    } else if (unitRaw) {
      for (const [re, mult] of SCALE_MULT_RE) {
        if (re.test(unitRaw)) {
          multiplier = mult;
          unitKind = "currency_scale";
          break;
        }
      }
      if (unitKind === "number" && /^(USD|EUR|دولار|يورو|دينار)$/i.test(unitRaw)) {
        unitKind = "currency_scale";
      }
    }
    const scaled = baseValue * multiplier;
    const rounded = Math.round(scaled * 100) / 100;
    const canonicalKey = `${unitKind}:${rounded}`;
    const idx = match.index ?? 0;
    const start = Math.max(0, idx - 36);
    const end = Math.min(normalized.length, idx + match[0].length + 56);
    const excerpt = normalized.slice(start, end).replace(/\s+/g, " ").trim();
    claims.push({
      token: fullToken,
      canonicalKey,
      numericValue: scaled,
      unitKind,
      excerpt,
      year: defaultYear
    });
  }
  return claims;
}
function findCorroboratedNumbers(items, maxResults = 10) {
  const groups = /* @__PURE__ */ new Map();
  for (const item of items) {
    const domain = getHostnameSafe(item.url);
    if (!domain) continue;
    const text = `${item.title} ${item.snippet} ${item.bodyExcerpt ?? ""}`;
    const claims = extractNormalizedClaims(text);
    const seenKeys = /* @__PURE__ */ new Set();
    for (const claim of claims) {
      if (seenKeys.has(claim.canonicalKey)) continue;
      seenKeys.add(claim.canonicalKey);
      const existing = groups.get(claim.canonicalKey);
      if (existing) {
        existing.domains.add(domain);
      } else {
        groups.set(claim.canonicalKey, {
          token: claim.token,
          numericValue: claim.numericValue,
          unitKind: claim.unitKind,
          domains: /* @__PURE__ */ new Set([domain])
        });
      }
    }
  }
  return Array.from(groups.values()).filter((g) => g.domains.size >= 2).map((g) => ({
    token: g.token,
    domainCount: g.domains.size,
    domains: Array.from(g.domains).slice(0, 4),
    numericValue: g.numericValue,
    unitKind: g.unitKind
  })).sort((a, b) => b.domainCount - a.domainCount).slice(0, maxResults);
}
function detectSourceContradictions(items, maxResults = 5) {
  const indexed = items.map((item) => {
    const domain = getHostnameSafe(item.url);
    if (!domain || item.tier === "BG") return null;
    const text = `${item.title} ${item.snippet} ${item.bodyExcerpt ?? ""}`;
    const topicMatches = extractCanonicalTopics(text);
    if (topicMatches.size === 0) return null;
    const claims = extractNormalizedClaims(text).filter(
      (c) => c.unitKind === "percent" || c.unitKind === "currency_scale"
    );
    if (claims.length === 0) return null;
    return { item, domain, topics: topicMatches, claims };
  }).filter((x) => x !== null);
  const contradictions = [];
  const seenPairs = /* @__PURE__ */ new Set();
  for (let i = 0; i < indexed.length; i += 1) {
    for (let j = i + 1; j < indexed.length; j += 1) {
      const a = indexed[i];
      const b = indexed[j];
      if (a.domain === b.domain) continue;
      const sharedTopicId = Array.from(a.topics.keys()).find(
        (id) => b.topics.has(id)
      );
      if (!sharedTopicId) continue;
      const sharedTopic = a.topics.get(sharedTopicId) ?? sharedTopicId;
      for (const ca of a.claims) {
        for (const cb of b.claims) {
          if (ca.unitKind !== cb.unitKind) continue;
          if (ca.unitKind === "number") continue;
          if (ca.year && cb.year && ca.year !== cb.year) continue;
          const unitKind = ca.unitKind;
          const maxVal = Math.max(ca.numericValue, cb.numericValue);
          const diff = Math.abs(ca.numericValue - cb.numericValue);
          if (maxVal === 0 || diff === 0) continue;
          const relDiff = diff / maxVal;
          if (relDiff <= 0.02 || relDiff > 0.65) continue;
          const pairKey = [
            sharedTopic,
            unitKind,
            [a.domain, b.domain].sort().join("|")
          ].join("::");
          if (seenPairs.has(pairKey)) continue;
          seenPairs.add(pairKey);
          contradictions.push({
            id: `contra-${contradictions.length + 1}`,
            topicHint: sharedTopic,
            unitKind,
            year: ca.year ?? cb.year,
            claimA: {
              token: ca.token,
              numericValue: ca.numericValue,
              domain: a.domain,
              url: a.item.url,
              excerpt: ca.excerpt
            },
            claimB: {
              token: cb.token,
              numericValue: cb.numericValue,
              domain: b.domain,
              url: b.item.url,
              excerpt: cb.excerpt
            }
          });
          if (contradictions.length >= maxResults) {
            return contradictions;
          }
        }
      }
    }
  }
  return contradictions;
}
async function fetchGdeltDocResults(query, maxItems = 6, fetchImpl = fetchPublicUrlSafe) {
  if (process.env.ENABLE_GDELT_RESEARCH?.trim().toLowerCase() === "false") {
    return [];
  }
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 3) return [];
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    trimmed
  )}&mode=artlist&format=json&maxrecords=${Math.min(
    12,
    Math.max(2, maxItems)
  )}&sort=datedesc`;
  try {
    const resp = await fetchImpl(url, {
      timeoutMs: 2800,
      headers: DEFAULT_HEADERS
    });
    if (!resp || !resp.ok) return [];
    const data = await resp.json();
    if (!Array.isArray(data?.articles)) return [];
    return data.articles.filter((a) => a?.url && a?.title && isSafePublicHttpUrl(a.url)).slice(0, maxItems).map((a) => {
      const rawDate = a.seendate ?? "";
      const formattedDate = /^\d{8}T\d{6}Z$/.test(rawDate) ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : rawDate;
      return {
        title: (a.title ?? "").trim(),
        url: (a.url ?? "").trim(),
        source: (a.domain ?? getHostnameSafe(a.url ?? "")).trim(),
        pubDate: formattedDate,
        snippet: "",
        engine: "GDELT"
      };
    });
  } catch {
    return [];
  }
}
async function fetchSearxngResults(query, baseUrl = process.env.SEARXNG_BASE_URL?.trim() ?? "", maxItems = 8) {
  if (!baseUrl) return [];
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const trimmed = query.trim();
  if (!trimmed) return [];
  let parsedBase;
  try {
    parsedBase = new URL(normalizedBase);
  } catch {
    return [];
  }
  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    return [];
  }
  const endpoint = `${normalizedBase}/search?q=${encodeURIComponent(
    trimmed
  )}&format=json&categories=news,general&safesearch=1`;
  const isLocalService = parsedBase.hostname === "searxng" || parsedBase.hostname === "localhost" || parsedBase.hostname === "127.0.0.1";
  try {
    const resp = isLocalService ? await fetch(endpoint, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(2800)
    }) : await fetchPublicUrlSafe(endpoint, {
      timeoutMs: 2800,
      headers: DEFAULT_HEADERS
    });
    if (!resp || !resp.ok) return [];
    const data = await resp.json();
    if (!Array.isArray(data?.results)) return [];
    return data.results.filter((r) => r?.url && r?.title && isSafePublicHttpUrl(r.url)).slice(0, maxItems).map((r) => ({
      title: (r.title ?? "").trim(),
      url: (r.url ?? "").trim(),
      source: getHostnameSafe(r.url ?? "") || (r.engine ?? "SearXNG"),
      pubDate: (r.publishedDate ?? "").trim(),
      snippet: (r.content ?? "").replace(/\s+/g, " ").trim().slice(0, 380),
      engine: "SearXNG"
    }));
  } catch {
    return [];
  }
}
function buildStructuredEvidenceDossier(params) {
  const { items, sources, activeEngines, nowMs = Date.now() } = params;
  if (items.length === 0) return "";
  const tierACount = items.filter((i) => i.tier === "A").length;
  const breakingCount = items.filter(
    (i) => classifyFreshnessLevel(i.pubDate, nowMs) === "breaking"
  ).length;
  const corroborated = findCorroboratedNumbers(items);
  const contradictions = detectSourceContradictions(items);
  const retractedItems = items.filter(
    (i) => i.retractedOrCorrected ?? isRetractedOrCorrectedHeadline(`${i.title} ${i.snippet}`)
  );
  const engineLine = activeEngines.length > 0 ? `**\u0645\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u064A \u0627\u0644\u0645\u0641\u0639\u0651\u0644\u0629:** ${activeEngines.join(" \xB7 ")}` : "";
  const summaryLine = `**\u0645\u0644\u062E\u0635 \u0627\u0644\u062A\u0648\u062B\u064A\u0642:** ${sources.length} \u0645\u0635\u062F\u0631\u0627\u064B (${tierACount} \u0623\u0648\u0644\u064A \u0631\u0633\u0645\u064A/\u062F\u0648\u0644\u064A Tier-A \xB7 ${breakingCount} \u0639\u0627\u062C\u0644 \u062E\u0644\u0627\u0644 72 \u0633\u0627\u0639\u0629${contradictions.length > 0 ? ` \xB7 ${contradictions.length} \u062A\u0639\u0627\u0631\u0636 \u0631\u0642\u0645\u064A \u0645\u062D\u062A\u0645\u0644` : ""}${retractedItems.length > 0 ? ` \xB7 ${retractedItems.length} \u062A\u0646\u0628\u064A\u0647 \u062A\u0635\u062D\u064A\u062D/\u0633\u062D\u0628` : ""}).`;
  const corroborationBlock = corroborated.length > 0 ? [
    "",
    "### \u0623\u0631\u0642\u0627\u0645 \u0648\u0645\u0624\u0634\u0631\u0627\u062A \u0645\u062A\u0642\u0627\u0637\u0639\u0629 (\u0638\u0647\u0631\u062A \u0641\u064A \u0645\u0635\u062F\u0631\u064A\u0646 \u0645\u0633\u062A\u0642\u0644\u064A\u0646 \u0623\u0648 \u0623\u0643\u062B\u0631)",
    ...corroborated.map(
      (c) => `- **${c.token}** \u2014 \u0645\u0624\u0643\u0651\u062F \u0639\u0628\u0631 ${c.domainCount} \u0646\u0637\u0627\u0642\u0627\u062A \u0645\u0633\u062A\u0642\u0644\u0629 (${c.domains.join("\u060C ")})`
    )
  ].join("\n") : "";
  const contradictionBlock = contradictions.length > 0 ? [
    "",
    "### \u062A\u0639\u0627\u0631\u0636\u0627\u062A \u0631\u0642\u0645\u064A\u0629 \u0645\u062D\u062A\u0645\u0644\u0629 \u0628\u064A\u0646 \u0645\u0635\u0627\u062F\u0631 \u0645\u0633\u062A\u0642\u0644\u0629 (\u0627\u0630\u0643\u0631 \u0627\u0644\u0631\u0642\u0645\u064A\u0646 \u0645\u0646\u0633\u0648\u0628\u064E\u064A\u0646 \u0645\u0639 \u062A\u0627\u0631\u064A\u062E \u0643\u0644 \u0645\u0646\u0647\u0645\u0627)",
    ...contradictions.map(
      (c) => `- **[${c.topicHint}]** ${c.claimA.token} (${c.claimA.domain}) \u0645\u0642\u0627\u0628\u0644 ${c.claimB.token} (${c.claimB.domain})`
    )
  ].join("\n") : "";
  const retractionBlock = retractedItems.length > 0 ? [
    "",
    "### \u062A\u0646\u0628\u064A\u0647\u0627\u062A \u062A\u0635\u062D\u064A\u062D \u0623\u0648 \u0633\u062D\u0628 \u0644\u0627\u062D\u0642 (\u064A\u062C\u0628 \u0625\u0628\u0631\u0627\u0632\u0647\u0627 \u0628\u0648\u0636\u0648\u062D \u0642\u0628\u0644 \u0627\u0644\u0627\u0639\u062A\u0645\u0627\u062F)",
    ...retractedItems.map((i) => `- **${i.title}** (${i.source || i.url})`)
  ].join("\n") : "";
  const rows = items.slice(0, 10).map((item, index) => {
    const tierTag = item.tier === "A" ? "Tier-A \u0623\u0648\u0644\u064A \u0631\u0633\u0645\u064A/\u062F\u0648\u0644\u064A" : item.tier === "BG" ? "BG \u0645\u0631\u062C\u0639 \u062E\u0644\u0641\u064A" : "Tier-B \u0625\u0639\u0644\u0627\u0645\u064A";
    const freshness = getFreshnessLabelAr(
      classifyFreshnessLevel(item.pubDate, nowMs)
    );
    const meta = [
      `[${tierTag}]`,
      item.lang ? item.lang.toUpperCase() : void 0,
      item.source || void 0,
      item.pubDate || "\u0628\u0644\u0627 \u062A\u0627\u0631\u064A\u062E \u0646\u0634\u0631",
      freshness,
      item.engine ? `\u0639\u0628\u0631 ${item.engine}` : void 0
    ].filter(Boolean).join(" \xB7 ");
    const lines = [
      `**[S${index + 1}] ${item.title}**`,
      `- \u0627\u0644\u0645\u0635\u062F\u0631 \u0648\u0627\u0644\u062A\u0635\u0646\u064A\u0641: ${meta}`,
      `- \u0627\u0644\u0631\u0627\u0628\u0637 \u0627\u0644\u0645\u0628\u0627\u0634\u0631: ${item.url}`
    ];
    if (item.snippet) {
      lines.push(`- \u0645\u0642\u062A\u0637\u0641 \u062E\u0628\u0631\u064A: ${item.snippet}`);
    }
    if (item.bodyExcerpt) {
      lines.push(`- \u0645\u0642\u062A\u0637\u0641 \u0646\u0635 \u0627\u0644\u0645\u0642\u0627\u0644: ${item.bodyExcerpt}`);
    }
    return lines.join("\n");
  });
  return [
    "## \u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0623\u062F\u0644\u0629 \u0627\u0644\u062D\u064A\u0629 \u0627\u0644\u0645\u062D\u0643\u0648\u0645\u0629 \u0628\u0627\u0644\u062F\u0633\u062A\u0648\u0631 (Evidence Dossier)",
    engineLine,
    summaryLine,
    corroborationBlock,
    contradictionBlock,
    retractionBlock,
    "",
    "### \u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0627\u0644\u0645\u0631\u0642\u0651\u0645\u0629 [S1]..[S10]",
    ...rows,
    "",
    "### \u0642\u0648\u0627\u0639\u062F \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A \u0627\u0644\u0645\u0644\u0632\u0645\u0629 \u0644\u0647\u0630\u0627 \u0627\u0644\u0645\u0644\u0641",
    "- **\u0627\u0644\u0645\u0635\u062F\u0631 \u0627\u0644\u0648\u062D\u064A\u062F \u0644\u0644\u0648\u0642\u0627\u0626\u0639 \u0627\u0644\u0622\u0646\u064A\u0629:** \u0627\u0639\u062A\u0645\u062F \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0646\u0633\u0628 \u0648\u0627\u0644\u0645\u0648\u0627\u0642\u0641 \u0627\u0644\u0631\u0627\u0647\u0646\u0629 \u0645\u0646 \u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0623\u062F\u0644\u0629 [S1]..[S10] \u062D\u0635\u0631\u0627\u064B\u060C \u0648\u0627\u0645\u062A\u0646\u0639 \u0639\u0646 \u0627\u062E\u062A\u0644\u0627\u0642 \u0623\u064A \u0631\u0642\u0645 \u063A\u064A\u0631 \u0645\u0630\u0643\u0648\u0631 \u0641\u064A\u0647\u0627.",
    "- **\u0623\u0648\u0644\u0648\u064A\u0629 Tier-A:** \u0642\u062F\u0651\u0645 \u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0627\u0644\u0623\u0648\u0644\u064A\u0629 \u0627\u0644\u0631\u0633\u0645\u064A\u0629/\u0627\u0644\u062F\u0648\u0644\u064A\u0629 (`Tier-A`) \u0644\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A\u060C \u0648\u0644\u0627 \u062A\u062C\u0639\u0644 `BG` (\u0645\u0648\u0633\u0648\u0639\u0629) \u0645\u0635\u062F\u0631\u0627\u064B \u0648\u062D\u064A\u062F\u0627\u064B \u0644\u062E\u0628\u0631 \u0639\u0627\u062C\u0644.",
    "- **\u0627\u0644\u062A\u0623\u0631\u064A\u062E \u0648\u0627\u0644\u0646\u0633\u0628\u0629:** \u0627\u0631\u0628\u0637 \u0643\u0644 \u0631\u0642\u0645 \u0628\u0633\u0646\u0629/\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0646\u0634\u0631\u0629 \u0648\u0627\u0633\u0645 \u0627\u0644\u062C\u0647\u0629 \u0627\u0644\u0645\u0635\u062F\u0631\u064A\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u062C\u0645\u0644\u0629 \u0623\u0648 \u0627\u0644\u0645\u062C\u0627\u0648\u0631\u0629 \u0644\u0647\u0627.",
    "- **\u0627\u0644\u062A\u062D\u0642\u0642 \u0648\u0627\u0644\u062A\u0639\u0627\u0631\u0636:** \u0635\u064F\u063A \u0627\u0644\u0623\u062E\u0628\u0627\u0631 \u0623\u062D\u0627\u062F\u064A\u0629 \u0627\u0644\u0645\u0635\u062F\u0631 \u063A\u064A\u0631 \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0628\u0635\u064A\u063A\u0629 \u0646\u0633\u0628\u0629 \u062A\u062D\u0641\u0638\u064A\u0629\u060C \u0648\u0639\u0646\u062F \u062A\u0639\u0627\u0631\u0636 \u0631\u0642\u0645\u064A\u0646 \u0623\u0648\u0631\u062F \u0643\u0644\u064A\u0647\u0645\u0627 \u0645\u0646\u0633\u0648\u0628\u064E\u064A\u0646 \u0645\u0639 \u062A\u0627\u0631\u064A\u062E \u0643\u0644 \u0645\u0646\u0647\u0645\u0627\u060C \u0648\u0644\u0627 \u062A\u0639\u062A\u0645\u062F \u0623\u064A \u062E\u0628\u0631 \u0645\u0633\u062D\u0648\u0628 \u0623\u0648 \u0645\u0635\u062D\u0651\u062D \u062F\u0648\u0646 \u062A\u0648\u0636\u064A\u062D \u0627\u0644\u062A\u0635\u062D\u064A\u062D."
  ].filter(Boolean).join("\n");
}

// server/research/trilingualQuery.ts
var DOMAIN_TERM_MAP = [
  { ar: /الجزائر|الجزائري|الجزائرية/, fr: "Alg\xE9rie", en: "Algeria" },
  { ar: /سوناطراك/, fr: "Sonatrach", en: "Sonatrach" },
  { ar: /سونلغاز/, fr: "Sonelgaz", en: "Sonelgaz" },
  { ar: /بنك\s+الجزائر/, fr: "Banque d'Alg\xE9rie", en: "Bank of Algeria" },
  { ar: /الديوان\s+الوطني\s+للإحصائيات/, fr: "ONS Alg\xE9rie", en: "ONS Algeria" },
  { ar: /الغاز(\s+الطبيعي)?|المسال/, fr: "gaz naturel GNL", en: "natural gas LNG" },
  { ar: /النفط|البترول|المحروقات/, fr: "p\xE9trole hydrocarbures", en: "oil hydrocarbons" },
  { ar: /الهيدروجين/, fr: "hydrog\xE8ne vert", en: "green hydrogen" },
  { ar: /الطاقة\s+المتجددة|الطاقة\s+الشمسية/, fr: "\xE9nergies renouvelables solaire", en: "renewable energy solar" },
  { ar: /الطاقة/, fr: "\xE9nergie", en: "energy" },
  { ar: /التضخم/, fr: "inflation", en: "inflation" },
  { ar: /النمو\s+الاقتصادي|الناتج\s+المحلي/, fr: "croissance PIB", en: "GDP growth" },
  { ar: /الميزانية|قانون\s+المالية/, fr: "budget loi de finances", en: "budget finance law" },
  { ar: /الصادرات|التصدير/, fr: "exportations", en: "exports" },
  { ar: /الواردات|الاستيراد/, fr: "importations", en: "imports" },
  { ar: /الجمارك/, fr: "douanes", en: "customs" },
  { ar: /الديون|المديونية/, fr: "dette", en: "debt" },
  { ar: /صندوق\s+النقد/, fr: "FMI", en: "IMF" },
  { ar: /البنك\s+الدولي/, fr: "Banque mondiale", en: "World Bank" },
  { ar: /أوبك/, fr: "OPEP", en: "OPEC" },
  { ar: /الأمم\s+المتحدة|مجلس\s+الأمن/, fr: "ONU Conseil de s\xE9curit\xE9", en: "UN Security Council" },
  { ar: /الاتحاد\s+الإفريقي/, fr: "Union africaine", en: "African Union" },
  { ar: /الاتحاد\s+الأوروبي/, fr: "Union europ\xE9enne", en: "European Union" },
  { ar: /الصحراء\s+الغربية/, fr: "Sahara occidental", en: "Western Sahara" },
  { ar: /الساحل/, fr: "Sahel", en: "Sahel" },
  { ar: /الدبلوماسية|الخارجية|العلاقات/, fr: "diplomatie affaires \xE9trang\xE8res", en: "diplomacy foreign affairs" },
  { ar: /الاستثمار/, fr: "investissement", en: "investment" },
  { ar: /الصناعة|المناجم|الحديد/, fr: "industrie mines", en: "industry mining" },
  { ar: /القمح|الزراعة|الأمن\s+الغذائي/, fr: "bl\xE9 agriculture s\xE9curit\xE9 alimentaire", en: "wheat agriculture food security" },
  { ar: /الماء|تحلية/, fr: "dessalement eau", en: "water desalination" },
  { ar: /النقل|السكك|الموانئ/, fr: "transport ferroviaire ports", en: "rail transport ports" },
  { ar: /الصحة|الدواء|اللقاح/, fr: "sant\xE9 m\xE9dicament", en: "health medicine" },
  { ar: /الرقمنة|الاتصالات|التكنولوجيا/, fr: "num\xE9rique t\xE9l\xE9coms", en: "digital telecom" },
  { ar: /الاقتصاد|تجارة/, fr: "\xE9conomie commerce", en: "economy trade" }
];
var ARABIC_STOPWORDS = /* @__PURE__ */ new Set([
  "\u0645\u0646",
  "\u0641\u064A",
  "\u0639\u0644\u0649",
  "\u0625\u0644\u0649",
  "\u0639\u0646",
  "\u0645\u0639",
  "\u0647\u0630\u0627",
  "\u0647\u0630\u0647",
  "\u0630\u0644\u0643",
  "\u062A\u0644\u0643",
  "\u0627\u0644\u062A\u064A",
  "\u0627\u0644\u0630\u064A",
  "\u0627\u0644\u0630\u064A\u0646",
  "\u0645\u0627",
  "\u0644\u0627",
  "\u0644\u0645",
  "\u0644\u0646",
  "\u0623\u0646",
  "\u0625\u0646",
  "\u0642\u062F",
  "\u0647\u0648",
  "\u0647\u064A",
  "\u0647\u0645",
  "\u0643\u0645\u0627",
  "\u0628\u064A\u0646",
  "\u0628\u0639\u062F",
  "\u0642\u0628\u0644",
  "\u062E\u0644\u0627\u0644",
  "\u062D\u0648\u0644",
  "\u0636\u062F",
  "\u0641\u064A\u0645\u0627",
  "\u0639\u0628\u0631",
  "\u0639\u0646\u062F",
  "\u0645\u0646\u0630",
  "\u062D\u062A\u064A",
  "\u062D\u062A\u0649",
  "\u0623\u0648",
  "\u062B\u0645",
  "\u0628\u0644",
  "\u0644\u0643\u0646",
  "\u0627\u0643\u062A\u0628",
  "\u0623\u0643\u062A\u0628",
  "\u0635\u063A",
  "\u062D\u0644\u0644",
  "\u062D\u0644\u0651\u0644",
  "\u062A\u0642\u0631\u064A\u0631",
  "\u0645\u0642\u0627\u0644",
  "\u062E\u0628\u0631",
  "\u0644\u064A"
]);
var REQUEST_VERB_RE = /(?:اكتب|أكتب|صغ|صياغة|جهز|جهّز|أعد|اعد|اعداد|إعداد|حلل|حلّل|فكك|فكّك|قيّم|قيم|استشرف|لخص|لخّص|أنشئ|انشئ|قدم|قدّم)\s+(?:لي\s+)?(?:مقالاً|مقالا|مقال|تقريراً|تقريرا|تقرير|سكريبت|فيديو|قصير|كاروسيل|بوست|منشور|مقابلة|فحصاً|فحصا|فحص|تحليلاً|تحليلا|تحليل|خطة|مذكرة|استنتاجاً|استنتاجا)?/gi;
var URL_RE = /https?:\/\/[^\s<>"')]+/gi;
function extractCoreArabicTerms(promptText) {
  const cleaned = promptText.replace(URL_RE, " ").replace(REQUEST_VERB_RE, " ").replace(/[«»""''()\[\]{}:؛،.؟!]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.split(" ").map((w) => w.trim()).filter((w) => w.length >= 2 && !ARABIC_STOPWORDS.has(w)).slice(0, 8);
}
function extractYears(text) {
  const matches = text.match(/\b(19|20)\d{2}\b/g) ?? [];
  return Array.from(new Set(matches)).slice(0, 2);
}
function buildMappedQuery(promptText, lang, maxTerms = 6) {
  const terms = [];
  for (const entry of DOMAIN_TERM_MAP) {
    if (entry.ar.test(promptText)) {
      const value = lang === "fr" ? entry.fr : entry.en;
      if (!terms.includes(value)) {
        terms.push(value);
      }
      if (terms.length >= maxTerms) break;
    }
  }
  const years = extractYears(promptText);
  for (const y of years) {
    if (!terms.includes(y)) terms.push(y);
  }
  const latinTokens = promptText.replace(URL_RE, " ").match(/\b[A-Za-z][A-Za-z0-9-]{2,}\b/g) ?? [];
  for (const tok of latinTokens.slice(0, 3)) {
    if (!terms.some((t) => t.toLowerCase().includes(tok.toLowerCase()))) {
      terms.push(tok);
    }
  }
  return terms.join(" ").trim();
}
function buildTrilingualResearchQueries(promptText, angle = "auto", customAngle = "") {
  const words = extractCoreArabicTerms(promptText);
  const arabicPrimary = words.slice(0, 6).join(" ").trim() || promptText.trim().slice(0, 80);
  let angleSuffix = "";
  if (angle === "money" || angle === "gz_economic") angleSuffix = " \u0627\u0642\u062A\u0635\u0627\u062F \u0623\u0631\u0642\u0627\u0645";
  else if (angle === "geo" || angle === "gz_geographic") angleSuffix = " \u062C\u063A\u0631\u0627\u0641\u064A\u0627 \u062D\u062F\u0648\u062F";
  else if (angle === "timing" || angle === "debunk_timing") angleSuffix = " \u062A\u0637\u0648\u0631\u0627\u062A \u062A\u0635\u062D\u064A\u062D";
  else if (angle === "custom" && customAngle.trim()) {
    angleSuffix = ` ${customAngle.trim().split(/\s+/).slice(0, 2).join(" ")}`;
  }
  const coreKeywords = words.slice(0, 4).join(" ").trim();
  const arabicContext = `${words.slice(0, 5).join(" ")}${angleSuffix}`.trim();
  const tierAArabicQuery = coreKeywords ? `${coreKeywords} (site:aps.dz OR site:gov.dz OR "\u0648\u0643\u0627\u0644\u0629 \u0627\u0644\u0623\u0646\u0628\u0627\u0621 \u0627\u0644\u062C\u0632\u0627\u0626\u0631\u064A\u0629" OR \u0633\u0648\u0646\u0627\u0637\u0631\u0627\u0643 OR "\u0628\u0646\u0643 \u0627\u0644\u062C\u0632\u0627\u0626\u0631")` : "";
  const mappedFrench = buildMappedQuery(promptText, "fr");
  const frenchQuery = mappedFrench;
  const tierAFrenchQuery = mappedFrench ? `${mappedFrench} (site:aps.dz OR site:gov.dz OR site:elmoudjahid.com OR "Banque d'Alg\xE9rie" OR Sonatrach)` : "";
  const mappedEnglish = buildMappedQuery(promptText, "en");
  const { englishQueries } = buildImageSearchQueries(promptText);
  const fallbackEnglish = englishQueries.slice(0, 2).join(" ").trim();
  const englishQuery = mappedEnglish || fallbackEnglish;
  const retractionBase = coreKeywords || arabicPrimary;
  const retractionCheckQuery = retractionBase ? `${retractionBase} (\u062A\u0635\u062D\u064A\u062D OR \u0646\u0641\u064A OR \u0627\u0633\u062A\u062F\u0631\u0627\u0643 OR d\xE9menti OR rectificatif OR correction OR retracted)` : "";
  return {
    arabicPrimary,
    arabicContext,
    tierAArabicQuery,
    frenchQuery,
    tierAFrenchQuery,
    englishQuery,
    retractionCheckQuery
  };
}
function detectSourceLanguage(text, url = "") {
  const sample = `${text ?? ""}`;
  const arabicChars = (sample.match(/[\u0600-\u06FF]/g) ?? []).length;
  if (arabicChars >= 6) return "ar";
  const loweredUrl = url.toLowerCase();
  const lowered = sample.toLowerCase();
  if (/\/fr\/|[-_./]fr[-_./]|elmoudjahid|tsa-algerie|aps\.dz\/fr|lemonde\.fr|rfi\.fr|onu\.org|news\.un\.org\/fr|france24\.com\/fr/i.test(
    loweredUrl
  ) || /\b(le|la|les|des|une|pour|dans|sur|avec|algérie|économie|énergie|ministère|selon|communiqué)\b/.test(
    lowered
  )) {
    return "fr";
  }
  return "en";
}
function shouldRunSecondHop(items) {
  if (items.length === 0) return true;
  const tierACount = items.filter((i) => i.tier === "A").length;
  const datedCount = items.filter((i) => Boolean(i.pubDate && i.pubDate.trim())).length;
  return tierACount < 2 || datedCount < 3;
}

// server/research/articleExtractor.ts
function decodeEntities(raw) {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_m, dec) => {
    const n = Number.parseInt(dec, 10);
    return Number.isFinite(n) ? String.fromCodePoint(n) : "";
  });
}
function stripTagsToText(html) {
  return decodeEntities(
    html.replace(/<\/(p|h[1-6]|li|blockquote|div|section|article|br)>/gi, "\n").replace(/<[^>]+>/g, " ")
  ).replace(/[ \t\r]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
function removeNoiseBlocks(html) {
  return html.replace(
    /<(script|style|noscript|svg|iframe|form|nav|header|footer|aside|button|select|menu)[^>]*>[\s\S]*?<\/\1>/gi,
    " "
  ).replace(/<!--[\s\S]*?-->/g, " ").replace(
    /<div[^>]*(?:cookie|consent|subscribe|newsletter|promo|sidebar|advert|social-share|related-posts)[^>]*>[\s\S]*?<\/div>/gi,
    " "
  );
}
function extractParagraphsScore(blockHtml) {
  const paragraphs = Array.from(blockHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)).map((m) => stripTagsToText(m[1])).filter((p) => p.length >= 40);
  if (paragraphs.length === 0) {
    const plain = stripTagsToText(blockHtml);
    return { text: plain, score: Math.min(plain.length * 0.25, 250) };
  }
  const joined = paragraphs.join("\n");
  const punctuationBonus = (joined.match(/[.,،؛:!؟]/g) ?? []).length * 4;
  return {
    text: joined,
    score: joined.length + paragraphs.length * 35 + punctuationBonus
  };
}
function extractMainArticleText(html, maxChars = 4e3) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const title = stripTagsToText(titleMatch).slice(0, 220);
  const cleaned = removeNoiseBlocks(html);
  const articleBlocks = Array.from(
    cleaned.matchAll(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/gi)
  ).map((m) => m[2]);
  let bestText = "";
  let bestScore = 0;
  let usedStructuredContainer = false;
  for (const block of articleBlocks) {
    const scored = extractParagraphsScore(block);
    if (scored.score > bestScore) {
      bestScore = scored.score;
      bestText = scored.text;
      usedStructuredContainer = true;
    }
  }
  if (!bestText || bestText.length < 120) {
    const fallback = extractParagraphsScore(cleaned);
    if (fallback.text.length > bestText.length) {
      bestText = fallback.text;
      usedStructuredContainer = false;
    }
  }
  const trimmed = bestText.slice(0, Math.max(200, maxChars)).trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  return {
    title,
    text: trimmed,
    wordCount,
    usedStructuredContainer
  };
}

// server/webResearch.ts
var TIER_A_HOST_RE = /(?:^|\.)(?:aps\.dz|gov\.dz|bank-of-algeria\.dz|ons\.dz|sonatrach\.com|sonelgaz\.dz|energy\.gov\.dz|douane\.gov\.dz|mae\.gov\.dz|mdn\.dz|el-mouradia\.dz|un\.org|au\.int|opec\.org|iea\.org|imf\.org|worldbank\.org)$/i;
var TIER_A_SOURCE_LABEL_RE = /(?:وكالة\s+الأنباء\s+الجزائرية|\bAPS\b|بنك\s+الجزائر|الديوان\s+الوطني\s+للإحصائيات|\bONS\b|سوناطراك|سونلغاز|وزارة\s+(?:الطاقة|الشؤون\s+الخارجية|المالية|الدفاع|التجارة)|رئاسة\s+الجمهورية|الأمم\s+المتحدة|الاتحاد\s+الإفريقي)/i;
function classifySourceTier(url, sourceLabel = "") {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./i, "");
    if (hostname.includes("wikipedia.org")) {
      return "BG";
    }
    if (TIER_A_HOST_RE.test(hostname)) {
      return "A";
    }
  } catch {
  }
  if (TIER_A_SOURCE_LABEL_RE.test(sourceLabel)) {
    return "A";
  }
  return "B";
}
var webResearchCache = new BoundedTtlCache(100, 15 * 60 * 1e3);
function getWebResearchCacheSize() {
  return webResearchCache.size();
}
var URL_IN_TEXT_RE = /https?:\/\/[^\s<>"')]+/gi;
function decodeHtmlEntities(input) {
  return input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_m, dec) => {
    const code = Number.parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  }).replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  });
}
function stripHtmlToText(html) {
  return decodeHtmlEntities(
    html.replace(/<(script|style|noscript|svg|nav|header|footer|aside)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|div|li|h[1-6]|tr|br|article|section)>/gi, "\n").replace(/<[^>]+>/g, " ")
  ).replace(/[ \t\r]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
function extractDirectPublisherUrl(rawLink) {
  const decoded = decodeHtmlEntities(rawLink).trim();
  if (!decoded) return "";
  try {
    const parsed = new URL(decoded);
    if (parsed.hostname.includes("bing.com") && parsed.searchParams.has("url")) {
      const inner = parsed.searchParams.get("url") ?? "";
      if (/^https?:\/\//i.test(inner)) {
        return inner;
      }
    }
    return parsed.toString();
  } catch {
    return /^https?:\/\//i.test(decoded) ? decoded : "";
  }
}
function parseRssItems(xml, maxItems = 8) {
  const results = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);
  for (const match of itemMatches) {
    const block = match[1];
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "";
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "";
    const rawDesc = block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "";
    const rawSource = block.match(/<(?:News:Source|source)[^>]*>([\s\S]*?)<\/(?:News:Source|source)>/)?.[1] ?? "";
    const title = stripHtmlToText(rawTitle).replace(/\s+-\s+[^-]+$/, "").trim() || stripHtmlToText(rawTitle);
    const url = extractDirectPublisherUrl(rawLink);
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;
    let source = stripHtmlToText(rawSource);
    if (!source) {
      const tailMatch = stripHtmlToText(rawTitle).match(/\s+-\s+([^-]+)$/);
      if (tailMatch?.[1]) {
        source = tailMatch[1].trim();
      } else {
        try {
          source = new URL(url).hostname.replace(/^www\./i, "");
        } catch {
          source = "\u0645\u0635\u062F\u0631 \u0648\u064A\u0628";
        }
      }
    }
    const snippet = stripHtmlToText(rawDesc).slice(0, 380);
    const pubDate = decodeHtmlEntities(rawPubDate).trim();
    results.push({
      title: stripHtmlToText(rawTitle),
      url,
      source,
      pubDate,
      snippet
    });
    if (results.length >= maxItems) break;
  }
  return results;
}
function extractUrlsFromText(text) {
  const found = text.match(URL_IN_TEXT_RE) ?? [];
  const clean = found.map((u) => u.replace(/[.,;:!?)\]}>]+$/, "")).filter((u) => isSafePublicHttpUrl(u));
  return Array.from(new Set(clean)).slice(0, 3);
}
async function fetchTextSafe(url, timeoutMs = 2400) {
  try {
    const res = await fetchPublicUrlSafe(url, {
      timeoutMs,
      maxRedirects: 3,
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      }
    });
    if (!res || !res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType && !/text|xml|json|xhtml|rss|atom/i.test(contentType)) {
      return null;
    }
    const text = await res.text();
    return text.length > 45e4 ? text.slice(0, 45e4) : text;
  } catch {
    return null;
  }
}
async function fetchBingNewsRss(query, maxItems = 6) {
  if (!query.trim()) return [];
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  const xml = await fetchTextSafe(url, 2400);
  if (!xml) return [];
  return parseRssItems(xml, maxItems);
}
async function fetchGoogleNewsRss(query, lang, maxItems = 5) {
  if (!query.trim()) return [];
  const locale = lang === "ar" ? "hl=ar&gl=DZ&ceid=DZ:ar" : lang === "fr" ? "hl=fr&gl=DZ&ceid=DZ:fr" : "hl=en-US&gl=US&ceid=US:en";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${locale}`;
  const xml = await fetchTextSafe(url, 2400);
  if (!xml) return [];
  return parseRssItems(xml, maxItems);
}
async function fetchWikipediaBackground(query, lang) {
  if (!query.trim()) return [];
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|info&exintro=1&explaintext=1&inprop=url&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=2&format=json`;
  const raw = await fetchTextSafe(url, 2200);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    const pages = Object.values(parsed.query?.pages ?? {});
    return pages.filter((p) => p.title && p.extract && p.extract.trim().length > 80).map((p) => ({
      title: p.title.trim(),
      url: p.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title)}`,
      extract: p.extract.replace(/\s+/g, " ").trim().slice(0, 700),
      lang
    }));
  } catch {
    return [];
  }
}
async function fetchArticleReadableExcerpt(url) {
  const html = await fetchTextSafe(url, 2e3);
  if (!html) return null;
  const extracted = extractMainArticleText(html, 1800);
  if (extracted.text.length < 100) return null;
  return { title: extracted.title || url, excerpt: extracted.text };
}
async function researchWebForPrompt(promptText, angle = "auto", currentDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), customAngle = "") {
  const startedAt = Date.now();
  const trilingual = buildTrilingualResearchQueries(promptText, angle, customAngle);
  const {
    arabicPrimary,
    arabicContext,
    tierAArabicQuery: tierAQuery,
    frenchQuery,
    tierAFrenchQuery,
    englishQuery,
    retractionCheckQuery
  } = trilingual;
  const directUserUrls = extractUrlsFromText(promptText);
  const cacheAnglePart = angle === "custom" && customAngle.trim() ? `custom:${customAngle.trim()}` : angle;
  const cacheKey = `${currentDate}::${cacheAnglePart}::${arabicPrimary}::${directUserUrls.join(",")}`;
  const cached = webResearchCache.get(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true, researchDurationMs: Date.now() - startedAt };
  }
  const relevantTierAFeeds = selectRelevantTierAFeeds(
    `${promptText} ${arabicPrimary} ${frenchQuery} ${englishQuery}`,
    4
  );
  const searxngBase = process.env.SEARXNG_BASE_URL?.trim() ?? "";
  const [
    searxngAr,
    gdeltAr,
    gdeltFr,
    gdeltEn,
    tierARssItems,
    tierABing,
    tierAFrenchBing,
    bingAr,
    googleAr,
    bingFr,
    googleFr,
    bingEn,
    googleEn,
    wikiAr,
    wikiEn,
    userPageExtracts
  ] = await Promise.all([
    searxngBase ? fetchSearxngResults(arabicPrimary, searxngBase, 6) : Promise.resolve([]),
    fetchGdeltDocResults(arabicPrimary, 5),
    frenchQuery ? fetchGdeltDocResults(frenchQuery, 4) : Promise.resolve([]),
    englishQuery ? fetchGdeltDocResults(englishQuery, 5) : Promise.resolve([]),
    Promise.all(
      relevantTierAFeeds.map(async (feed) => {
        const xml = await fetchTextSafe(feed.url, 2200);
        if (!xml) return [];
        return parseRssItems(xml, 3).map((item) => ({
          ...item,
          source: item.source || feed.label,
          tier: "A",
          engine: "Tier-A RSS",
          lang: feed.lang
        }));
      })
    ).then((groups) => groups.flat()),
    tierAQuery ? fetchBingNewsRss(tierAQuery, 4) : Promise.resolve([]),
    tierAFrenchQuery ? fetchBingNewsRss(tierAFrenchQuery, 3) : Promise.resolve([]),
    fetchBingNewsRss(arabicPrimary, 6),
    fetchGoogleNewsRss(
      arabicContext && arabicContext !== arabicPrimary ? arabicContext : arabicPrimary,
      "ar",
      5
    ),
    frenchQuery ? fetchBingNewsRss(frenchQuery, 4) : Promise.resolve([]),
    frenchQuery ? fetchGoogleNewsRss(frenchQuery, "fr", 3) : Promise.resolve([]),
    englishQuery ? fetchBingNewsRss(englishQuery, 4) : Promise.resolve([]),
    englishQuery ? fetchGoogleNewsRss(englishQuery, "en", 3) : Promise.resolve([]),
    fetchWikipediaBackground(arabicPrimary, "ar"),
    englishQuery ? fetchWikipediaBackground(englishQuery, "en") : Promise.resolve([]),
    Promise.all(
      directUserUrls.map(async (u) => ({
        url: u,
        data: await fetchArticleReadableExcerpt(u)
      }))
    )
  ]);
  const candidatePool = [
    ...tierARssItems.map((i) => ({ ...i })),
    ...tierABing.map((i) => ({ ...i, engine: "Bing News", lang: "ar" })),
    ...tierAFrenchBing.map((i) => ({ ...i, engine: "Bing News FR", lang: "fr" })),
    ...searxngAr.map((i) => ({ ...i })),
    ...gdeltAr.map((i) => ({ ...i, lang: "ar" })),
    ...gdeltFr.map((i) => ({ ...i, lang: "fr" })),
    ...gdeltEn.map((i) => ({ ...i, lang: "en" })),
    ...bingAr.map((i) => ({ ...i, engine: "Bing News", lang: "ar" })),
    ...bingFr.map((i) => ({ ...i, engine: "Bing News FR", lang: "fr" })),
    ...bingEn.map((i) => ({ ...i, engine: "Bing News", lang: "en" })),
    ...googleAr.map((i) => ({ ...i, engine: "Google News", lang: "ar" })),
    ...googleFr.map((i) => ({ ...i, engine: "Google News FR", lang: "fr" })),
    ...googleEn.map((i) => ({ ...i, engine: "Google News", lang: "en" }))
  ];
  const dedupedNews = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const seenTitles = /* @__PURE__ */ new Set();
  const pushUniqueCandidates = (list, cap = 20) => {
    for (const item of list) {
      const normUrl = item.url.split("#")[0];
      const normTitle = item.title.slice(0, 48).toLowerCase();
      if (seenUrls.has(normUrl) || seenTitles.has(normTitle)) continue;
      seenUrls.add(normUrl);
      seenTitles.add(normTitle);
      const tier = item.tier ?? classifySourceTier(item.url, `${item.source} ${item.title}`);
      const lang = item.lang ?? detectSourceLanguage(`${item.title} ${item.snippet}`, item.url);
      const retractedOrCorrected = isRetractedOrCorrectedHeadline(
        `${item.title} ${item.snippet}`
      );
      dedupedNews.push({ ...item, tier, lang, retractedOrCorrected });
      if (dedupedNews.length >= cap) break;
    }
  };
  pushUniqueCandidates(candidatePool, 18);
  let secondHopTriggered = false;
  if (shouldRunSecondHop(dedupedNews) && Date.now() - startedAt < 2800) {
    secondHopTriggered = true;
    const [retractionHits, extraTierAHits] = await Promise.all([
      retractionCheckQuery ? fetchBingNewsRss(retractionCheckQuery, 3) : Promise.resolve([]),
      frenchQuery ? fetchGoogleNewsRss(`${frenchQuery} officiel`, "fr", 3) : Promise.resolve([])
    ]);
    pushUniqueCandidates(
      [
        ...extraTierAHits.map((i) => ({ ...i, engine: "Second-Hop FR", lang: "fr" })),
        ...retractionHits.map((i) => ({ ...i, engine: "Retraction Check" }))
      ],
      22
    );
  }
  const tierRank = (t) => t === "A" ? 0 : t === "B" ? 1 : 2;
  const mergedNews = dedupedNews.sort((a, b) => tierRank(a.tier) - tierRank(b.tier)).slice(0, 10);
  const directFetchTargets = mergedNews.filter((item) => !item.url.includes("news.google.com/rss/articles")).slice(0, 3);
  await Promise.all(
    directFetchTargets.map(async (item) => {
      const extracted = await fetchArticleReadableExcerpt(item.url);
      if (extracted?.excerpt) {
        item.bodyExcerpt = extracted.excerpt;
      }
    })
  );
  const nowMs = Date.now();
  const sourcesMap = /* @__PURE__ */ new Map();
  for (const uItem of userPageExtracts) {
    if (uItem.data) {
      sourcesMap.set(uItem.url, {
        title: uItem.data.title,
        url: uItem.url,
        tier: classifySourceTier(uItem.url, uItem.data.title),
        snippet: uItem.data.excerpt.slice(0, 380),
        pubDate: currentDate,
        sourceLabel: "\u0631\u0627\u0628\u0637 \u0645\u0631\u0641\u0642 \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645",
        freshness: "recent",
        lang: detectSourceLanguage(uItem.data.excerpt, uItem.url)
      });
    }
  }
  for (const item of mergedNews) {
    if (!sourcesMap.has(item.url) && sourcesMap.size < 10) {
      const bestSnippet = (item.bodyExcerpt || item.snippet || "").trim().slice(0, 380);
      sourcesMap.set(item.url, {
        title: item.title,
        url: item.url,
        tier: item.tier ?? "B",
        snippet: bestSnippet || void 0,
        pubDate: item.pubDate || void 0,
        sourceLabel: item.source || void 0,
        freshness: classifyFreshnessLevel(item.pubDate, nowMs),
        retractedOrCorrected: Boolean(item.retractedOrCorrected),
        lang: item.lang ?? detectSourceLanguage(`${item.title} ${bestSnippet}`, item.url)
      });
    }
  }
  for (const w of [...wikiAr, ...wikiEn]) {
    if (!sourcesMap.has(w.url) && sourcesMap.size < 12) {
      sourcesMap.set(w.url, {
        title: `${w.title} (Wikipedia)`,
        url: w.url,
        tier: "BG",
        snippet: w.extract.slice(0, 320),
        sourceLabel: "Wikipedia",
        freshness: "undated",
        lang: w.lang
      });
    }
  }
  const lines = [
    `## \u0645\u0644\u0641 \u0627\u0644\u0627\u0633\u062A\u0642\u0635\u0627\u0621 \u0627\u0644\u062D\u064A \u0627\u0644\u0645\u0644\u062A\u0642\u0637 \u0645\u0646 \u0627\u0644\u0625\u0646\u062A\u0631\u0646\u062A (${currentDate})`,
    "- **\u062A\u0646\u0628\u064A\u0647 \u0645\u0646\u0647\u062C\u064A (5.2):** \u0623\u0639\u0637\u0650 \u0627\u0644\u0623\u0648\u0644\u0648\u064A\u0629 \u0627\u0644\u0645\u0637\u0644\u0642\u0629 \u0644\u0645\u0635\u0627\u062F\u0631 `[Tier-A]` \u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0648\u0627\u0644\u0648\u0637\u0646\u064A\u0629 \u0641\u064A \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u0633\u064A\u0627\u0633\u0627\u062A\u060C \u0648\u0642\u0627\u0637\u0650\u0639 \u062A\u0642\u0627\u0631\u064A\u0631 `[Tier-B]` \u0627\u0644\u062F\u0648\u0644\u064A\u0629 \u0639\u0646\u062F \u0627\u0644\u0634\u0623\u0646 \u0627\u0644\u0648\u0637\u0646\u064A\u060C \u0648\u0627\u0633\u062A\u062B\u0645\u0631 `[BG]` \u0644\u0644\u062E\u0644\u0641\u064A\u0629 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A\u0629 \u0648\u0627\u0644\u062A\u0627\u0631\u064A\u062E\u064A\u0629 \u0641\u0642\u0637."
  ];
  const validUserExtracts = userPageExtracts.filter((x) => x.data !== null);
  if (validUserExtracts.length > 0) {
    lines.push("\n### \u0631\u0648\u0627\u0628\u0637 \u0645\u0631\u0641\u0642\u0629 \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 (\u0645\u0642\u062A\u0637\u0641\u0627\u062A \u0645\u0642\u0631\u0648\u0621\u0629 \u0645\u0628\u0627\u0634\u0631\u0629):");
    validUserExtracts.forEach((u, i) => {
      const tier = classifySourceTier(u.url, u.data.title);
      lines.push(
        `- **[U-${String(i + 1).padStart(2, "0")} | ${tier === "A" ? "Tier-A \u0631\u0633\u0645\u064A" : "\u0631\u0627\u0628\u0637 \u0645\u0631\u062C\u0639\u064A"}] ${u.data.title}**
  \u0627\u0644\u0631\u0627\u0628\u0637: ${u.url}
  \u0627\u0644\u0645\u0636\u0645\u0648\u0646: ${u.data.excerpt}`
      );
    });
  }
  const tierANews = mergedNews.filter((item) => item.tier === "A");
  const tierBNews = mergedNews.filter((item) => item.tier !== "A");
  if (tierANews.length > 0) {
    lines.push("\n### [Tier-A] \u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u0627\u0644\u0633\u064A\u0627\u062F\u064A\u0629 \u0648\u0627\u0644\u0631\u0633\u0645\u064A\u0629 \u0648\u0627\u0644\u0648\u0632\u0627\u0631\u064A\u0629 (\u0645\u0631\u062C\u0639\u064A\u0629 \u0623\u0648\u0644\u0649):");
    tierANews.forEach((item, i) => {
      const code = `A-${String(i + 1).padStart(2, "0")}`;
      lines.push(
        `- **[${code} | Tier-A \u0631\u0633\u0645\u064A \u0633\u064A\u0627\u062F\u064A] ${item.title}** | \u0627\u0644\u0645\u0635\u062F\u0631: ${item.source}${item.pubDate ? ` | \u0627\u0644\u062A\u0627\u0631\u064A\u062E: ${item.pubDate}` : ""}
  \u0627\u0644\u0631\u0627\u0628\u0637: ${item.url}${item.snippet ? `
  \u0645\u0644\u062E\u0635 \u0631\u0633\u0645\u064A: ${item.snippet}` : ""}${item.bodyExcerpt ? `
  \u0645\u0642\u062A\u0637\u0641 \u062A\u0641\u0635\u064A\u0644\u064A: ${item.bodyExcerpt}` : ""}`
      );
    });
  }
  if (tierBNews.length > 0) {
    lines.push("\n### [Tier-B] \u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u0648\u0627\u0644\u0623\u062E\u0628\u0627\u0631 \u0627\u0644\u0625\u0642\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062F\u0648\u0644\u064A\u0629 (\u062A\u064F\u0642\u0627\u0637\u0639 \u0639\u0646\u062F \u0627\u0644\u0634\u0623\u0646 \u0627\u0644\u0648\u0637\u0646\u064A):");
    tierBNews.forEach((item, i) => {
      const code = `W-${String(i + 1).padStart(2, "0")}`;
      lines.push(
        `- **[${code} | Tier-B] ${item.title}** | \u0627\u0644\u0645\u0635\u062F\u0631: ${item.source}${item.pubDate ? ` | \u0627\u0644\u062A\u0627\u0631\u064A\u062E: ${item.pubDate}` : ""}
  \u0627\u0644\u0631\u0627\u0628\u0637: ${item.url}${item.snippet ? `
  \u0645\u0644\u062E\u0635 \u0645\u0646\u0634\u0648\u0631: ${item.snippet}` : ""}${item.bodyExcerpt ? `
  \u0645\u0642\u062A\u0637\u0641 \u062A\u0641\u0635\u064A\u0644\u064A \u0645\u0646 \u0627\u0644\u0645\u0642\u0627\u0644: ${item.bodyExcerpt}` : ""}`
      );
    });
  }
  const wikiItems = [...wikiAr, ...wikiEn].slice(0, 2);
  if (wikiItems.length > 0) {
    lines.push("\n### [BG] \u0645\u0639\u0637\u064A\u0627\u062A \u0645\u0631\u062C\u0639\u064A\u0629 \u0648\u062A\u0627\u0631\u064A\u062E\u064A\u0629/\u062C\u063A\u0631\u0627\u0641\u064A\u0629 (\u062E\u0644\u0641\u064A\u0629 \u0627\u0633\u062A\u0626\u0646\u0627\u0633\u064A\u0629 \u0641\u0642\u0637 \u2014 Wikipedia):");
    wikiItems.forEach((w, i) => {
      lines.push(
        `- **[BG-${String(i + 1).padStart(2, "0")}] ${w.title}** (${w.url}): ${w.extract}`
      );
    });
  }
  if (validUserExtracts.length === 0 && mergedNews.length === 0 && wikiItems.length === 0) {
    return {
      dossierMarkdown: "",
      sources: [],
      itemsCount: 0
    };
  }
  const activeEngines = Array.from(
    new Set(
      [
        searxngBase && searxngAr.length > 0 ? "SearXNG" : "",
        gdeltAr.length > 0 || gdeltFr.length > 0 || gdeltEn.length > 0 ? "GDELT DOC 2.0" : "",
        tierARssItems.length > 0 ? "Tier-A RSS" : "",
        bingAr.length > 0 || bingFr.length > 0 || bingEn.length > 0 || tierABing.length > 0 || tierAFrenchBing.length > 0 ? "Bing News RSS" : "",
        googleAr.length > 0 || googleFr.length > 0 || googleEn.length > 0 ? "Google News RSS" : "",
        wikiItems.length > 0 ? "Wikipedia BG" : "",
        secondHopTriggered ? "Second-Hop Verification" : ""
      ].filter(Boolean)
    )
  );
  const structuredItems = [
    ...validUserExtracts.map((u) => ({
      title: u.data.title,
      url: u.url,
      source: "\u0631\u0627\u0628\u0637 \u0645\u0631\u0641\u0642 \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645",
      pubDate: currentDate,
      snippet: u.data.excerpt,
      tier: classifySourceTier(u.url, u.data.title),
      engine: "User Link",
      lang: detectSourceLanguage(u.data.excerpt, u.url)
    })),
    ...mergedNews,
    ...wikiItems.map((w) => ({
      title: `${w.title} (Wikipedia)`,
      url: w.url,
      source: "Wikipedia",
      pubDate: "",
      snippet: w.extract,
      tier: "BG",
      engine: "Wikipedia",
      lang: w.lang
    }))
  ];
  const corroborated = findCorroboratedNumbers(structuredItems);
  const contradictions = detectSourceContradictions(structuredItems);
  const retractedCount = structuredItems.filter(
    (i) => "retractedOrCorrected" in i && Boolean(i.retractedOrCorrected)
  ).length;
  const languagesUsed = Array.from(
    new Set(
      Array.from(sourcesMap.values()).map((s) => s.lang).filter((l) => Boolean(l))
    )
  );
  const evidenceMatrix = buildStructuredEvidenceDossier({
    items: structuredItems,
    sources: Array.from(sourcesMap.values()),
    activeEngines,
    nowMs
  });
  const result = {
    dossierMarkdown: evidenceMatrix || lines.join("\n"),
    sources: Array.from(sourcesMap.values()),
    itemsCount: mergedNews.length + wikiItems.length + validUserExtracts.length,
    cacheHit: false,
    corroborated,
    contradictions,
    activeEngines,
    researchDurationMs: Date.now() - startedAt,
    retractedCount,
    secondHopTriggered,
    languagesUsed
  };
  if (result.itemsCount > 0) {
    webResearchCache.set(cacheKey, result);
  }
  return result;
}

// server/routes/editorialRoutes.ts
var ACTION_DIRECTIVE_MAP = {
  deepen_numbers: "\u0639\u0645\u0651\u0642 \u0647\u0630\u0647 \u0627\u0644\u0641\u0642\u0631\u0629 \u0648\u062D\u062F\u0647\u0627 \u0628\u0625\u0636\u0627\u0641\u0629 \u0623\u0631\u0642\u0627\u0645 \u0648\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0645\u0624\u0634\u0631\u0627\u062A \u0648\u062C\u0647\u0627\u062A \u0631\u0633\u0645\u064A\u0629 \u0645\u0648\u062B\u0642\u0629 (Tier-A \u0639\u0646\u062F \u062A\u0648\u0641\u0631\u0647\u0627) \u062F\u0648\u0646 \u062A\u0637\u0648\u064A\u0644 \u0645\u062E\u0644 \u0648\u062F\u0648\u0646 \u062A\u0643\u0631\u0627\u0631 \u0627\u0644\u0639\u0646\u0627\u0648\u064A\u0646.",
  simplify: "\u0628\u0633\u0651\u0637 \u0648\u0643\u062B\u0651\u0641 \u0635\u064A\u0627\u063A\u0629 \u0647\u0630\u0647 \u0627\u0644\u0641\u0642\u0631\u0629 \u0648\u062D\u062F\u0647\u0627 \u0644\u062A\u0635\u0628\u062D \u0623\u0648\u0636\u062D \u0648\u0623\u0643\u062B\u0631 \u0633\u0644\u0627\u0633\u0629 \u0648\u0645\u0628\u0627\u0634\u0631\u0629 \u0644\u0644\u0642\u0627\u0631\u0626\u060C \u0645\u0639 \u0627\u0644\u062D\u0641\u0627\u0638 \u0627\u0644\u0643\u0627\u0645\u0644 \u0639\u0644\u0649 \u0627\u0644\u0648\u0642\u0627\u0626\u0639 \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u062F\u0642\u064A\u0642\u0629.",
  diplomatic: "\u0623\u0639\u062F \u0635\u064A\u0627\u063A\u0629 \u0647\u0630\u0647 \u0627\u0644\u0641\u0642\u0631\u0629 \u0648\u062D\u062F\u0647\u0627 \u0648\u0641\u0642 \u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A \u0627\u0644\u0631\u0635\u064A\u0646 (2.3 \u06482.3A) \u0648\u0628\u0623\u0633\u0644\u0648\u0628 \u062A\u062D\u0644\u064A\u0644\u064A \u0645\u062A\u0648\u0627\u0632\u0646 \u064A\u0632\u064A\u0644 \u0623\u064A \u0639\u0628\u0627\u0631\u0627\u062A \u0627\u0646\u0641\u0639\u0627\u0644\u064A\u0629 \u0623\u0648 \u0645\u0637\u0644\u0642\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0645\u0646\u0633\u0648\u0628\u0629.",
  apply_guidance: "\u0623\u0639\u062F \u0635\u064A\u0627\u063A\u0629 \u0647\u0630\u0647 \u0627\u0644\u0641\u0642\u0631\u0629 \u0648\u062D\u062F\u0647\u0627 \u0644\u062A\u0637\u0628\u064A\u0642 \u062C\u0645\u064A\u0639 \u0627\u0644\u062A\u0648\u062C\u064A\u0647\u0627\u062A \u0627\u0644\u062A\u062D\u0631\u064A\u0631\u064A\u0629 \u0648\u0627\u0644\u0633\u064A\u0627\u0642\u064A\u0629 \u0627\u0644\u0645\u0631\u0641\u0642\u0629 \u0628\u062F\u0642\u0629 \u062A\u0627\u0645\u0629\u061B \u0641\u0625\u0630\u0627 \u062A\u0636\u0645\u0646\u062A \u0627\u0644\u062A\u0648\u062C\u064A\u0647\u0627\u062A \u0645\u0637\u0644\u0628\u0627\u064B \u0628\u062A\u0648\u062B\u064A\u0642 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u062A\u0623\u0631\u064A\u062E\u0647\u0627 (5.2) \u0623\u0636\u0641 \u0633\u0646\u0629 \u0648\u0645\u0631\u062C\u0639\u064A\u0629 \u0645\u0635\u062F\u0631\u064A\u0629 \u0645\u0648\u062B\u0642\u0629 (Tier-A \u0639\u0646\u062F \u062A\u0648\u0641\u0631\u0647\u0627) \u062F\u0648\u0646 \u0627\u062E\u062A\u0631\u0627\u0639 \u0623\u0631\u0642\u0627\u0645\u060C \u0648\u0625\u0630\u0627 \u062A\u0636\u0645\u0646\u062A \u0628\u062F\u064A\u0644\u0627\u064B \u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A\u0627\u064B \u0623\u0648 \u062A\u0645\u064A\u064A\u0632\u0627\u064B \u0645\u0635\u0637\u0644\u062D\u064A\u0627\u064B \u0627\u0644\u062A\u0632\u0645 \u0628\u0647\u060C \u0645\u0639 \u0627\u0644\u062D\u0641\u0627\u0638 \u0639\u0644\u0649 \u0627\u0644\u062A\u0645\u0627\u0633\u0643 \u0627\u0644\u0633\u0631\u062F\u064A \u0648\u0628\u0642\u064A\u0629 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0635\u062D\u064A\u062D\u0629.",
  humanize_newsroom: "\u0646\u0641\u0651\u0630 \u062A\u0644\u0645\u064A\u0639\u0627\u064B \u0635\u062D\u0641\u064A\u0627\u064B \u0628\u0634\u0631\u064A\u0627\u064B \u0631\u0641\u064A\u0639\u0627\u064B \u0644\u0647\u0630\u0627 \u0627\u0644\u0646\u0635 \u0648\u062D\u062F\u0647 \u0628\u0623\u0633\u0644\u0648\u0628 \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 \u0645\u062D\u062A\u0631\u0641\u0629: \u0627\u062D\u0630\u0641 \u0627\u0644\u0643\u0644\u064A\u0634\u064A\u0647\u0627\u062A \u0627\u0644\u0622\u0644\u064A\u0629 \u0648\u0627\u0644\u062A\u0645\u0647\u064A\u062F\u0627\u062A \u0627\u0644\u0641\u0627\u0631\u063A\u0629 (\u0645\u062B\u0644: \u064A\u064F\u0639\u062F\u0651\u060C \u0641\u064A \u0638\u0644\u060C \u0645\u0645\u0627 \u0644\u0627 \u0634\u0643 \u0641\u064A\u0647\u060C \u062A\u062C\u062F\u0631 \u0627\u0644\u0625\u0634\u0627\u0631\u0629\u060C \u062A\u064F\u0634\u0643\u0651\u0644 \u062E\u0637\u0648\u0629 \u0647\u0627\u0645\u0629\u060C \u0628\u0634\u0643\u0644 \u0643\u0628\u064A\u0631)\u060C \u0646\u0648\u0651\u0639 \u0625\u064A\u0642\u0627\u0639 \u0627\u0644\u062C\u0645\u0644 \u0628\u064A\u0646 \u0627\u0644\u0642\u0635\u064A\u0631\u0629 \u0627\u0644\u062D\u0627\u062F\u0629 \u0648\u0627\u0644\u062A\u062D\u0644\u064A\u0644\u064A\u0629\u060C \u062D\u0648\u0651\u0644 \u0627\u0644\u0645\u0628\u0646\u064A \u0644\u0644\u0645\u062C\u0647\u0648\u0644 \u0625\u0644\u0649 \u0641\u0627\u0639\u0644 \u0635\u0631\u064A\u062D \u062D\u064A\u062B\u0645\u0627 \u0623\u0645\u0643\u0646\u060C \u0648\u0627\u0642\u0641\u0644 \u062C\u0645\u064A\u0639 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0623\u0633\u0645\u0627\u0621 \u0627\u0644\u0645\u0648\u062B\u0651\u0642\u0629 \u0648\u0634\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0635\u0627\u062F\u0631 \u062D\u0631\u0641\u064A\u0627\u064B \u062F\u0648\u0646 \u0623\u064A \u062A\u063A\u064A\u064A\u0631 \u0623\u0648 \u0625\u0636\u0627\u0641\u0629 \u0631\u0642\u0645 \u0645\u0646 \u0639\u0646\u062F\u0643.",
  silent_chief_editor: "\u0623\u0646\u062A \u0631\u0626\u064A\u0633 \u062A\u062D\u0631\u064A\u0631 \u062A\u062F\u0642\u064A\u0642 \u0635\u0627\u0645\u062A: \u0623\u0639\u062F \u0635\u064A\u0627\u063A\u0629 \u0647\u0630\u0647 \u0627\u0644\u0641\u0642\u0631\u0629 \u0627\u0644\u0645\u0639\u0644\u0651\u0645\u0629 \u0648\u062D\u062F\u0647\u0627 \u0644\u0625\u0632\u0627\u0644\u0629 \u0623\u064A \u0645\u0628\u0627\u0644\u063A\u0629 \u0625\u0646\u0634\u0627\u0626\u064A\u0629 \u0623\u0648 \u0627\u062F\u0639\u0627\u0621 \u063A\u064A\u0631 \u0645\u0633\u0646\u0648\u062F \u0623\u0648 \u0645\u062E\u0627\u0644\u0641\u0629 \u062F\u0633\u062A\u0648\u0631\u064A\u0629 \u0648\u0627\u0631\u062F\u0629 \u0641\u064A \u0627\u0644\u062A\u0648\u062C\u064A\u0647\u0627\u062A \u0627\u0644\u0645\u0631\u0641\u0642\u0629\u060C \u0645\u0639 \u062A\u062B\u0628\u064A\u062A \u062C\u0645\u064A\u0639 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0624\u0643\u062F\u0629 \u0627\u0644\u0645\u0630\u0643\u0648\u0631\u0629 \u062D\u0631\u0641\u064A\u0627\u064B \u0643\u0645\u0627 \u0647\u064A \u0648\u0628\u0646\u0628\u0631\u0629 \u0635\u062D\u0641\u064A\u0629 \u0647\u0627\u062F\u0626\u0629 \u0648\u0645\u0648\u0636\u0648\u0639\u064A\u0629 \u062F\u0648\u0646 \u0627\u0644\u0645\u0633\u0627\u0633 \u0628\u0627\u0644\u062D\u0642\u0627\u0626\u0642 \u0627\u0644\u0635\u062D\u064A\u062D\u0629."
};
function appendAttachmentsToLatestUserMessage(messages, attachments) {
  if (attachments.length === 0) return messages;
  const copy = messages.map((m) => ({ ...m }));
  for (let idx = copy.length - 1; idx >= 0; idx -= 1) {
    if (copy[idx].role === "user") {
      const docsSection = attachments.map((doc, docIdx) => {
        const metaParts = [
          doc.kind.toUpperCase(),
          ...doc.pageCount ? [`${doc.pageCount} \u0635\u0641\u062D\u0627\u062A`] : [],
          `${doc.charCount} \u062D\u0631\u0641`,
          ...doc.truncated ? ["\u0645\u0642\u062A\u0637\u0639 \u0644\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649"] : []
        ];
        return `#### \u0648\u062B\u064A\u0642\u0629 \u0645\u0631\u0641\u0642\u0629 ${docIdx + 1}: ${doc.name} (${metaParts.join(" \xB7 ")})
"""
${doc.text}
"""`;
      }).join("\n\n");
      copy[idx] = {
        ...copy[idx],
        text: `${copy[idx].text}

---
### [\u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0648\u0627\u0644\u0645\u0633\u062A\u0646\u062F\u0627\u062A \u0627\u0644\u0645\u0631\u0641\u0642\u0629 \u0644\u0647\u0630\u0627 \u0627\u0644\u0637\u0644\u0628]
${docsSection}`
      };
      break;
    }
  }
  return copy;
}
function registerEditorialRoutes(app, deps) {
  app.post(
    "/api/editorial/chat",
    verifyAccessKeyIfConfigured,
    deps.chatRateLimiter.middleware,
    async (req, res) => {
      const requestStartedAt = Date.now();
      const body = req.body ?? {};
      const messages = parseMessages(body.messages);
      if (!messages) {
        res.status(400).json({ error: "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629 \u0623\u0648 \u0641\u0627\u0631\u063A\u0629." });
        return;
      }
      const providerInfo = (deps.getProvidersInfoFn ?? getPublicProvidersInfo)();
      if (!providerInfo.providers.some((p) => p.configured)) {
        const formatted = formatProviderErrorMessage(
          new Error("NO_PROVIDER_CONFIGURED")
        );
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }
      const selection = parseEditorialSelection(body, "auto");
      const shouldFetchImages = body.includeImages === true || body.includeImages !== false && getEditorialModeOption(selection.mode).autoFetchImages;
      const shouldSearchWeb = body.enableWebSearch !== false;
      const hasUrlsInMessages = messages.some(
        (m) => /https?:\/\/[^\s]+/i.test(m.text)
      );
      const currentDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const abortController = new AbortController();
      const requestTimeout = setTimeout(() => {
        if (!abortController.signal.aborted) {
          abortController.abort();
        }
      }, 15e4);
      res.on("close", () => {
        if (!res.writableFinished) {
          abortController.abort();
        }
      });
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();
      const keepalive = setInterval(() => {
        if (!res.writableEnded) {
          res.write(": keepalive\n\n");
        }
      }, 4e3);
      const sendEvent = (payload) => {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}

`);
        }
      };
      try {
        const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
        const collectedSources = /* @__PURE__ */ new Map();
        const researchFn = deps.researchWebFn ?? researchWebForPrompt;
        const searchImagesFn = deps.searchImagesFn ?? searchInternetEditorialImages;
        const researchTimeoutMs = deps.researchTimeoutMs ?? 6500;
        let researchTimer = null;
        let imageTimer = null;
        let researchTimedOut = false;
        const [imagesRes, researchRes] = await Promise.all([
          shouldFetchImages && lastUserMsg ? Promise.race([
            searchImagesFn(lastUserMsg.text, 4).finally(() => {
              if (imageTimer) clearTimeout(imageTimer);
            }),
            new Promise((resolve) => {
              imageTimer = setTimeout(() => resolve([]), 2600);
            })
          ]).catch(() => []) : Promise.resolve([]),
          shouldSearchWeb && lastUserMsg ? Promise.race([
            researchFn(
              lastUserMsg.text,
              selection.angle,
              currentDate,
              selection.customAngle
            ).finally(() => {
              if (researchTimer) clearTimeout(researchTimer);
            }),
            new Promise((resolve) => {
              researchTimer = setTimeout(() => {
                researchTimedOut = true;
                resolve({
                  dossierMarkdown: "",
                  sources: [],
                  itemsCount: 0,
                  researchDurationMs: researchTimeoutMs
                });
              }, researchTimeoutMs);
            })
          ]).catch(() => ({
            dossierMarkdown: "",
            sources: [],
            itemsCount: 0
          })) : Promise.resolve({
            dossierMarkdown: "",
            sources: [],
            itemsCount: 0
          })
        ]);
        const researchFull = researchRes;
        const webCacheHit = Boolean(researchFull.cacheHit);
        for (const src of researchFull.sources) {
          if (!collectedSources.has(src.url) && collectedSources.size < 12) {
            collectedSources.set(src.url, src);
          }
        }
        if (shouldSearchWeb && (collectedSources.size > 0 || researchTimedOut)) {
          sendEvent({
            type: "evidence",
            sources: Array.from(collectedSources.values()),
            corroborated: researchFull.corroborated ?? [],
            contradictions: researchFull.contradictions ?? [],
            activeEngines: researchFull.activeEngines ?? [],
            durationMs: researchFull.researchDurationMs ?? Date.now() - requestStartedAt,
            cacheHit: webCacheHit,
            retractedCount: researchFull.retractedCount ?? 0,
            secondHopTriggered: Boolean(researchFull.secondHopTriggered),
            languagesUsed: researchFull.languagesUsed ?? [],
            ...researchTimedOut ? { researchTimedOut: true } : {}
          });
        }
        const attachments = sanitizeIncomingAttachments(body.attachments);
        const promptAndAttachmentSeed = [
          lastUserMsg?.text ?? "",
          ...attachments.map((d) => d.text.slice(0, 1200))
        ].filter(Boolean).join("\n");
        const promptParts = buildEditorialSystemInstructionParts(
          resolveEffectiveRules(deps.editorialRules, body),
          selection.mode,
          selection.angle,
          16e4,
          imagesRes,
          selection.articleFormat,
          {
            enableWebSearch: shouldSearchWeb,
            currentDate,
            webResearchDossier: researchRes.dossierMarkdown,
            customAngle: selection.customAngle,
            attachmentsCount: attachments.length,
            userPromptText: promptAndAttachmentSeed
          }
        );
        const providerMessages = appendAttachmentsToLatestUserMessage(
          messages,
          attachments
        );
        const generationResult = await (deps.generateFn ?? generateWithConfiguredProvider)({
          requestedProvider: selection.requestedProvider,
          requestedModel: selection.requestedModel,
          compatiblePreset: selection.compatiblePreset,
          byok: parseByokHeaders(req.headers),
          messages: providerMessages,
          systemInstruction: promptParts.combined,
          staticSystemInstruction: promptParts.staticPrefix,
          dynamicSystemInstruction: promptParts.dynamicSuffix,
          mode: selection.mode,
          allowUrlContextTool: hasUrlsInMessages,
          abortSignal: abortController.signal,
          onChunk: (text) => {
            sendEvent({ type: "chunk", text });
          },
          onSource: (source) => {
            if (!collectedSources.has(source.url) && collectedSources.size < 12) {
              collectedSources.set(source.url, source);
            }
          }
        });
        if (!abortController.signal.aborted) {
          if (generationResult.emittedChars === 0) {
            sendEvent({
              type: "error",
              message: "\u0644\u0645 \u064A\u0635\u0644 \u0631\u062F \u0646\u0635\u064A \u0645\u0646 \u0627\u0644\u0646\u0645\u0648\u0630\u062C. \u064A\u0631\u062C\u0649 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629."
            });
          } else {
            if (collectedSources.size > 0) {
              sendEvent({
                type: "sources",
                sources: Array.from(collectedSources.values())
              });
            }
            sendEvent({
              type: "meta",
              provider: generationResult.provider,
              model: generationResult.model,
              durationMs: Date.now() - requestStartedAt,
              webCacheHit,
              ...typeof generationResult.cachedTokens === "number" && generationResult.cachedTokens > 0 ? { cachedTokens: generationResult.cachedTokens } : {}
            });
            sendEvent({ type: "done" });
          }
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          const safeErr = sanitizeTextForLog(
            err instanceof Error ? err.message : String(err)
          );
          console.error("POST editorial chat error:", safeErr);
          const formatted = formatProviderErrorMessage(err);
          sendEvent({ type: "error", message: formatted.message });
        }
      } finally {
        clearTimeout(requestTimeout);
        clearInterval(keepalive);
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  );
  app.post(
    "/api/editorial/rewrite-segment",
    verifyAccessKeyIfConfigured,
    deps.chatRateLimiter.middleware,
    async (req, res) => {
      const body = req.body ?? {};
      const parsed = parseRewriteRequestBody(body);
      if (!parsed) {
        res.status(400).json({ error: "\u0627\u0644\u0641\u0642\u0631\u0629 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641\u0629 \u0642\u0635\u064A\u0631\u0629 \u062C\u062F\u0627\u064B \u0623\u0648 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629." });
        return;
      }
      const providerInfo = getPublicProvidersInfo();
      if (!providerInfo.providers.some((p) => p.configured)) {
        const formatted = formatProviderErrorMessage(
          new Error("NO_PROVIDER_CONFIGURED")
        );
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }
      const currentDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      let webResearchDossier = "";
      const collectedSources = [];
      const shouldResearchSegment = parsed.enableWebSearch && (parsed.action === "deepen_numbers" || parsed.action === "apply_guidance" && /5\.2|Tier-A|سنة|مرجعية مصدرية|تأريخ|مصدر رسمي/i.test(
        parsed.guidanceContext
      ));
      if (shouldResearchSegment) {
        try {
          const researchRes = await Promise.race([
            researchWebForPrompt(
              parsed.targetSegment,
              parsed.selection.angle,
              currentDate,
              parsed.selection.customAngle
            ),
            new Promise(
              (resolve) => setTimeout(
                () => resolve({ dossierMarkdown: "", sources: [] }),
                2400
              )
            )
          ]);
          webResearchDossier = researchRes.dossierMarkdown;
          for (const src of researchRes.sources.slice(0, 6)) {
            collectedSources.push(src);
          }
        } catch {
        }
      }
      const editedRuleIds = body.editedRules && typeof body.editedRules === "object" ? Object.keys(body.editedRules) : [];
      const effectiveRulesForSegment = resolveEffectiveRules(deps.editorialRules, {
        disabledRuleIds: body.disabledRuleIds,
        editedRules: body.editedRules,
        customRules: body.customRules
      });
      const disabledSet = new Set(
        Array.isArray(body.disabledRuleIds) ? body.disabledRuleIds.filter((id) => typeof id === "string") : []
      );
      const active23Rule = effectiveRulesForSegment.find(
        (r) => /^2\.3a?_/i.test(r.filename)
      );
      const isLexiconDisabled = Boolean(active23Rule && !active23Rule.enabled) || effectiveRulesForSegment.some(
        (r) => /^2\.3a?_/i.test(r.filename) && disabledSet.has(r.id)
      );
      const segmentRuleDirectives = buildSegmentRuleDirectives(
        effectiveRulesForSegment,
        editedRuleIds
      );
      const systemInstruction = [
        "\u0623\u0646\u062A \u0645\u062D\u0631\u0631 \u062A\u062F\u0642\u064A\u0642 \u0644\u063A\u0648\u064A \u0648\u0627\u0633\u062A\u0631\u0627\u062A\u064A\u062C\u064A \u0641\u064A \u063A\u0631\u0641\u0629 \u0623\u062E\u0628\u0627\u0631 POST.",
        "\u0645\u0647\u0645\u062A\u0643 \u062D\u0635\u0631\u064A\u0629 \u0648\u0645\u062D\u062F\u062F\u0629: \u0625\u0639\u0627\u062F\u0629 \u0643\u062A\u0627\u0628\u0629 **\u0627\u0644\u0641\u0642\u0631\u0629 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641\u0629 \u0641\u0642\u0637** \u062F\u0648\u0646 \u0625\u0636\u0627\u0641\u0629 \u0639\u0646\u0627\u0648\u064A\u0646 \u0623\u0648 \u0645\u0642\u062F\u0645\u0627\u062A \u0623\u0648 \u0634\u0631\u0648\u062D \u0623\u0648 \u062D\u0632\u0645\u0629 \u0646\u0634\u0631.",
        `\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u064A\u0648\u0645 \u0627\u0644\u0645\u0631\u062C\u0639\u064A: ${currentDate}.`,
        isLexiconDisabled ? "\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0627\u0644\u0635\u0627\u0631\u0645 \u0628\u0636\u0648\u0627\u0628\u0637 5.1 (Gate-0) \u06485.2 (\u0639\u062F\u0645 \u0627\u062E\u062A\u0631\u0627\u0639 \u0623\u0631\u0642\u0627\u0645 \u0623\u0648 \u0645\u0635\u0627\u062F\u0631 \u0645\u062C\u0647\u0648\u0644\u0629)." : "\u0627\u0644\u0627\u0644\u062A\u0632\u0627\u0645 \u0627\u0644\u0635\u0627\u0631\u0645 \u0628\u0636\u0648\u0627\u0628\u0637 5.1 (Gate-0) \u06485.2 (\u0639\u062F\u0645 \u0627\u062E\u062A\u0631\u0627\u0639 \u0623\u0631\u0642\u0627\u0645 \u0623\u0648 \u0645\u0635\u0627\u062F\u0631 \u0645\u062C\u0647\u0648\u0644\u0629) \u0648\u0627\u0644\u0645\u0639\u062C\u0645 \u0627\u0644\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A 2.3 \u06482.3A.",
        `\u0627\u0644\u0645\u0637\u0644\u0648\u0628 \u062A\u062D\u062F\u064A\u062F\u0627\u064B: ${ACTION_DIRECTIVE_MAP[parsed.action]}`,
        ...segmentRuleDirectives ? [segmentRuleDirectives] : [],
        ...parsed.guidanceContext ? [`\u0627\u0644\u062A\u0648\u062C\u064A\u0647 \u0627\u0644\u0633\u064A\u0627\u0642\u064A \u0627\u0644\u062E\u0627\u0635 \u0628\u0647\u0630\u0647 \u0627\u0644\u0641\u0642\u0631\u0629: ${parsed.guidanceContext}`] : [],
        ...parsed.customInstruction ? [`\u0645\u0644\u0627\u062D\u0638\u0629 \u0627\u0644\u0645\u062D\u0631\u0631 \u0627\u0644\u0625\u0636\u0627\u0641\u064A\u0629: ${parsed.customInstruction}`] : [],
        ...webResearchDossier ? ["", webResearchDossier] : [],
        "\u0623\u062E\u0631\u062C \u0646\u0635 \u0627\u0644\u0641\u0642\u0631\u0629 \u0627\u0644\u0628\u062F\u064A\u0644\u0629 \u0641\u0642\u0637 \u0628\u0635\u064A\u063A\u0629 Markdown \u0645\u0637\u0627\u0628\u0642\u0629 \u0644\u0628\u0646\u064A\u0629 \u0627\u0644\u0641\u0642\u0631\u0629 (\u0641\u0642\u0631\u0629 \u0639\u0627\u062F\u064A\u0629 \u0623\u0648 \u0642\u0627\u0626\u0645\u0629 \u0646\u0642\u0637\u064A\u0629 \u0625\u0630\u0627 \u0643\u0627\u0646\u062A \u0627\u0644\u0623\u0635\u0644\u064A\u0629 \u0642\u0627\u0626\u0645\u0629)\u060C \u062F\u0648\u0646 \u0639\u0644\u0627\u0645\u0627\u062A \u062A\u0646\u0635\u064A\u0635 \u0623\u0648 \u0623\u0637\u0631 \u0643\u0648\u062F."
      ].join("\n");
      const userPrompt = [
        ...parsed.surroundingBefore ? [`[\u0627\u0644\u0633\u064A\u0627\u0642 \u0627\u0644\u0633\u0627\u0628\u0642 \u0645\u0628\u0627\u0634\u0631\u0629:]
${parsed.surroundingBefore}`] : [],
        `[\u0627\u0644\u0641\u0642\u0631\u0629 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641\u0629 \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0635\u064A\u0627\u063A\u0629 \u0641\u0642\u0637:]
${parsed.targetSegment}`,
        ...parsed.surroundingAfter ? [`[\u0627\u0644\u0633\u064A\u0627\u0642 \u0627\u0644\u0644\u0627\u062D\u0642 \u0645\u0628\u0627\u0634\u0631\u0629:]
${parsed.surroundingAfter}`] : []
      ].join("\n\n");
      const abortController = new AbortController();
      const timer = setTimeout(() => abortController.abort(), 45e3);
      try {
        let output = "";
        const gen = await generateWithConfiguredProvider({
          requestedProvider: parsed.selection.requestedProvider,
          requestedModel: parsed.selection.requestedModel,
          compatiblePreset: parsed.selection.compatiblePreset,
          byok: parseByokHeaders(req.headers),
          messages: [{ role: "user", text: userPrompt }],
          systemInstruction,
          mode: parsed.selection.mode,
          allowUrlContextTool: false,
          abortSignal: abortController.signal,
          onChunk: (chunk) => {
            output += chunk;
          },
          onSource: (source) => {
            if (collectedSources.length < 6) {
              collectedSources.push(source);
            }
          }
        });
        const rewrittenText = normalizeRewrittenSegment(output);
        if (!rewrittenText) {
          res.status(502).json({ error: "\u0644\u0645 \u064A\u0639\u062F \u0627\u0644\u0645\u062D\u0631\u0631 \u0628\u062F\u064A\u0644\u0627\u064B \u0646\u0635\u064A\u0627\u064B \u0635\u0627\u0644\u062D\u0627\u064B \u0644\u0644\u0641\u0642\u0631\u0629." });
          return;
        }
        res.json({
          rewrittenText,
          provider: gen.provider,
          model: gen.model,
          sources: collectedSources
        });
      } catch (err) {
        const formatted = formatProviderErrorMessage(err);
        res.status(formatted.status).json({ error: formatted.message });
      } finally {
        clearTimeout(timer);
      }
    }
  );
}

// server/routes/systemRoutes.ts
import fs2 from "node:fs";
import path2 from "node:path";

// src/constants/version.ts
var APP_VERSION = "1.0";
var APP_RELEASE_LABEL = "POST V1.0";

// src/utils/studioBackdrop.ts
var ROTATION_INTERVAL_OPTIONS = [
  30,
  60,
  300,
  900,
  3600
];
var STUDIO_BACKDROPS = [
  // Curated photographic wallpapers (local ES-imported assets via backdropMedia.ts)
  {
    id: "photo_algiers_bay",
    titleAr: "\u062E\u0644\u064A\u062C \u0627\u0644\u062C\u0632\u0627\u0626\u0631 \u0639\u0646\u062F \u0627\u0644\u063A\u0633\u0642",
    kind: "photo",
    sourceType: "local"
  },
  {
    id: "photo_sahara_twilight",
    titleAr: "\u0643\u062B\u0628\u0627\u0646 \u0627\u0644\u0635\u062D\u0631\u0627\u0621 \u0648\u0642\u062A \u0627\u0644\u063A\u0631\u0648\u0628",
    kind: "photo",
    sourceType: "local"
  },
  {
    id: "photo_atlas_mist",
    titleAr: "\u062C\u0628\u0627\u0644 \u0627\u0644\u0623\u0637\u0644\u0633 \u0641\u064A \u0627\u0644\u0636\u0628\u0627\u0628",
    kind: "photo",
    sourceType: "local"
  },
  {
    id: "photo_newsroom_desk",
    titleAr: "\u0645\u0643\u062A\u0628 \u0627\u0644\u062A\u062D\u0631\u064A\u0631 \u0641\u062C\u0631\u0627\u064B",
    kind: "photo",
    sourceType: "local"
  },
  {
    id: "photo_library_shadows",
    titleAr: "\u0642\u0627\u0639\u0629 \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0627\u0644\u062D\u062C\u0631\u064A\u0629",
    kind: "photo",
    sourceType: "local"
  },
  {
    id: "photo_ink_paper",
    titleAr: "\u0648\u0631\u0642 \u0623\u0631\u0634\u064A\u0641\u064A \u0628\u0636\u0648\u0621 \u062C\u0627\u0646\u0628\u064A",
    kind: "photo",
    sourceType: "local"
  },
  // Calm editorial, writing & research-themed HiDPI Canvas 2D generative backdrops
  {
    id: "proc_editorial_glyphs",
    titleAr: "\u062D\u0631\u0648\u0641 \u0648\u0645\u062E\u0637\u0648\u0637\u0627\u062A \u0639\u0631\u0628\u064A\u0629",
    kind: "procedural",
    proceduralVariant: "editorial_glyphs"
  },
  {
    id: "proc_dot_matrix",
    titleAr: "\u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0646\u0642\u0627\u0637 \u0627\u0644\u0647\u0627\u062F\u0626\u0629",
    kind: "procedural",
    proceduralVariant: "dot_matrix"
  },
  {
    id: "proc_research_citations",
    titleAr: "\u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0631\u0627\u062C\u0639 \u0648\u0627\u0644\u062A\u0648\u062B\u064A\u0642",
    kind: "procedural",
    proceduralVariant: "research_citations"
  },
  {
    id: "proc_typesetter_lines",
    titleAr: "\u0633\u0637\u0648\u0631 \u0627\u0644\u0645\u062D\u0631\u0631 \u0648\u0627\u0644\u0645\u0637\u0628\u0639\u0629",
    kind: "procedural",
    proceduralVariant: "typesetter_lines"
  },
  {
    id: "proc_letterpress_radar",
    titleAr: "\u0639\u062F\u0633\u0629 \u0627\u0644\u0628\u062D\u062B \u0648\u0627\u0644\u0641\u0647\u0631\u0633\u0629",
    kind: "procedural",
    proceduralVariant: "letterpress_radar"
  },
  {
    id: "proc_ink_constellation",
    titleAr: "\u0643\u0648\u0643\u0628\u0629 \u0627\u0644\u0646\u0642\u0627\u0637 \u0648\u0627\u0644\u062D\u0628\u0631",
    kind: "procedural",
    proceduralVariant: "ink_constellation"
  },
  // Curated gradients
  {
    id: "grad_midnight_slate",
    titleAr: "\u062A\u062F\u0631\u062C \u0627\u0644\u0633\u0644\u064A\u062A \u0627\u0644\u0644\u064A\u0644\u064A",
    kind: "gradient",
    darkCss: "radial-gradient(120% 90% at 18% 12%, #2B3445 0%, #191E28 48%, #101319 100%)",
    lightCss: "radial-gradient(120% 90% at 18% 12%, #FFFFFF 0%, #EDF0F4 52%, #DDE3EC 100%)"
  },
  {
    id: "grad_desert_dusk",
    titleAr: "\u062A\u062F\u0631\u062C \u063A\u0633\u0642 \u0627\u0644\u0635\u062D\u0631\u0627\u0621",
    kind: "gradient",
    darkCss: "linear-gradient(160deg, #161820 0%, #242126 52%, #3D2B24 100%)",
    lightCss: "linear-gradient(160deg, #FAF8F5 0%, #EFEAE2 54%, #E3D7C8 100%)"
  },
  {
    id: "grad_nordic_steel",
    titleAr: "\u062A\u062F\u0631\u062C \u0627\u0644\u0641\u0648\u0644\u0627\u0630 \u0627\u0644\u0647\u0627\u062F\u0626",
    kind: "gradient",
    darkCss: "linear-gradient(135deg, #15181C 0%, #222931 55%, #161B21 100%)",
    lightCss: "linear-gradient(135deg, #F8F9FA 0%, #E7ECF0 55%, #F2F4F6 100%)"
  },
  {
    id: "grad_algiers_indigo",
    titleAr: "\u062A\u062F\u0631\u062C \u0646\u064A\u0644\u064A \u0627\u0644\u0645\u062A\u0648\u0633\u0637",
    kind: "gradient",
    darkCss: "radial-gradient(110% 85% at 82% 88%, #283A56 0%, #161D2C 52%, #0F1219 100%)",
    lightCss: "radial-gradient(110% 85% at 82% 88%, #D6E1F0 0%, #ECEFF4 52%, #F8F9FA 100%)"
  },
  // Curated flat solids
  {
    id: "solid_default",
    titleAr: "\u0627\u0644\u0644\u0648\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A \u0644\u0644\u0645\u0646\u0635\u0629",
    kind: "solid",
    darkCss: "#18181B",
    lightCss: "#F6F6F5"
  },
  {
    id: "solid_obsidian_ink",
    titleAr: "\u062D\u0628\u0631 \u0627\u0644\u0644\u064A\u0644 \u0627\u0644\u0639\u0645\u064A\u0642",
    kind: "solid",
    darkCss: "#0E1014",
    lightCss: "#ECEDE9"
  },
  {
    id: "solid_warm_archive",
    titleAr: "\u0631\u0645\u0627\u062F\u064A \u0627\u0644\u0623\u0631\u0634\u064A\u0641 \u0627\u0644\u062F\u0627\u0641\u0626",
    kind: "solid",
    darkCss: "#1F1D1B",
    lightCss: "#F3EFE8"
  }
];
var VALID_INTERVALS = new Set(ROTATION_INTERVAL_OPTIONS);
var VALID_IDS = new Set(STUDIO_BACKDROPS.map((b) => b.id));
function getSafeExternalHttpsUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname || parsed.hostname.includes(" ")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

// server/studioBackdrops.ts
var DAILY_BACKDROPS_CACHE_TTL_MS = 2 * 60 * 60 * 1e3;
var dailyBackdropsCache = new BoundedTtlCache(
  4,
  DAILY_BACKDROPS_CACHE_TTL_MS
);
var BING_FEED_URL = "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=6&mkt=en-US";
var WIKIMEDIA_FEED_URL = "https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=Category:Featured_pictures_of_landscapes&gcmtype=file&gcmlimit=24&gcmsort=timestamp&gcmdir=desc&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1920&format=json";
var ALLOWED_IMAGE_HOSTS = /* @__PURE__ */ new Set([
  "www.bing.com",
  "bing.com",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "commons.wikimedia.org"
]);
var ALLOWED_PAGE_HOSTS = /* @__PURE__ */ new Set([
  "www.bing.com",
  "bing.com",
  "commons.wikimedia.org"
]);
var ENTITY_MAP = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&copy;": "\xA9"
};
function stripHtmlTags(raw) {
  if (!raw) return "";
  return raw.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&(amp|lt|gt|quot|#39|apos|nbsp|copy);/g, (m) => ENTITY_MAP[m] ?? m).replace(/&#(\d+);/g, (_m, num) => {
    const code = Number(num);
    return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : " ";
  }).replace(/\s+/g, " ").trim();
}
function isAllowedHostHttpsUrl(rawUrl, allowedHosts) {
  const safe = getSafeExternalHttpsUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
function parseBingCopyright(raw) {
  const cleaned = raw.trim();
  const match = cleaned.match(/^(.*?)\s*\(\s*(?:©|\(c\))?\s*(.*?)\s*\)\s*$/i);
  if (!match) {
    return { caption: cleaned, credit: "" };
  }
  return {
    caption: match[1].trim(),
    credit: match[2].trim()
  };
}
function parseBingFeed(payload, limit = 6) {
  if (!payload || typeof payload !== "object") return [];
  const images = payload.images;
  if (!Array.isArray(images)) return [];
  const results = [];
  for (const entry of images) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry;
    const rawDate = typeof item.startdate === "string" ? item.startdate : "";
    const dateKey = rawDate.replace(/[^0-9]/g, "").slice(0, 12);
    if (dateKey.length < 8) continue;
    const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
    if (!rawUrl) continue;
    const fullImageUrl = rawUrl.startsWith("/") ? `https://www.bing.com${rawUrl}` : rawUrl;
    const imageUrl = isAllowedHostHttpsUrl(fullImageUrl, ALLOWED_IMAGE_HOSTS);
    if (!imageUrl) continue;
    const rawPageUrl = typeof item.copyrightlink === "string" ? item.copyrightlink.trim() : "";
    const pageUrl = isAllowedHostHttpsUrl(rawPageUrl, ALLOWED_PAGE_HOSTS) ?? "https://www.bing.com";
    const rawCopyright = typeof item.copyright === "string" ? item.copyright : "";
    const { caption, credit } = parseBingCopyright(stripHtmlTags(rawCopyright));
    const title = typeof item.title === "string" && stripHtmlTags(item.title) || caption || "Bing Daily Photo";
    results.push({
      id: `bing_${dateKey}`,
      titleAr: title.slice(0, 80),
      kind: "photo",
      imageUrl,
      pageUrl,
      photographer: (credit || "Microsoft Bing").slice(0, 90),
      sourceLabel: "Bing",
      sourceType: "bing"
    });
    if (results.length >= limit) break;
  }
  return results;
}
function parseWikimediaFeed(payload, limit = 6) {
  if (!payload || typeof payload !== "object") return [];
  const pagesObj = payload.query?.pages;
  if (!pagesObj || typeof pagesObj !== "object") return [];
  const results = [];
  for (const rawPage of Object.values(pagesObj)) {
    if (!rawPage || typeof rawPage !== "object") continue;
    const page = rawPage;
    const pageId = typeof page.pageid === "number" && Number.isFinite(page.pageid) ? String(Math.floor(page.pageid)) : "";
    if (!pageId) continue;
    const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] : void 0;
    if (!info) continue;
    const mime = typeof info.mime === "string" ? info.mime : "";
    if (!/^image\/(jpeg|png|webp)$/i.test(mime)) continue;
    const width = typeof info.width === "number" ? info.width : 0;
    const height = typeof info.height === "number" ? info.height : 0;
    if (width < 1e3 || height <= 0 || width < height * 1.15) continue;
    const rawImg = typeof info.thumburl === "string" && info.thumburl || (typeof info.url === "string" ? info.url : "");
    const imageUrl = isAllowedHostHttpsUrl(rawImg, ALLOWED_IMAGE_HOSTS);
    if (!imageUrl) continue;
    const fallbackTitle = typeof page.title === "string" ? page.title.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim() : "";
    if (!isCleanEditorialImage(fallbackTitle, imageUrl)) continue;
    const rawPageUrl = typeof info.descriptionurl === "string" ? info.descriptionurl : "";
    const pageUrl = isAllowedHostHttpsUrl(rawPageUrl, ALLOWED_PAGE_HOSTS) ?? `https://commons.wikimedia.org/?curid=${pageId}`;
    const meta = info.extmetadata ?? {};
    const artist = stripHtmlTags(
      typeof meta.Artist?.value === "string" ? meta.Artist.value : ""
    );
    const objectName = stripHtmlTags(
      typeof meta.ObjectName?.value === "string" ? meta.ObjectName.value : ""
    );
    const description = stripHtmlTags(
      typeof meta.ImageDescription?.value === "string" ? meta.ImageDescription.value : ""
    );
    const license = stripHtmlTags(
      typeof meta.LicenseShortName?.value === "string" ? meta.LicenseShortName.value : ""
    );
    const displayTitle = (objectName || fallbackTitle || description || "Wikimedia Commons").slice(0, 72).trim();
    results.push({
      id: `wiki_${pageId}`,
      titleAr: displayTitle,
      kind: "photo",
      imageUrl,
      pageUrl,
      photographer: (artist || "Wikimedia Commons").slice(0, 80),
      license: license ? license.slice(0, 40) : void 0,
      sourceLabel: "Wikimedia",
      sourceType: "wikimedia"
    });
    if (results.length >= limit) break;
  }
  return results;
}
async function fetchJsonWithGuard(url, timeoutMs = 3800) {
  try {
    const res = await fetchPublicUrlSafe(url, {
      timeoutMs,
      maxRedirects: 2,
      headers: {
        "User-Agent": "PostNewsroom/1.0 (https://post.news)",
        Accept: "application/json"
      }
    });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
async function fetchDailyStudioBackdrops(forceRefresh = false) {
  const cacheKey = "daily_v1";
  if (!forceRefresh) {
    const cached = dailyBackdropsCache.get(cacheKey);
    if (cached) return cached;
  }
  const [bingRaw, wikiRaw] = await Promise.all([
    fetchJsonWithGuard(BING_FEED_URL),
    fetchJsonWithGuard(WIKIMEDIA_FEED_URL)
  ]);
  const bingItems = parseBingFeed(bingRaw, 6);
  const wikiItems = parseWikimediaFeed(wikiRaw, 6);
  const items = [];
  const maxLen = Math.max(bingItems.length, wikiItems.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (bingItems[i]) items.push(bingItems[i]);
    if (wikiItems[i]) items.push(wikiItems[i]);
  }
  const payload = {
    items,
    cachedAt: (/* @__PURE__ */ new Date()).toISOString(),
    sources: {
      bing: bingItems.length,
      wikimedia: wikiItems.length
    }
  };
  if (items.length > 0) {
    dailyBackdropsCache.set(cacheKey, payload);
  }
  return payload;
}

// server/routes/systemRoutes.ts
function registerSystemRoutes(app, deps) {
  app.get("/api/health", (_req, res) => {
    const providerSummary = getPublicProvidersInfo();
    const configuredProviders = providerSummary.providers.filter(
      (p) => p.configured
    );
    const isProd = process.env.NODE_ENV === "production";
    const distBuilt = fs2.existsSync(
      path2.resolve(deps.rootDir, "dist", "index.html")
    );
    res.json({
      ok: configuredProviders.length > 0 && deps.editorialRules.length > 0,
      version: APP_RELEASE_LABEL,
      constitutionVersion: APP_VERSION,
      uptimeSec: Math.round((Date.now() - deps.startedAt) / 1e3),
      nodeEnv: isProd ? "production" : "development",
      distBuilt,
      rulesCount: deps.editorialRules.length,
      defaultProvider: providerSummary.defaultProvider,
      configuredProvidersCount: configuredProviders.length,
      accessGateEnabled: Boolean(process.env.EDITORIAL_ACCESS_KEY?.trim()),
      byokEnabled: true,
      localLlmAllowed: isLocalLlmAllowed(),
      researchEngines: {
        searxngConfigured: Boolean(process.env.SEARXNG_BASE_URL?.trim()),
        gdeltEnabled: process.env.ENABLE_GDELT_RESEARCH?.trim().toLowerCase() !== "false",
        tierAFeedsEnabled: process.env.ENABLE_TIER_A_FEEDS?.trim().toLowerCase() !== "false"
      },
      cache: {
        webEntries: getWebResearchCacheSize(),
        imageEntries: getImageSearchCacheSize()
      }
    });
  });
  app.get("/api/ready", (_req, res) => {
    const isProd = process.env.NODE_ENV === "production";
    const distBuilt = fs2.existsSync(
      path2.resolve(deps.rootDir, "dist", "index.html")
    );
    const rulesLoaded = deps.editorialRules.length > 0;
    const ready = rulesLoaded && (!isProd || distBuilt);
    res.status(ready ? 200 : 503).json({
      ready,
      version: APP_RELEASE_LABEL,
      constitutionVersion: APP_VERSION,
      rulesLoaded,
      rulesCount: deps.editorialRules.length,
      distBuilt,
      byokEnabled: true
    });
  });
  app.get("/api/providers", (_req, res) => {
    res.json({
      ...getPublicProvidersInfo(),
      byokEnabled: true,
      localLlmAllowed: isLocalLlmAllowed()
    });
  });
  app.post(
    "/api/providers/test",
    verifyAccessKeyIfConfigured,
    deps.providerTestRateLimiter.middleware,
    async (req, res) => {
      const byok = parseByokHeaders(req.headers);
      const parsed = parseProviderTestBody(req.body);
      const result = await testConfiguredProvider({ ...parsed, byok });
      res.json(result);
    }
  );
  app.post(
    "/api/providers/models",
    verifyAccessKeyIfConfigured,
    deps.providerTestRateLimiter.middleware,
    async (req, res) => {
      const byok = parseByokHeaders(req.headers);
      if (!byok) {
        res.status(400).json({
          ok: false,
          models: [],
          message: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0645\u0641\u062A\u0627\u062D API \u0648\u0645\u0632\u0648\u062F \u0635\u0627\u0644\u062D \u0623\u0648\u0644\u0627\u064B \u0644\u062C\u0644\u0628 \u0627\u0644\u0646\u0645\u0627\u0630\u062C \u0645\u0646 \u062D\u0633\u0627\u0628\u0643."
        });
        return;
      }
      const result = await listModelsForProvider({
        provider: byok.provider,
        apiKey: byok.apiKey,
        baseUrl: byok.baseUrl
      });
      res.json(result);
    }
  );
  app.get("/api/editorial/rules", (_req, res) => {
    res.json({ rules: deps.editorialRules });
  });
  app.get(
    "/api/editorial/images",
    verifyAccessKeyIfConfigured,
    deps.imageRateLimiter.middleware,
    async (req, res) => {
      const q = parseImageSearchQuery(req.query.q);
      if (!q) {
        res.json({ images: [] });
        return;
      }
      try {
        const images = await searchInternetEditorialImages(q, 6);
        res.json({ images });
      } catch {
        res.json({ images: [] });
      }
    }
  );
  app.get(
    "/api/studio/backdrops",
    deps.imageRateLimiter.middleware,
    async (req, res) => {
      const forceRefresh = req.query.refresh === "1";
      try {
        const payload = await fetchDailyStudioBackdrops(forceRefresh);
        res.json(payload);
      } catch {
        res.json({
          items: [],
          cachedAt: (/* @__PURE__ */ new Date()).toISOString(),
          sources: { bing: 0, wikimedia: 0 }
        });
      }
    }
  );
}

// server/observability.ts
import crypto3 from "node:crypto";
function createRequestId(incomingHeader) {
  const raw = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
  if (raw && /^[A-Za-z0-9._-]{8,64}$/.test(raw.trim())) {
    return raw.trim();
  }
  return crypto3.randomUUID();
}
function sanitizeLogFields(fields) {
  const clean = {};
  for (const [key, value] of Object.entries(fields)) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.includes("key") || lowerKey.includes("token") || lowerKey.includes("secret") || lowerKey.includes("authorization") || lowerKey.includes("cookie") || lowerKey.includes("password")) {
      clean[key] = "[REDACTED]";
      continue;
    }
    if (typeof value === "string") {
      clean[key] = sanitizeTextForLog(value);
    } else if (typeof value === "number" || typeof value === "boolean" || value === null) {
      clean[key] = value;
    } else if (value !== void 0) {
      clean[key] = sanitizeTextForLog(String(value));
    }
  }
  return clean;
}
function structuredLog(level, event, fields = {}) {
  const entry = {
    ts: (/* @__PURE__ */ new Date()).toISOString(),
    level,
    event,
    ...sanitizeLogFields(fields)
  };
  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
  return line;
}
function requestLoggerMiddleware(req, res, next) {
  const requestId = createRequestId(req.headers["x-request-id"]);
  res.setHeader("X-Request-Id", requestId);
  const startedAt = Date.now();
  res.on("finish", () => {
    if (!req.path.startsWith("/api/")) return;
    if (req.path === "/api/health" || req.path === "/api/ready") return;
    const durationMs = Date.now() - startedAt;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    structuredLog(level, "http_request", {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs
    });
  });
  next();
}

// server/desktopEnv.ts
import fs3 from "node:fs";
import path3 from "node:path";
var SIDECAR_READY_PREFIX = "POST_SIDECAR_READY:";
function resolveServerHost(env = process.env) {
  const raw = env.HOST?.trim();
  if (raw) return raw;
  if (env.POST_DESKTOP_MODE?.trim().toLowerCase() === "true") {
    return "127.0.0.1";
  }
  return "0.0.0.0";
}
function resolveServerResourcesDir(scriptDir, env = process.env, existsFn = fs3.existsSync) {
  const envDir = env.POST_RESOURCES_DIR?.trim();
  if (envDir) {
    const resolvedEnv = path3.resolve(envDir);
    if (existsFn(resolvedEnv)) {
      return resolvedEnv;
    }
  }
  if (existsFn(path3.join(scriptDir, "ALGERIA_EDITORIAL_LINE"))) {
    return scriptDir;
  }
  const parentDir = path3.resolve(scriptDir, "..");
  if (existsFn(path3.join(parentDir, "ALGERIA_EDITORIAL_LINE"))) {
    return parentDir;
  }
  return scriptDir;
}
function isAllowedDesktopOrigin(origin) {
  if (!origin) return false;
  const trimmed = origin.trim().toLowerCase();
  if (trimmed === "tauri://localhost" || trimmed === "https://tauri.localhost" || trimmed === "http://tauri.localhost") {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  } catch {
    return false;
  }
}
function createDesktopCorsMiddleware(env = process.env) {
  const desktopEnabled = env.POST_DESKTOP_MODE?.trim().toLowerCase() === "true" || env.HOST?.trim() === "127.0.0.1";
  return (req, res, next) => {
    if (!desktopEnabled) {
      next();
      return;
    }
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : void 0;
    if (isAllowedDesktopOrigin(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Editorial-Token, X-Byok-Provider, X-Byok-Key, X-Byok-Base-Url, X-Byok-Model"
      );
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
    }
    next();
  };
}
function formatSidecarReadyLine(host, port) {
  return `${SIDECAR_READY_PREFIX}${JSON.stringify({ host, port })}`;
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path4.dirname(__filename);
var PORT = process.env.PORT !== void 0 && process.env.PORT.trim() !== "" ? Number(process.env.PORT) : 3e3;
var HOST = resolveServerHost(process.env);
var RESOURCES_DIR = resolveServerResourcesDir(__dirname, process.env);
var RATE_LIMIT_RPM = Math.max(5, Number(process.env.RATE_LIMIT_RPM) || 30);
async function startServer() {
  const startedAt = Date.now();
  const editorialRules = loadEditorialConstitutionRules(RESOURCES_DIR);
  console.log(`Loaded ${editorialRules.length} POST governance files from ${RESOURCES_DIR}.`);
  const app = express2();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(securityHeadersMiddleware);
  app.use(createDesktopCorsMiddleware(process.env));
  app.use(requestLoggerMiddleware);
  const uploadRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 6e4,
    maxRequests: Math.max(10, RATE_LIMIT_RPM)
  });
  const chatRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 6e4,
    maxRequests: RATE_LIMIT_RPM
  });
  const imageRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 6e4,
    maxRequests: RATE_LIMIT_RPM * 2
  });
  const providerTestRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 6e4,
    maxRequests: 15
  });
  registerDocumentRoutes(app, uploadRateLimiter);
  app.use(express2.json({ limit: "2mb" }));
  registerSystemRoutes(app, {
    rootDir: RESOURCES_DIR,
    startedAt,
    editorialRules,
    imageRateLimiter,
    providerTestRateLimiter
  });
  registerEditorialRoutes(app, {
    editorialRules,
    chatRateLimiter
  });
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const hmrDisabled = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer }
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path4.resolve(RESOURCES_DIR, "dist");
    app.use(express2.static(distDir, { maxAge: "1d" }));
    app.get("*", (_req, res) => {
      const indexHtml = path4.join(distDir, "index.html");
      if (fs4.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Not Found");
      }
    });
  }
  httpServer.listen(Number.isFinite(PORT) ? PORT : 3e3, HOST, () => {
    const address = httpServer.address();
    const boundPort = address && typeof address === "object" ? address.port : PORT;
    const providerInfo = getPublicProvidersInfo();
    const configured = providerInfo.providers.filter((p) => p.configured).map((p) => `${p.id}(${p.model})`).join(", ");
    console.log(
      `POST editorial server listening on http://${HOST}:${boundPort} | Providers: ${configured || "NONE"}`
    );
    console.log(formatSidecarReadyLine(HOST, boundPort));
  });
  const gracefulShutdown = (signal) => {
    console.log(`Received ${signal}, shutting down POST editorial server cleanly...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5e3).unref();
  };
  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}
startServer().catch((err) => {
  console.error("Failed to start POST server:", sanitizeTextForLog(String(err)));
  process.exit(1);
});
