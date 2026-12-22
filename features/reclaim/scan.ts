import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAMS } from "./constants";
import { createRpcConnection, isAbortError } from "./rpc";
import { classifyTokenAccounts, type RawTokenAccount } from "./token-accounts";
import type { ScanResult } from "./types";

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("The request was cancelled.", "AbortError");
  }
}

export async function scanWallet(
  ownerAddress: string,
  options: { signal?: AbortSignal } = {},
): Promise<ScanResult> {
  const { signal } = options;
  throwIfAborted(signal);

  const owner = new PublicKey(ownerAddress);
  const connection = createRpcConnection();
  const rentCache = new Map<number, Promise<bigint>>();

  const getRent = (space: number): Promise<bigint> => {
    const cached = rentCache.get(space);
    if (cached) return cached;
    const request = connection
      .getMinimumBalanceForRentExemption(space, "confirmed")
      .then((lamports) => BigInt(lamports));
    rentCache.set(space, request);
    return request;
  };

  try {
    const [splAccounts, token2022Accounts, walletSolLamports] =
      await Promise.all([
        connection.getParsedTokenAccountsByOwner(
          owner,
          { programId: new PublicKey(TOKEN_PROGRAMS[0].id) },
          "confirmed",
        ),
        connection.getParsedTokenAccountsByOwner(
          owner,
          { programId: new PublicKey(TOKEN_PROGRAMS[1].id) },
          "confirmed",
        ),
        connection.getBalance(owner, "confirmed"),
      ]);

    throwIfAborted(signal);

    const rawAccounts: RawTokenAccount[] = [
      ...splAccounts.value,
      ...token2022Accounts.value,
    ].map((entry) => ({
      pubkey: entry.pubkey.toBase58(),
      programId: entry.account.owner.toBase58(),
      lamports: BigInt(entry.account.lamports),
      space: entry.account.data.space,
      parsed: entry.account.data.parsed,
    }));

    const items = await classifyTokenAccounts(
      rawAccounts,
      owner.toBase58(),
      getRent,
    );

    throwIfAborted(signal);

    return {
      items,
      walletSolLamports: BigInt(walletSolLamports),
      scannedAt: Date.now(),
      totalAccounts: items.length,
    };
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw error;
  }
}
