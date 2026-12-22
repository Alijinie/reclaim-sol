"use client";

import { ChevronDown, ExternalLink, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { publicConfig } from "@/lib/env";
import { shortAddress } from "@/lib/format";
import { useWallet } from "./wallet-provider";

export function WalletButton({ onOpen }: { onOpen: () => void }) {
  const { address, isBridgeAvailable, isConnected, isConnecting, connect } =
    useWallet();

  if (!isBridgeAvailable) {
    return (
      <a
        className="btn btn-secondary btn-sm wallet-open-link"
        href={publicConfig.deeplink}
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLink size={15} aria-hidden="true" />
        <span>Open in Alien</span>
      </a>
    );
  }

  if (isConnected && address) {
    return (
      <button
        type="button"
        className="wallet-chip"
        onClick={onOpen}
        aria-label={`Wallet ${shortAddress(address)}`}
      >
        <span className="wallet-dot" aria-hidden="true" />
        <span className="wallet-chip-address">{shortAddress(address, 4, 4)}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
    );
  }

  return (
    <Button
      size="sm"
      onClick={() => void connect()}
      loading={isConnecting}
      className="wallet-connect-btn"
    >
      {!isConnecting && <Wallet size={15} aria-hidden="true" />}
      Connect
    </Button>
  );
}
