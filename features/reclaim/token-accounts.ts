import { formatTokenAmount } from "@/lib/format";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAMS,
  WSOL_MINT,
} from "./constants";
import { getMintMeta } from "./known-mints";
import type { ReclaimAction, TokenAccountItem, TokenProgram } from "./types";

export interface RawTokenAccount {
  pubkey: string;
  programId: string;
  lamports: bigint;
  space: number;
  parsed: unknown;
}

export type RentLookup = (space: number) => Promise<bigint>;

interface ParsedTokenInfo {
  mint: string;
  owner: string;
  state: string;
  isNative: boolean;
  amountRaw: string;
  decimals: number;
  uiAmountString: string | null;
  closeAuthority: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseTokenInfo(parsed: unknown): ParsedTokenInfo | null {
  if (!isRecord(parsed)) return null;
  if (parsed.type !== "account") return null;
  const info = parsed.info;
  if (!isRecord(info)) return null;

  const mint = readString(info.mint);
  const owner = readString(info.owner);
  const state = readString(info.state);
  const tokenAmount = info.tokenAmount;
  if (
    !mint ||
    !owner ||
    !state ||
    !isRecord(tokenAmount) ||
    typeof tokenAmount.amount !== "string" ||
    !/^\d+$/.test(tokenAmount.amount) ||
    typeof tokenAmount.decimals !== "number" ||
    !Number.isInteger(tokenAmount.decimals) ||
    tokenAmount.decimals < 0 ||
    tokenAmount.decimals > 18
  ) {
    return null;
  }

  return {
    mint,
    owner,
    state,
    isNative: info.isNative === true,
    amountRaw: tokenAmount.amount,
    decimals: tokenAmount.decimals,
    uiAmountString:
      typeof tokenAmount.uiAmountString === "string"
        ? tokenAmount.uiAmountString
        : null,
    closeAuthority: readString(info.closeAuthority),
  };
}

function getProgram(pubkey: string): TokenProgram | null {
  if (pubkey === TOKEN_2022_PROGRAM_ID) return "token-2022";
  if (pubkey === TOKEN_PROGRAMS[0].id) return "spl-token";
  return null;
}

function getProgramLabel(programId: string): string {
  return (
    TOKEN_PROGRAMS.find((program) => program.id === programId)?.label ??
    "Unknown token program"
  );
}

export async function classifyTokenAccounts(
  rawAccounts: RawTokenAccount[],
  walletAddress: string,
  getRent: RentLookup,
): Promise<TokenAccountItem[]> {
  const seen = new Set<string>();
  const items: TokenAccountItem[] = [];

  for (const raw of rawAccounts) {
    if (seen.has(raw.pubkey)) continue;
    seen.add(raw.pubkey);

    const program = getProgram(raw.programId);
    const programLabel = getProgramLabel(raw.programId);
    const info = parseTokenInfo(raw.parsed);
    const mint = info?.mint ?? "";
    const meta = getMintMeta(mint || raw.pubkey);

    const base = {
      pubkey: raw.pubkey,
      programId: raw.programId,
      program: program ?? "spl-token",
      programLabel,
      mint,
      mintLabel: info ? meta.label : "Unknown token",
      mintColor: info ? meta.color : "#6B7C72",
      mintTextColor: info ? meta.textColor : "#FFFFFF",
      tokenBalance: info
        ? (info.uiAmountString ??
          formatTokenAmount(info.amountRaw, info.decimals))
        : "—",
      tokenBalanceRaw: info?.amountRaw ?? "0",
      decimals: info?.decimals ?? 0,
      lamports: raw.lamports,
      reclaimableLamports: 0n,
      action: "none" as ReclaimAction,
      selectable: false,
      defaultSelected: false,
      frozen: info?.state === "frozen",
      isNative: info ? info.isNative || info.mint === WSOL_MINT : false,
      closeAuthority: info?.closeAuthority ?? null,
    };

    if (!program || !info) {
      items.push({
        ...base,
        attention:
          "This token account uses a layout Reclaim SOL can't read safely yet.",
      });
      continue;
    }

    if (info.state !== "initialized" && info.state !== "frozen") {
      items.push({
        ...base,
        attention: "This token account isn't initialized.",
      });
      continue;
    }

    if (info.owner !== walletAddress) {
      items.push({
        ...base,
        attention: "This account is owned by a different address.",
      });
      continue;
    }

    const hasForeignCloseAuthority =
      info.closeAuthority !== null && info.closeAuthority !== walletAddress;
    const isEmpty = info.amountRaw === "0";
    const isNative = info.isNative || info.mint === WSOL_MINT;

    if (isEmpty) {
      if (info.state === "frozen") {
        items.push({
          ...base,
          attention: "Frozen accounts can't be closed until they're thawed.",
        });
        continue;
      }
      if (hasForeignCloseAuthority) {
        items.push({
          ...base,
          attention: "Another address controls closing this account.",
        });
        continue;
      }
      if (raw.lamports <= 0n) {
        items.push({
          ...base,
          reason: "There's no SOL in this account to reclaim.",
        });
        continue;
      }

      items.push({
        ...base,
        action: "close",
        reclaimableLamports: raw.lamports,
        selectable: true,
        defaultSelected: true,
      });
      continue;
    }

    if (isNative) {
      if (info.state === "frozen") {
        items.push({
          ...base,
          attention: "Frozen wSOL accounts can't be unwrapped until thawed.",
        });
        continue;
      }
      if (hasForeignCloseAuthority) {
        items.push({
          ...base,
          attention: "Another address controls closing this wSOL account.",
        });
        continue;
      }

      items.push({
        ...base,
        action: "unwrap",
        isNative: true,
        reclaimableLamports: raw.lamports,
        selectable: true,
        defaultSelected: false,
      });
      continue;
    }

    if (!Number.isInteger(raw.space) || raw.space < 0) {
      items.push({
        ...base,
        attention: "Couldn't read this account's data size.",
      });
      continue;
    }

    const rentReserve = await getRent(raw.space);
    const excess =
      raw.lamports > rentReserve ? raw.lamports - rentReserve : 0n;

    if (excess === 0n) {
      items.push({
        ...base,
        reason: "Only the rent reserve is left in this account.",
      });
      continue;
    }

    items.push({
      ...base,
      action: "withdraw",
      reclaimableLamports: excess,
      selectable: true,
      defaultSelected: true,
    });
  }

  return items;
}
