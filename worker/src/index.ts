interface Env {
  HELIUS_RPC_URL?: string;
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_ALLOWED_ORIGIN = "https://alijinie.github.io";
const MAX_BODY_BYTES = 100_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 240;
const UPSTREAM_TIMEOUT_MS = 20_000;

const ALLOWED_METHODS = new Set([
  "getParsedTokenAccountsByOwner",
  "getTokenAccountsByOwner",
  "getMultipleAccounts",
  "getAccountInfo",
  "getMinimumBalanceForRentExemption",
  "getBalance",
  "getLatestBlockhash",
  "getFeeForMessage",
  "getRecentPrioritizationFees",
  "simulateTransaction",
  "getSignatureStatuses",
]);

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimits = new Map<string, RateLimitEntry>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAllowedOrigins(env: Env): Set<string> {
  const raw = env.ALLOWED_ORIGINS?.trim() || DEFAULT_ALLOWED_ORIGIN;
  const origins = new Set<string>();

  for (const entry of raw.split(",")) {
    const candidate = entry.trim();
    if (!candidate) continue;
    try {
      origins.add(new URL(candidate).origin);
    } catch {
      continue;
    }
  }

  if (origins.size === 0) origins.add(DEFAULT_ALLOWED_ORIGIN);
  return origins;
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    vary: "Origin",
    "x-content-type-options": "nosniff",
  };
  if (origin) headers["access-control-allow-origin"] = origin;
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

function toRpcId(value: unknown): string | number | null {
  if (typeof value === "string" || typeof value === "number") return value;
  return null;
}

function rpcError(
  status: number,
  id: string | number | null,
  code: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return jsonResponse(
    {
      jsonrpc: "2.0",
      id,
      error: { code, message },
    },
    status,
    headers,
  );
}

function getClientKey(request: Request): string {
  const direct = request.headers.get("cf-connecting-ip")?.trim();
  if (direct) return direct;
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || "unknown";
}

function pruneRateLimits(now: number): void {
  for (const [key, entry] of rateLimits) {
    if (entry.resetAt <= now) rateLimits.delete(key);
  }
  if (rateLimits.size > 10_000) rateLimits.clear();
}

function checkRateLimit(key: string): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const existing = rateLimits.get(key);

  if (!existing || existing.resetAt <= now) {
    if (rateLimits.size > 5_000) pruneRateLimits(now);
    rateLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { ok: true, retryAfter: 0 };
  }

  if (existing.count >= RATE_LIMIT_MAX) {
    return {
      ok: false,
      retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1_000)),
    };
  }

  existing.count += 1;
  return { ok: true, retryAfter: 0 };
}

async function handleRpc(
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<Response> {
  if (request.method !== "POST") {
    return rpcError(405, null, -32600, "Use POST for RPC requests.", {
      ...cors,
      allow: "POST, OPTIONS",
    });
  }

  const limit = checkRateLimit(getClientKey(request));
  if (!limit.ok) {
    return rpcError(
      429,
      null,
      -32005,
      "Too many RPC requests right now. Wait a moment and try again.",
      { ...cors, "retry-after": String(limit.retryAfter) },
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return rpcError(413, null, -32600, "The RPC request was too large.", cors);
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return rpcError(400, null, -32700, "The RPC request couldn't be read.", cors);
  }

  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return rpcError(413, null, -32600, "The RPC request was too large.", cors);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return rpcError(400, null, -32700, "The RPC request wasn't valid JSON.", cors);
  }

  if (Array.isArray(payload)) {
    return rpcError(
      400,
      null,
      -32600,
      "JSON-RPC batch requests aren't supported.",
      cors,
    );
  }

  if (!isRecord(payload)) {
    return rpcError(400, null, -32600, "The RPC request wasn't valid.", cors);
  }

  const id = toRpcId(payload.id);
  const method = payload.method;
  const params = payload.params ?? [];

  if (
    payload.jsonrpc !== "2.0" ||
    typeof method !== "string" ||
    !Array.isArray(params) ||
    (payload.id !== null &&
      typeof payload.id !== "string" &&
      typeof payload.id !== "number")
  ) {
    return rpcError(400, id, -32600, "The RPC request wasn't valid.", cors);
  }

  if (!ALLOWED_METHODS.has(method)) {
    return rpcError(
      403,
      id,
      -32601,
      "This RPC method isn't allowed through this proxy.",
      cors,
    );
  }

  const upstreamUrl = env.HELIUS_RPC_URL?.trim();
  if (!upstreamUrl) {
    return rpcError(
      500,
      id,
      -32603,
      "The RPC proxy isn't configured.",
      cors,
    );
  }

  try {
    const parsedUpstream = new URL(upstreamUrl);
    if (
      parsedUpstream.protocol !== "https:" &&
      parsedUpstream.protocol !== "http:"
    ) {
      throw new Error("Invalid protocol");
    }
  } catch {
    console.error("RPC proxy HELIUS_RPC_URL is not a valid HTTP(S) URL");
    return rpcError(
      500,
      id,
      -32603,
      "The RPC proxy isn't configured.",
      cors,
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    if (!timedOut) {
      const reason =
        error instanceof Error
          ? `${error.name}: ${error.message
              .replace(/https?:\/\/\S+/gi, "[redacted-url]")
              .replace(/api[-_]?key=[^&\s]+/gi, "api-key=[redacted]")}`
          : "unknown error";
      console.error(`RPC proxy upstream request failed (${reason})`);
    }
    return rpcError(
      timedOut ? 504 : 502,
      id,
      -32000,
      timedOut
        ? "The RPC provider timed out. Try again."
        : "The RPC provider is unreachable. Try again.",
      cors,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!upstream.ok) {
    console.error(`RPC proxy upstream returned HTTP ${upstream.status}`);
    if (upstream.status === 429) {
      return rpcError(
        429,
        id,
        -32005,
        "Too many RPC requests right now. Wait a moment and try again.",
        { ...cors, "retry-after": "5" },
      );
    }
    return rpcError(
      502,
      id,
      -32000,
      "The RPC provider returned an error. Try again.",
      cors,
    );
  }

  let upstreamText: string;
  try {
    upstreamText = await upstream.text();
  } catch {
    return rpcError(
      502,
      id,
      -32000,
      "The RPC provider returned an unreadable response. Try again.",
      cors,
    );
  }

  try {
    JSON.parse(upstreamText);
  } catch {
    return rpcError(
      502,
      id,
      -32000,
      "The RPC provider returned an invalid response. Try again.",
      cors,
    );
  }

  return new Response(upstreamText, {
    status: 200,
    headers: {
      ...cors,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const originHeader = request.headers.get("origin");
  const allowedOrigins = getAllowedOrigins(env);
  const originAllowed = originHeader !== null && allowedOrigins.has(originHeader);

  if (originHeader !== null && !originAllowed) {
    return jsonResponse({ error: "Origin not allowed" }, 403, {
      vary: "Origin",
      "x-content-type-options": "nosniff",
    });
  }

  const origin = originAllowed ? originHeader : null;
  const cors = corsHeaders(origin);

  if (pathname !== "/rpc" && pathname !== "/health") {
    return jsonResponse({ error: "Not found" }, 404, cors);
  }

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "86400",
      },
    });
  }

  if (pathname === "/health") {
    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed" }, 405, {
        ...cors,
        allow: "GET, OPTIONS",
      });
    }
    return jsonResponse({ ok: true, service: "reclaim-sol-rpc" }, 200, cors);
  }

  return handleRpc(request, env, cors);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env);
    } catch {
      console.error("RPC proxy hit an unexpected error");
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32603,
            message: "The RPC proxy hit an unexpected error. Try again.",
          },
        }),
        {
          status: 500,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
          },
        },
      );
    }
  },
} satisfies ExportedHandler<Env>;
