"use client";

import { useState } from "react";
import { ExternalLink, LogOut, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Sheet } from "@/components/ui/sheet";
import { publicConfig } from "@/lib/env";
import { useWallet } from "./wallet-provider";

interface WalletSheetProps {
  open: boolean;
  onClose: () => void;
}

export function WalletSheet({ open, onClose }: WalletSheetProps) {
  const {
    address,
    isBridgeAvailable,
    isConnected,
    isConnecting,
    connect,
    disconnect,
  } = useWallet();
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const handleConnect = async () => {
    const connected = await connect();
    if (connected) onClose();
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    try {
      await disconnect();
      onClose();
    } finally {
      setIsDisconnecting(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="Account"
      title="Alien wallet"
      description="Your Solana wallet inside Alien."
      footer={
        <div className="sheet-actions">
          {isConnected && address ? (
            <>
              <Button
                variant="secondary"
                onClick={() => void handleDisconnect()}
                loading={isDisconnecting}
              >
                {!isDisconnecting && <LogOut size={16} aria-hidden="true" />}
                Disconnect
              </Button>
              <Button onClick={onClose}>Done</Button>
            </>
          ) : (
            <Button variant="secondary" fullWidth onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      }
    >
      {isConnected && address ? (
        <div className="wallet-sheet-content">
          <div className="wallet-identity">
            <span className="wallet-avatar" aria-hidden="true">
              <Wallet size={22} />
            </span>
            <div>
              <p className="wallet-state">
                <span className="wallet-dot" aria-hidden="true" />
                Connected
              </p>
              <p className="wallet-network">Solana mainnet</p>
            </div>
          </div>

          <div className="address-box">
            <div className="address-box-text">
              <span className="address-box-label">Wallet address</span>
              <code className="address-code" title={address}>
                {address}
              </code>
            </div>
            <CopyButton text={address} compact />
          </div>

          <div className="info-note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              Alien signs every transaction inside the wallet. Reclaim SOL never
              asks for your seed phrase or private key.
            </p>
          </div>
        </div>
      ) : isBridgeAvailable ? (
        <div className="wallet-sheet-content">
          <div className="empty-state compact">
            <span className="empty-icon">
              <Wallet size={24} aria-hidden="true" />
            </span>
            <h2 className="empty-title">Connect your Alien wallet</h2>
            <p className="empty-text">
              Reclaim SOL scans the wallet that&apos;s connected in Alien. No
              signature is needed just to scan.
            </p>
          </div>
          <Button
            fullWidth
            size="lg"
            onClick={() => void handleConnect()}
            loading={isConnecting}
          >
            {!isConnecting && <Wallet size={17} aria-hidden="true" />}
            Connect Alien wallet
          </Button>
        </div>
      ) : (
        <div className="wallet-sheet-content">
          <div className="empty-state compact">
            <span className="empty-icon">
              <ExternalLink size={24} aria-hidden="true" />
            </span>
            <h2 className="empty-title">Open Reclaim SOL in Alien</h2>
            <p className="empty-text">
              Wallet access and transaction signing happen inside the Alien app.
            </p>
          </div>
          <a
            className="btn btn-primary btn-lg btn-full"
            href={publicConfig.deeplink}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={17} aria-hidden="true" />
            Open in Alien
          </a>
        </div>
      )}
    </Sheet>
  );
}
