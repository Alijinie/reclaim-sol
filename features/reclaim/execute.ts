import {
  PublicKey,
  type Connection,
  type Transaction,
} from "@solana/web3.js";
import { WALLET_ERROR } from "@alien-id/miniapps-contract";
import { AlienWalletError } from "@alien-id/miniapps-solana-provider";
import {
  CONFIRMATION_POLL_INTERVAL_MS,
  CONFIRMATION_TIMEOUT_MS,
  DEFAULT_PRIORITY_FEE_MICROLAMPORTS,
  MAX_COMPUTE_UNITS,
  MAX_PRIORITY_FEE_MICROLAMPORTS,
  MIN_COMPUTE_UNITS,
  MIN_PRIORITY_FEE_MICROLAMPORTS,
} from "./constants";
import {
  buildBatchTransaction,
  serializeUnsignedTransaction,
} from "./instructions";
import { createBatch, planBatches } from "./plan";
import { createRpcConnection, toUserMessage } from "./rpc";
import { scanWallet } from "./scan";
import {
  describeTransactionError,
  simulateTransaction,
  type SimulationOutcome,
} from "./simulate";
import type {
  BatchProgress,
  ExecutionResult,
  ReclaimBatch,
  TokenAccountItem,
} from "./types";

export interface ExecuteReclaimParams {
  ownerAddress: string;
  selectedKeys: ReadonlySet<string>;
  feeBps: number;
  treasuryAddress: string;
  signAndSend: (transaction: Uint8Array) => Promise<string>;
  onProgress?: (batches: BatchProgress[]) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function failedResult(
  message: string,
  selectedAccountCount: number,
  skippedCount: number,
): ExecutionResult {
  return {
    status: "failed",
    batches: [],
    confirmedGrossLamports: 0n,
    confirmedFeeLamports: 0n,
    confirmedNetLamports: 0n,
    pendingGrossLamports: 0n,
    pendingFeeLamports: 0n,
    pendingNetLamports: 0n,
    confirmedAccountCount: 0,
    pendingAccountCount: 0,
    selectedAccountCount,
    skippedCount,
    failedBatchCount: 0,
    message,
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function computeLimitFromUnits(
  unitsConsumed: number | undefined,
  itemCount: number,
): number {
  const estimate =
    typeof unitsConsumed === "number" && unitsConsumed > 0
      ? Math.ceil(unitsConsumed * 1.2) + 5_000
      : 20_000 + 50_000 * itemCount;
  return clamp(estimate, MIN_COMPUTE_UNITS, MAX_COMPUTE_UNITS);
}

async function resolvePriorityFee(connection: Connection): Promise<number> {
  try {
    const samples = await connection.getRecentPrioritizationFees();
    const fees = samples
      .map((sample) => sample.prioritizationFee)
      .filter((fee) => Number.isFinite(fee) && fee >= 0)
      .sort((a, b) => a - b);

    if (fees.length === 0) return DEFAULT_PRIORITY_FEE_MICROLAMPORTS;
    const median = fees[Math.floor(fees.length / 2)];
    return clamp(
      Math.round(median),
      MIN_PRIORITY_FEE_MICROLAMPORTS,
      MAX_PRIORITY_FEE_MICROLAMPORTS,
    );
  } catch {
    return DEFAULT_PRIORITY_FEE_MICROLAMPORTS;
  }
}

async function simulateWithRetry(
  transaction: Parameters<typeof simulateTransaction>[0],
): Promise<SimulationOutcome> {
  try {
    return await simulateTransaction(transaction);
  } catch {
    await sleep(1_200);
    return simulateTransaction(transaction);
  }
}

function getWalletErrorCode(error: unknown): number | null {
  if (error instanceof AlienWalletError) return error.code;
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "number") return code;
  }
  return null;
}

function describeWalletFailure(error: unknown): string {
  const code = getWalletErrorCode(error);
  if (code === WALLET_ERROR.USER_REJECTED) {
    return "The transaction was cancelled in Alien. No fee was charged for this batch.";
  }
  if (code === WALLET_ERROR.REQUEST_EXPIRED) {
    return "Alien didn't respond in time. Try again.";
  }
  if (code === WALLET_ERROR.INVALID_PARAMS) {
    return "Alien couldn't read this transaction. Please try again.";
  }
  if (code === WALLET_ERROR.INTERNAL_ERROR) {
    return error instanceof Error && /broadcast/i.test(error.message)
      ? "Alien couldn't broadcast the transaction. Please try again."
      : "Alien couldn't sign this transaction. Please try again.";
  }
  if (error instanceof Error && /connect/i.test(error.message)) {
    return "Connect your Alien wallet first.";
  }
  return "Alien couldn't complete this transaction. Please try again.";
}

interface PollOutcome {
  status: "confirmed" | "failed" | "pending";
  error?: string;
}

async function pollSignature(
  connection: Connection,
  signature: string,
): Promise<PollOutcome> {
  const deadline = Date.now() + CONFIRMATION_TIMEOUT_MS;
  let lastError: string | null = null;

  while (Date.now() < deadline) {
    try {
      const response = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: true,
      });
      const status = response.value[0];
      lastError = null;

      if (status) {
        if (status.err) {
          return {
            status: "failed",
            error: describeTransactionError(status.err).message,
          };
        }
        if (
          status.confirmationStatus === "confirmed" ||
          status.confirmationStatus === "finalized" ||
          (status.confirmationStatus === undefined &&
            status.confirmations === null)
        ) {
          return { status: "confirmed" };
        }
      }
    } catch (error) {
      lastError = toUserMessage(error, "run");
    }

    await sleep(CONFIRMATION_POLL_INTERVAL_MS);
  }

  return {
    status: "pending",
    error: lastError
      ? `${lastError} The transaction was submitted, but confirmation couldn't be checked.`
      : undefined,
  };
}

export async function executeReclaim(
  params: ExecuteReclaimParams,
): Promise<ExecutionResult> {
  const {
    ownerAddress,
    selectedKeys,
    feeBps,
    treasuryAddress,
    signAndSend,
    onProgress,
  } = params;

  let owner: PublicKey;
  let treasury: PublicKey;
  try {
    owner = new PublicKey(ownerAddress);
    treasury = new PublicKey(treasuryAddress);
  } catch {
    return failedResult(
      "The wallet or treasury address isn't valid.",
      0,
      selectedKeys.size,
    );
  }

  let freshItems: TokenAccountItem[];
  try {
    const scan = await scanWallet(ownerAddress);
    freshItems = scan.items.filter(
      (item) =>
        selectedKeys.has(item.pubkey) &&
        item.selectable &&
        item.reclaimableLamports > 0n,
    );
  } catch (error) {
    return failedResult(
      toUserMessage(error, "scan"),
      0,
      selectedKeys.size,
    );
  }

  const staleSkipped = Math.max(0, selectedKeys.size - freshItems.length);
  if (freshItems.length === 0) {
    return failedResult(
      "Nothing left to reclaim. Your token accounts changed since the scan.",
      0,
      selectedKeys.size,
    );
  }

  let planned: ReclaimBatch[];
  try {
    planned = planBatches(freshItems, owner, treasury, feeBps);
  } catch (error) {
    return failedResult(
      error instanceof Error
        ? error.message
        : "Couldn't prepare transactions for these accounts.",
      freshItems.length,
      staleSkipped,
    );
  }

  if (planned.length === 0) {
    return failedResult(
      "Nothing left to reclaim. Your token accounts changed since the scan.",
      freshItems.length,
      staleSkipped,
    );
  }

  const connection = createRpcConnection();
  const priorityFeeMicroLamports = await resolvePriorityFee(connection);

  const progress: BatchProgress[] = planned.map((batch) => ({
    ...batch,
    status: "queued",
  }));
  let nextNumericId = planned.length + 1;
  const queue: string[] = progress.map((batch) => batch.id);

  const emit = () => {
    try {
      onProgress?.(progress.map((batch) => ({ ...batch })));
    } catch {
      // A progress listener must never interrupt a transaction run.
    }
  };

  const previewBlockhash = PublicKey.default.toBase58();

  const splitBatch = (batch: BatchProgress, reason: string) => {
    batch.status = "split";
    batch.error = reason;

    const midpoint = Math.ceil(batch.items.length / 2);
    const childItems = [
      batch.items.slice(0, midpoint),
      batch.items.slice(midpoint),
    ];

    const children = childItems.map((items) => {
      const id = `b${nextNumericId}`;
      nextNumericId += 1;
      const child = createBatch(id, items, feeBps);
      const childProgress: BatchProgress = { ...child, status: "queued" };
      progress.push(childProgress);
      return childProgress;
    });

    queue.unshift(...children.map((child) => child.id));
    emit();
  };

  let fatalMessage: string | null = null;

  while (queue.length > 0) {
    const id = queue.shift();
    const batch = progress.find((candidate) => candidate.id === id);
    if (!batch) continue;

    batch.status = "simulating";
    emit();

    let probe: SimulationOutcome;
    try {
      const probeTransaction = buildBatchTransaction(
        batch.items,
        owner,
        treasury,
        feeBps,
        previewBlockhash,
        {
          computeUnitLimit: MAX_COMPUTE_UNITS,
          priorityFeeMicroLamports: 0,
        },
      );
      probe = await simulateWithRetry(probeTransaction);
    } catch (error) {
      batch.status = "failed";
      batch.error = toUserMessage(error, "run");
      emit();
      fatalMessage = batch.error;
      break;
    }

    if (!probe.ok) {
      if (probe.fatal) {
        batch.status = "failed";
        batch.error = probe.message ?? "Solana rejected this batch.";
        emit();
        fatalMessage = batch.error;
        break;
      }
      if (batch.items.length > 1) {
        splitBatch(
          batch,
          probe.message ?? "Simulation failed. Retrying with smaller batches.",
        );
        continue;
      }
      batch.status = "failed";
      batch.error = probe.message ?? "Simulation failed for this account.";
      emit();
      continue;
    }

    const computeUnitLimit = computeLimitFromUnits(
      probe.unitsConsumed,
      batch.items.length,
    );

    let finalSimulation: SimulationOutcome;
    try {
      const finalSimulationTransaction = buildBatchTransaction(
        batch.items,
        owner,
        treasury,
        feeBps,
        previewBlockhash,
        {
          computeUnitLimit,
          priorityFeeMicroLamports,
        },
      );
      finalSimulation = await simulateWithRetry(finalSimulationTransaction);
    } catch (error) {
      batch.status = "failed";
      batch.error = toUserMessage(error, "run");
      emit();
      fatalMessage = batch.error;
      break;
    }

    if (!finalSimulation.ok) {
      if (finalSimulation.fatal) {
        batch.status = "failed";
        batch.error = finalSimulation.message ?? "Solana rejected this batch.";
        emit();
        fatalMessage = batch.error;
        break;
      }
      if (batch.items.length > 1) {
        splitBatch(
          batch,
          finalSimulation.message ??
            "Simulation failed. Retrying with smaller batches.",
        );
        continue;
      }
      batch.status = "failed";
      batch.error =
        finalSimulation.message ?? "Simulation failed for this account.";
      emit();
      continue;
    }

    batch.status = "sending";
    emit();

    let transactionToSend: Transaction;
    try {
      const latest = await connection.getLatestBlockhash("confirmed");
      transactionToSend = buildBatchTransaction(
        batch.items,
        owner,
        treasury,
        feeBps,
        latest.blockhash,
        {
          computeUnitLimit,
          priorityFeeMicroLamports,
        },
      );
    } catch (error) {
      batch.status = "failed";
      batch.error = toUserMessage(error, "run");
      emit();
      fatalMessage = batch.error;
      break;
    }

    let signature: string;
    try {
      signature = await signAndSend(
        serializeUnsignedTransaction(transactionToSend),
      );
      if (!signature) throw new Error("No transaction signature returned.");
    } catch (error) {
      batch.status = "failed";
      batch.error = describeWalletFailure(error);
      emit();
      fatalMessage = batch.error;
      break;
    }

    batch.signature = signature;
    batch.status = "confirming";
    batch.error = undefined;
    emit();

    const outcome = await pollSignature(connection, signature);
    if (outcome.status === "confirmed") {
      batch.status = "confirmed";
      batch.error = undefined;
    } else if (outcome.status === "failed") {
      batch.status = "failed";
      batch.error = outcome.error ?? "Transaction failed on-chain.";
    } else {
      batch.status = "pending";
      batch.error = outcome.error;
    }
    emit();
  }

  let skippedCount = staleSkipped;

  if (fatalMessage) {
    for (const batch of progress) {
      if (batch.status === "queued") {
        batch.status = "skipped";
        batch.error = fatalMessage;
        skippedCount += batch.items.length;
      }
    }
    emit();
  }

  let confirmedGrossLamports = 0n;
  let confirmedFeeLamports = 0n;
  let confirmedNetLamports = 0n;
  let pendingGrossLamports = 0n;
  let pendingFeeLamports = 0n;
  let pendingNetLamports = 0n;
  let confirmedAccountCount = 0;
  let pendingAccountCount = 0;
  let failedBatchCount = 0;

  for (const batch of progress) {
    if (batch.status === "confirmed") {
      confirmedGrossLamports += batch.grossLamports;
      confirmedFeeLamports += batch.feeLamports;
      confirmedNetLamports += batch.netLamports;
      confirmedAccountCount += batch.items.length;
    } else if (batch.status === "pending") {
      pendingGrossLamports += batch.grossLamports;
      pendingFeeLamports += batch.feeLamports;
      pendingNetLamports += batch.netLamports;
      pendingAccountCount += batch.items.length;
    } else if (batch.status === "failed") {
      failedBatchCount += 1;
    }
  }

  const hasConfirmed = confirmedAccountCount > 0;
  const hasPending = pendingAccountCount > 0;
  const hasProblems = failedBatchCount > 0 || skippedCount > 0;

  const status: ExecutionResult["status"] = hasConfirmed
    ? hasProblems || hasPending
      ? "partial"
      : "success"
    : hasPending
      ? "pending"
      : "failed";

  let message: string | undefined = fatalMessage ?? undefined;
  if (!message && status === "failed") {
    message =
      progress.find((batch) => batch.status === "failed")?.error ??
      "None of the selected accounts could be reclaimed.";
  }

  return {
    status,
    batches: progress.map((batch) => ({ ...batch })),
    confirmedGrossLamports,
    confirmedFeeLamports,
    confirmedNetLamports,
    pendingGrossLamports,
    pendingFeeLamports,
    pendingNetLamports,
    confirmedAccountCount,
    pendingAccountCount,
    selectedAccountCount: freshItems.length,
    skippedCount,
    failedBatchCount,
    message,
  };
}
