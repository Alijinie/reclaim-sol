import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { createCloseAccountInstruction } from "@solana/spl-token";
import type { TokenAccountItem } from "./types";

export interface BatchBudget {
  computeUnitLimit: number;
  priorityFeeMicroLamports: number;
}

export interface BatchAmounts {
  grossLamports: bigint;
  feeLamports: bigint;
  netLamports: bigint;
}

export function computeFeeLamports(grossLamports: bigint, feeBps: number): bigint {
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10_000) {
    throw new Error("Invalid fee bps.");
  }
  if (grossLamports <= 0n || feeBps === 0) return 0n;
  return (grossLamports * BigInt(feeBps)) / 10_000n;
}

export function calculateBatchAmounts(
  items: readonly TokenAccountItem[],
  feeBps: number,
): BatchAmounts {
  const grossLamports = items.reduce(
    (total, item) => total + item.reclaimableLamports,
    0n,
  );
  const feeLamports = computeFeeLamports(grossLamports, feeBps);
  return {
    grossLamports,
    feeLamports,
    netLamports: grossLamports - feeLamports,
  };
}

export function buildReclaimInstruction(
  item: TokenAccountItem,
  owner: PublicKey,
): TransactionInstruction {
  const account = new PublicKey(item.pubkey);
  const programId = new PublicKey(item.programId);

  if (item.action === "close" || item.action === "unwrap") {
    return createCloseAccountInstruction(account, owner, owner, [], programId);
  }

  if (item.action === "withdraw") {
    return new TransactionInstruction({
      programId,
      keys: [
        { pubkey: account, isSigner: false, isWritable: true },
        { pubkey: owner, isSigner: false, isWritable: true },
        { pubkey: owner, isSigner: true, isWritable: false },
      ],
      data: Buffer.from([38]),
    });
  }

  throw new Error("This account can't be reclaimed.");
}

export function buildBatchInstructions(
  items: readonly TokenAccountItem[],
  owner: PublicKey,
  treasury: PublicKey,
  feeBps: number,
  budget: BatchBudget | null,
): TransactionInstruction[] {
  if (items.length === 0) throw new Error("A batch needs at least one account.");

  const { grossLamports, feeLamports } = calculateBatchAmounts(items, feeBps);
  if (feeLamports > grossLamports) {
    throw new Error("The fee can't exceed the reclaimed amount.");
  }

  const instructions: TransactionInstruction[] = [];

  if (budget) {
    instructions.push(
      ComputeBudgetProgram.setComputeUnitLimit({
        units: budget.computeUnitLimit,
      }),
      ComputeBudgetProgram.setComputeUnitPrice({
        microLamports: budget.priorityFeeMicroLamports,
      }),
    );
  }

  for (const item of items) {
    instructions.push(buildReclaimInstruction(item, owner));
  }

  if (feeLamports > 0n) {
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: owner,
        toPubkey: treasury,
        lamports: feeLamports,
      }),
    );
  }

  return instructions;
}

export function buildBatchTransaction(
  items: readonly TokenAccountItem[],
  owner: PublicKey,
  treasury: PublicKey,
  feeBps: number,
  recentBlockhash: string,
  budget: BatchBudget | null,
): Transaction {
  const transaction = new Transaction({ feePayer: owner, recentBlockhash });
  transaction.add(...buildBatchInstructions(items, owner, treasury, feeBps, budget));
  return transaction;
}

export function serializeUnsignedTransaction(transaction: Transaction): Buffer {
  return transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });
}
