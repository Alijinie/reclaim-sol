import { MAX_HISTORY_ENTRIES } from "@/features/reclaim/constants";
import type { ExecutionResult, ExecutionStatus } from "@/features/reclaim/types";

const STORAGE_KEY = "reclaim-sol:history:v1";

export type HistoryTransactionStatus = "confirmed" | "pending" | "failed";

export interface HistoryTransaction {
  signature: string;
  status: HistoryTransactionStatus;
  accountCount: number;
  grossLamports: string;
  feeLamports: string;
  error?: string;
}

export interface HistoryEntry {
  id: string;
  createdAt: number;
  walletAddress: string;
  status: ExecutionStatus;
  grossLamports: string;
  feeLamports: string;
  netLamports: string;
  pendingGrossLamports: string;
  pendingFeeLamports: string;
  pendingNetLamports: string;
  accountCount: number;
  transactions: HistoryTransaction[];
}

const EMPTY_HISTORY: HistoryEntry[] = [];
const EXECUTION_STATUSES: ExecutionStatus[] = [
  "success",
  "partial",
  "pending",
  "failed",
];
const TRANSACTION_STATUSES: HistoryTransactionStatus[] = [
  "confirmed",
  "pending",
  "failed",
];

let cache: HistoryEntry[] | null = null;
let storageListenerAttached = false;
const listeners = new Set<() => void>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLamportsString(value: unknown): value is string {
  return typeof value === "string" && /^\d+$/.test(value);
}

function isExecutionStatus(value: unknown): value is ExecutionStatus {
  return (
    typeof value === "string" &&
    EXECUTION_STATUSES.includes(value as ExecutionStatus)
  );
}

function isTransactionStatus(value: unknown): value is HistoryTransactionStatus {
  return (
    typeof value === "string" &&
    TRANSACTION_STATUSES.includes(value as HistoryTransactionStatus)
  );
}

function sanitizeTransaction(value: unknown): HistoryTransaction | null {
  if (!isRecord(value)) return null;
  if (typeof value.signature !== "string" || value.signature.length === 0) {
    return null;
  }
  if (!isTransactionStatus(value.status)) return null;
  if (typeof value.accountCount !== "number" || !Number.isInteger(value.accountCount)) {
    return null;
  }
  if (
    !isLamportsString(value.grossLamports) ||
    !isLamportsString(value.feeLamports)
  ) {
    return null;
  }

  return {
    signature: value.signature,
    status: value.status,
    accountCount: value.accountCount,
    grossLamports: value.grossLamports,
    feeLamports: value.feeLamports,
    error:
      typeof value.error === "string" ? value.error.slice(0, 240) : undefined,
  };
}

function sanitizeEntry(value: unknown): HistoryEntry | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || value.id.length === 0) return null;
  if (typeof value.createdAt !== "number" || !Number.isFinite(value.createdAt)) {
    return null;
  }
  if (
    typeof value.walletAddress !== "string" ||
    value.walletAddress.length === 0
  ) {
    return null;
  }
  if (!isExecutionStatus(value.status)) return null;
  if (
    !isLamportsString(value.grossLamports) ||
    !isLamportsString(value.feeLamports) ||
    !isLamportsString(value.netLamports)
  ) {
    return null;
  }
  if (typeof value.accountCount !== "number" || !Number.isInteger(value.accountCount)) {
    return null;
  }
  if (!Array.isArray(value.transactions)) return null;

  const transactions = value.transactions
    .slice(0, 100)
    .map(sanitizeTransaction)
    .filter((transaction): transaction is HistoryTransaction => transaction !== null);

  return {
    id: value.id,
    createdAt: value.createdAt,
    walletAddress: value.walletAddress,
    status: value.status,
    grossLamports: value.grossLamports,
    feeLamports: value.feeLamports,
    netLamports: value.netLamports,
    pendingGrossLamports: isLamportsString(value.pendingGrossLamports)
      ? value.pendingGrossLamports
      : "0",
    pendingFeeLamports: isLamportsString(value.pendingFeeLamports)
      ? value.pendingFeeLamports
      : "0",
    pendingNetLamports: isLamportsString(value.pendingNetLamports)
      ? value.pendingNetLamports
      : "0",
    accountCount: value.accountCount,
    transactions,
  };
}

function loadHistory(): HistoryEntry[] {
  if (cache) return cache;
  if (typeof window === "undefined") return EMPTY_HISTORY;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cache = EMPTY_HISTORY;
      return cache;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cache = EMPTY_HISTORY;
      return cache;
    }
    cache = parsed
      .map(sanitizeEntry)
      .filter((entry): entry is HistoryEntry => entry !== null)
      .slice(0, MAX_HISTORY_ENTRIES);
    return cache;
  } catch {
    cache = EMPTY_HISTORY;
    return cache;
  }
}

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function handleStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY) return;
  cache = null;
  notify();
}

function persist(entries: HistoryEntry[]) {
  cache = entries;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // History is a convenience; storage failures shouldn't break reclaiming.
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function buildHistoryEntry(
  result: ExecutionResult,
  walletAddress: string,
): HistoryEntry {
  const transactions: HistoryTransaction[] = [];

  for (const batch of result.batches) {
    if (!batch.signature) continue;
    if (
      batch.status !== "confirmed" &&
      batch.status !== "pending" &&
      batch.status !== "failed"
    ) {
      continue;
    }
    transactions.push({
      signature: batch.signature,
      status: batch.status,
      accountCount: batch.items.length,
      grossLamports: batch.grossLamports.toString(),
      feeLamports: batch.feeLamports.toString(),
      error: batch.error?.slice(0, 240),
    });
  }

  return {
    id: createId(),
    createdAt: Date.now(),
    walletAddress,
    status: result.status,
    grossLamports: result.confirmedGrossLamports.toString(),
    feeLamports: result.confirmedFeeLamports.toString(),
    netLamports: result.confirmedNetLamports.toString(),
    pendingGrossLamports: result.pendingGrossLamports.toString(),
    pendingFeeLamports: result.pendingFeeLamports.toString(),
    pendingNetLamports: result.pendingNetLamports.toString(),
    accountCount: result.confirmedAccountCount + result.pendingAccountCount,
    transactions,
  };
}

export function addHistoryEntry(entry: HistoryEntry): void {
  const next = [entry, ...loadHistory()].slice(0, MAX_HISTORY_ENTRIES);
  persist(next);
  notify();
}

export function clearHistory(): void {
  persist([]);
  notify();
}

export function subscribeHistory(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && !storageListenerAttached) {
    window.addEventListener("storage", handleStorage);
    storageListenerAttached = true;
  }
  return () => {
    listeners.delete(listener);
  };
}

export function getHistorySnapshot(): HistoryEntry[] {
  return loadHistory();
}

export function getHistoryServerSnapshot(): HistoryEntry[] {
  return EMPTY_HISTORY;
}
