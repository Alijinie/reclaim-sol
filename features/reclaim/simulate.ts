import type { Transaction } from "@solana/web3.js";
import { rpcCall } from "./rpc";
import { serializeUnsignedTransaction } from "./instructions";

interface SimulateValue {
  err: unknown;
  logs?: string[] | null;
  unitsConsumed?: number;
}

interface SimulateRpcResult {
  context?: { slot?: number };
  value?: SimulateValue;
}

export interface SimulationOutcome {
  ok: boolean;
  message?: string;
  fatal?: boolean;
  unitsConsumed?: number;
}

const TOKEN_ERROR_MESSAGES: Record<number, string> = {
  0: "The token account isn't rent exempt.",
  1: "The token account doesn't have enough funds for this operation.",
  3: "The token account's mint doesn't match.",
  4: "The token account's owner doesn't match this wallet.",
  9: "The token account isn't initialized.",
  10: "The token program doesn't allow excess-lamport withdrawal on wSOL accounts.",
  11: "The token account still holds a token balance.",
  13: "The token account's state is invalid.",
  15: "This authority change isn't supported.",
  17: "The token account is frozen.",
};

function describeInstructionError(detail: unknown): string {
  if (typeof detail === "string") {
    switch (detail) {
      case "InsufficientFunds":
        return "There isn't enough SOL in your wallet to complete this transaction.";
      case "InvalidAccountData":
        return "A token account has data this program can't process.";
      case "UninitializedAccount":
        return "An account in this transaction isn't initialized.";
      case "AccountAlreadyInitialized":
        return "An account in this transaction is already initialized.";
      case "InvalidInstructionData":
        return "The token program rejected this account's instruction.";
      case "InvalidAccountOwner":
      case "AccountOwnedByWrongProgram":
        return "A token account is owned by an unexpected program.";
      case "AccountBorrowFailed":
      case "AccountBorrowOutstanding":
        return "A token account couldn't be processed in this batch.";
      default:
        return "Solana rejected one of the instructions in this batch.";
    }
  }

  if (detail && typeof detail === "object") {
    const record = detail as Record<string, unknown>;
    const custom = record.Custom;
    if (typeof custom === "number") {
      return (
        TOKEN_ERROR_MESSAGES[custom] ??
        `The token program rejected this account (code ${custom}).`
      );
    }
    if (typeof custom === "string" && /^\d+$/.test(custom)) {
      const code = Number(custom);
      return (
        TOKEN_ERROR_MESSAGES[code] ??
        `The token program rejected this account (code ${code}).`
      );
    }
  }

  return "Solana rejected one of the instructions in this batch.";
}

function extractLogReason(logs: string[] | null | undefined): string | null {
  if (!logs) return null;
  for (let index = logs.length - 1; index >= 0; index -= 1) {
    const line = logs[index];
    const match = line.match(/(?:Program log: )?Error: (.+)$/);
    if (match?.[1]) {
      return match[1].slice(0, 180);
    }
  }
  return null;
}

export function describeTransactionError(
  error: unknown,
  logs?: string[] | null,
): { message: string; fatal: boolean } {
  if (typeof error === "string") {
    switch (error) {
      case "BlockhashNotFound":
        return {
          message: "The transaction blockhash expired. Try again.",
          fatal: false,
        };
      case "InsufficientFundsForFee":
        return {
          message:
            "Your wallet doesn't have enough SOL to pay Solana network fees. Add a little SOL and try again.",
          fatal: true,
        };
      case "InsufficientFundsForRent":
        return {
          message:
            "Your wallet doesn't have enough SOL for rent and network fees. Add a little SOL and try again.",
          fatal: true,
        };
      case "AccountNotFound":
        return {
          message: "An account in this batch no longer exists.",
          fatal: false,
        };
      case "ProgramFailedToComplete":
        return {
          message: "A token program ran out of compute or failed to complete.",
          fatal: false,
        };
      default:
        return {
          message: extractLogReason(logs) ?? "Solana rejected this batch.",
          fatal: false,
        };
    }
  }

  if (error && typeof error === "object" && "InstructionError" in error) {
    const instructionError = (error as { InstructionError?: unknown })
      .InstructionError;
    if (Array.isArray(instructionError)) {
      const detail = instructionError[1];
      const message = describeInstructionError(detail);
      return {
        message,
        fatal: detail === "InsufficientFunds",
      };
    }
  }

  return {
    message:
      extractLogReason(logs) ??
      "Solana rejected this batch during simulation.",
    fatal: false,
  };
}

export async function simulateTransaction(
  transaction: Transaction,
): Promise<SimulationOutcome> {
  const encoded = serializeUnsignedTransaction(transaction).toString("base64");
  const result = await rpcCall<SimulateRpcResult>("simulateTransaction", [
    encoded,
    {
      encoding: "base64",
      commitment: "confirmed",
      sigVerify: false,
      replaceRecentBlockhash: true,
    },
  ]);

  const value = result?.value;
  if (!value) {
    return {
      ok: false,
      message: "Simulation returned no result. Try again.",
      fatal: false,
    };
  }

  if (value.err) {
    const description = describeTransactionError(value.err, value.logs);
    return {
      ok: false,
      message: description.message,
      fatal: description.fatal,
    };
  }

  return {
    ok: true,
    unitsConsumed:
      typeof value.unitsConsumed === "number" &&
      Number.isFinite(value.unitsConsumed)
        ? value.unitsConsumed
        : undefined,
  };
}
