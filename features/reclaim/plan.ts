import { PublicKey } from "@solana/web3.js";
import {
  MAX_TX_BYTES,
  PREVIEW_COMPUTE_LIMIT,
  PREVIEW_PRIORITY_FEE_MICROLAMPORTS,
  TARGET_TX_BYTES,
} from "./constants";
import {
  buildBatchTransaction,
  calculateBatchAmounts,
  serializeUnsignedTransaction,
} from "./instructions";
import type { ReclaimBatch, TokenAccountItem } from "./types";

export class BatchSizeError extends Error {
  readonly pubkey: string;
  readonly size: number;

  constructor(item: TokenAccountItem, size: number) {
    super("A token account needs more space than a Solana transaction allows.");
    this.name = "BatchSizeError";
    this.pubkey = item.pubkey;
    this.size = size;
  }
}

export function createBatch(
  id: string,
  items: TokenAccountItem[],
  feeBps: number,
): ReclaimBatch {
  const amounts = calculateBatchAmounts(items, feeBps);
  return {
    id,
    items,
    grossLamports: amounts.grossLamports,
    feeLamports: amounts.feeLamports,
    netLamports: amounts.netLamports,
  };
}

export function planBatches(
  items: readonly TokenAccountItem[],
  owner: PublicKey,
  treasury: PublicKey,
  feeBps: number,
): ReclaimBatch[] {
  const eligible = items.filter(
    (item) => item.selectable && item.reclaimableLamports > 0n,
  );
  if (eligible.length === 0) return [];

  const previewBlockhash = PublicKey.default.toBase58();
  const batches: ReclaimBatch[] = [];
  let current: TokenAccountItem[] = [];
  let nextId = 1;

  const measure = (trial: TokenAccountItem[]): number => {
    const transaction = buildBatchTransaction(
      trial,
      owner,
      treasury,
      feeBps,
      previewBlockhash,
      {
        computeUnitLimit: PREVIEW_COMPUTE_LIMIT,
        priorityFeeMicroLamports: PREVIEW_PRIORITY_FEE_MICROLAMPORTS,
      },
    );
    return serializeUnsignedTransaction(transaction).length;
  };

  const flush = () => {
    if (current.length === 0) return;
    batches.push(createBatch(`b${nextId}`, current, feeBps));
    nextId += 1;
    current = [];
  };

  for (const item of eligible) {
    if (current.length === 0) {
      const singleSize = measure([item]);
      if (singleSize > MAX_TX_BYTES) {
        throw new BatchSizeError(item, singleSize);
      }
      current = [item];
      continue;
    }

    const trial = [...current, item];
    if (measure(trial) <= TARGET_TX_BYTES) {
      current = trial;
      continue;
    }

    flush();
    const singleSize = measure([item]);
    if (singleSize > MAX_TX_BYTES) {
      throw new BatchSizeError(item, singleSize);
    }
    current = [item];
  }

  flush();
  return batches;
}
