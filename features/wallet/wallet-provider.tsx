"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAlien } from "@alien-id/miniapps-react";
import { AlienSolanaWallet } from "@alien-id/miniapps-solana-provider";
import type { WalletAccount } from "@wallet-standard/base";
import bs58 from "bs58";
import toast from "react-hot-toast";
import { describeWalletError } from "./errors";

interface WalletContextValue {
  account: WalletAccount | null;
  address: string | null;
  isBridgeAvailable: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  connect: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  signAndSend: (transaction: Uint8Array) => Promise<string>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { isBridgeAvailable } = useAlien();
  const [wallet] = useState(() => new AlienSolanaWallet());
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!isBridgeAvailable) return;

    const events = wallet.features["standard:events"];
    const unsubscribe = events.on("change", (change) => {
      const nextAccounts = change.accounts ?? [];
      setAccount(nextAccounts[0] ?? null);
    });

    let cancelled = false;
    wallet.features["standard:connect"]
      .connect({ silent: true })
      .then((result) => {
        if (cancelled) return;
        setAccount(result.accounts[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setAccount(null);
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isBridgeAvailable, wallet]);

  const connect = useCallback(async (): Promise<boolean> => {
    if (!isBridgeAvailable) {
      toast.error("Open this app inside Alien to connect your wallet.");
      return false;
    }
    if (busyRef.current) return false;

    busyRef.current = true;
    setIsConnecting(true);
    try {
      const result = await wallet.features["standard:connect"].connect();
      const nextAccount = result.accounts[0] ?? null;
      setAccount(nextAccount);
      return nextAccount !== null;
    } catch (error) {
      toast.error(
        describeWalletError(
          error,
          "Couldn't connect your Alien wallet. Please try again.",
        ),
      );
      return false;
    } finally {
      busyRef.current = false;
      setIsConnecting(false);
    }
  }, [isBridgeAvailable, wallet]);

  const disconnect = useCallback(async (): Promise<void> => {
    if (busyRef.current) return;

    busyRef.current = true;
    setIsConnecting(true);
    try {
      await wallet.features["standard:disconnect"].disconnect();
      setAccount(null);
    } catch (error) {
      toast.error(
        describeWalletError(
          error,
          "Couldn't disconnect your Alien wallet. Please try again.",
        ),
      );
    } finally {
      busyRef.current = false;
      setIsConnecting(false);
    }
  }, [wallet]);

  const signAndSend = useCallback(
    async (transaction: Uint8Array): Promise<string> => {
      if (!isBridgeAvailable) {
        throw new Error("Alien wallet bridge is not available.");
      }
      if (!account) {
        throw new Error("Connect your Alien wallet first.");
      }

      const [output] = await wallet.features[
        "solana:signAndSendTransaction"
      ].signAndSendTransaction({
        account,
        chain: "solana:mainnet",
        transaction,
        options: {
          skipPreflight: true,
          maxRetries: 0,
          preflightCommitment: "confirmed",
          commitment: "confirmed",
        },
      });

      if (!output?.signature) {
        throw new Error("Alien didn't return a transaction signature.");
      }

      return bs58.encode(output.signature);
    },
    [account, isBridgeAvailable, wallet],
  );

  const value = useMemo<WalletContextValue>(() => {
    const address = isBridgeAvailable && account ? account.address : null;
    return {
      account: address ? account : null,
      address,
      isBridgeAvailable,
      isConnected: address !== null,
      isConnecting,
      connect,
      disconnect,
      signAndSend,
    };
  }, [
    account,
    connect,
    disconnect,
    isBridgeAvailable,
    isConnecting,
    signAndSend,
  ]);

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error("useWallet must be used within a WalletProvider.");
  }
  return context;
}
