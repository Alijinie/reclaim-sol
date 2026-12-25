import { Connection, type FetchFn } from "@solana/web3.js";
import { publicConfig } from "@/lib/env";

export type RpcErrorKind = "config" | "network" | "http" | "rpc";

export class RpcProxyError extends Error {
  readonly kind: RpcErrorKind;
  readonly code?: number;
  readonly status?: number;

  constructor(
    message: string,
    options: { kind: RpcErrorKind; code?: number; status?: number; cause?: unknown },
  ) {
    super(message, { cause: options.cause });
    this.name = "RpcProxyError";
    this.kind = options.kind;
    this.code = options.code;
    this.status = options.status;
  }
}

interface JsonRpcErrorShape {
  code?: unknown;
  message?: unknown;
}

interface JsonRpcResponseShape<T> {
  result?: T;
  error?: JsonRpcErrorShape;
}

function getProxyUrl(): string {
  const url = publicConfig.rpcProxyUrl;
  if (!url) {
    throw new RpcProxyError("The RPC service isn't configured.", {
      kind: "config",
    });
  }
  return url;
}

function sanitizeProxyMessage(message: string): string {
  const normalized = message.toLowerCase();

  if (
    normalized.includes("rate limit") ||
    normalized.includes("too many requests")
  ) {
    return "Too many RPC requests right now. Wait a moment and try again.";
  }
  if (
    normalized.includes("method") ||
    normalized.includes("not supported") ||
    normalized.includes("not available")
  ) {
    return "The RPC service doesn't support this request.";
  }
  if (
    normalized.includes("origin") ||
    normalized.includes("not allowed")
  ) {
    return "This app isn't allowed to use the RPC service from this address.";
  }
  if (normalized.includes("too large")) {
    return "The RPC request was too large.";
  }
  if (normalized.includes("timeout") || normalized.includes("timed out")) {
    return "The RPC service took too long to respond. Try again.";
  }
  if (normalized.includes("unreachable")) {
    return "The RPC provider is currently unreachable. Try again in a moment.";
  }
  if (normalized.includes("configured")) {
    return "The RPC service isn't configured.";
  }

  return "The RPC service returned an error. Try again.";
}

function getHttpErrorMessage(
  status: number,
  rpcError: JsonRpcErrorShape | null,
): string {
  if (typeof rpcError?.message === "string") {
    return sanitizeProxyMessage(rpcError.message);
  }
  if (status === 429) {
    return "Too many RPC requests right now. Wait a moment and try again.";
  }
  if (status === 403) {
    return "This app isn't allowed to use the RPC service from this address.";
  }
  if (status === 502) {
    return "The RPC provider is currently unreachable. Try again in a moment.";
  }
  if (status === 504) {
    return "The RPC service took too long to respond. Try again.";
  }
  return "The RPC service returned an error. Try again.";
}

function parseResponseBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function getErrorShape(value: unknown): JsonRpcErrorShape | null {
  if (!value || typeof value !== "object") return null;
  const error = (value as { error?: unknown }).error;
  if (!error || typeof error !== "object") return null;
  return error as JsonRpcErrorShape;
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException
      ? error.name === "AbortError"
      : error instanceof Error && error.name === "AbortError"
  );
}

export async function rpcCall<T>(
  method: string,
  params: unknown[],
  signal?: AbortSignal,
): Promise<T> {
  const url = getProxyUrl();

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new RpcProxyError(
      "Couldn't reach the RPC service. Check your connection and try again.",
      { kind: "network", cause: error },
    );
  }

  const text = await response.text();
  const payload = parseResponseBody(text);
  const rpcError = getErrorShape(payload);

  if (!response.ok) {
    throw new RpcProxyError(getHttpErrorMessage(response.status, rpcError), {
      kind: "http",
      status: response.status,
      code: typeof rpcError?.code === "number" ? rpcError.code : undefined,
    });
  }

  if (rpcError) {
    throw new RpcProxyError(
      typeof rpcError.message === "string"
        ? sanitizeProxyMessage(rpcError.message)
        : "The RPC service returned an error. Try again.",
      {
        kind: "rpc",
        code: typeof rpcError.code === "number" ? rpcError.code : undefined,
      },
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !("result" in payload)
  ) {
    throw new RpcProxyError("The RPC service returned an unexpected response.", {
      kind: "rpc",
    });
  }

  return (payload as JsonRpcResponseShape<T>).result as T;
}

export function createRpcConnection(): Connection {
  const proxyUrl = getProxyUrl();

  const proxyFetch: FetchFn = async (_input, init) => {
    const body = typeof init?.body === "string" ? init.body : "";
    let response: Response;
    try {
      response = await fetch(proxyUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: init?.signal ?? undefined,
        cache: "no-store",
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new RpcProxyError(
        "Couldn't reach the RPC service. Check your connection and try again.",
        { kind: "network", cause: error },
      );
    }

    if (!response.ok && response.status !== 429) {
      const text = await response.text();
      const payload = parseResponseBody(text);
      const rpcError = getErrorShape(payload);
      throw new RpcProxyError(getHttpErrorMessage(response.status, rpcError), {
        kind: "http",
        status: response.status,
        code: typeof rpcError?.code === "number" ? rpcError.code : undefined,
      });
    }

    return response;
  };

  return new Connection("https://rpc.reclaim-sol.invalid", {
    commitment: "confirmed",
    fetch: proxyFetch,
  });
}

export function toUserMessage(error: unknown, context: "scan" | "run"): string {
  if (isAbortError(error)) return "The request was cancelled.";
  if (error instanceof RpcProxyError) return error.message;

  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();

  if (
    normalized.includes("failed to fetch") ||
    normalized.includes("networkerror") ||
    normalized.includes("load failed") ||
    normalized.includes("network request failed")
  ) {
    return "Couldn't reach the RPC service. Check your connection and try again.";
  }
  if (
    normalized.includes("429") ||
    normalized.includes("too many requests") ||
    normalized.includes("rate limit")
  ) {
    return "Too many RPC requests right now. Wait a moment and try again.";
  }
  if (normalized.includes("403") || normalized.includes("not allowed")) {
    return "This app isn't allowed to use the RPC service from this address.";
  }
  if (normalized.includes("504") || normalized.includes("timed out") || normalized.includes("timeout")) {
    return "The RPC service took too long to respond. Try again.";
  }
  if (normalized.includes("502") || normalized.includes("unreachable")) {
    return "The RPC provider is currently unreachable. Try again in a moment.";
  }
  if (normalized.includes("configured")) {
    return "The RPC service isn't configured.";
  }
  if (normalized.includes("failed to get token accounts")) {
    return "Solana couldn't load your token accounts. Try again.";
  }
  if (normalized.includes("failed to get balance")) {
    return "Solana couldn't load your SOL balance. Try again.";
  }
  if (normalized.includes("failed to get recent blockhash")) {
    return "Solana couldn't provide a recent blockhash. Try again.";
  }
  if (normalized.includes("failed to get minimum balance")) {
    return "Solana couldn't load rent requirements. Try again.";
  }
  if (normalized.includes("failed to get recent prioritization")) {
    return "Solana couldn't estimate network fees. Try again.";
  }
  if (normalized.includes("invalid public key")) {
    return "The wallet address isn't valid.";
  }

  return context === "scan"
    ? "Couldn't scan your token accounts. Try again."
    : "Something went wrong while reclaiming. Try again.";
}
