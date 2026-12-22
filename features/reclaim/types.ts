export type ReclaimAction = "close" | "withdraw" | "unwrap" | "none";

export type TokenProgram = "spl-token" | "token-2022";

export interface TokenAccountItem {
  pubkey: string;
  programId: string;
  program: TokenProgram;
  programLabel: string;
  mint: string;
  mintLabel: string;
  mintColor: string;
  mintTextColor: string;
  tokenBalance: string;
  tokenBalanceRaw: string;
  decimals: number;
  lamports: bigint;
  reclaimableLamports: bigint;
  action: ReclaimAction;
  selectable: boolean;
  defaultSelected: boolean;
  frozen: boolean;
  isNative: boolean;
  closeAuthority: string | null;
  attention?: string;
  reason?: string;
}

export interface ScanResult {
  items: TokenAccountItem[];
  walletSolLamports: bigint;
  scannedAt: number;
  totalAccounts: number;
}

export interface ReclaimBatch {
  id: string;
  items: TokenAccountItem[];
  grossLamports: bigint;
  feeLamports: bigint;
  netLamports: bigint;
}

export type BatchStatus =
  | "queued"
  | "simulating"
  | "sending"
  | "confirming"
  | "confirmed"
  | "pending"
  | "failed"
  | "split"
  | "skipped";

export interface BatchProgress extends ReclaimBatch {
  status: BatchStatus;
  signature?: string;
  error?: string;
}

export type ExecutionStatus = "success" | "partial" | "pending" | "failed";

export interface ExecutionResult {
  status: ExecutionStatus;
  batches: BatchProgress[];
  confirmedGrossLamports: bigint;
  confirmedFeeLamports: bigint;
  confirmedNetLamports: bigint;
  pendingGrossLamports: bigint;
  pendingFeeLamports: bigint;
  pendingNetLamports: bigint;
  confirmedAccountCount: number;
  pendingAccountCount: number;
  selectedAccountCount: number;
  skippedCount: number;
  failedBatchCount: number;
  message?: string;
}
