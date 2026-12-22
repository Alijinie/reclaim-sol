"use client";

import {
  Banknote,
  Coins,
  Info,
  PackageOpen,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  formatBpsPercent,
  formatCount,
  formatSol,
  formatSolWithUnit,
} from "@/lib/format";
import { TokenAvatar } from "./token-avatar";
import {
  BASE_NETWORK_FEE_LAMPORTS,
  MIN_RECOMMENDED_SOL_FOR_FEES,
} from "./constants";
import type { TokenAccountItem } from "./types";

interface ReviewSheetProps {
  open: boolean;
  onClose: () => void;
  items: TokenAccountItem[];
  feeBps: number;
  grossLamports: bigint;
  feeLamports: bigint;
  netLamports: bigint;
  walletSolLamports: bigint;
  estimatedBatchCount: number | null;
  onConfirm: () => void;
}

const ACTION_LABELS = {
  close: "Close account",
  withdraw: "Withdraw excess",
  unwrap: "Unwrap wSOL",
} as const;

export function ReviewSheet({
  open,
  onClose,
  items,
  feeBps,
  grossLamports,
  feeLamports,
  netLamports,
  walletSolLamports,
  estimatedBatchCount,
  onConfirm,
}: ReviewSheetProps) {
  const feePercent = formatBpsPercent(feeBps);
  const emptyCount = items.filter((item) => item.action === "close").length;
  const withdrawCount = items.filter((item) => item.action === "withdraw").length;
  const unwrapCount = items.filter((item) => item.action === "unwrap").length;

  const batchCount = Math.max(1, estimatedBatchCount ?? 1);
  const baseNetworkFee = BASE_NETWORK_FEE_LAMPORTS * BigInt(batchCount);
  const coversBaseFee = walletSolLamports >= baseNetworkFee;
  const lowFeeBuffer = walletSolLamports < MIN_RECOMMENDED_SOL_FOR_FEES;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="Step 1 of 2"
      title="Review your reclaim"
      description="Check the amounts before Alien asks you to approve each transaction."
      footer={
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            className="grow"
            onClick={onConfirm}
            disabled={items.length === 0}
          >
            <ShieldCheck size={17} aria-hidden="true" />
            Confirm &amp; reclaim
          </Button>
        </div>
      }
    >
      <div className="review-content">
        <div className="review-total-card">
          <p className="review-total-label">Estimated to land in your wallet</p>
          <p className="review-total-value">
            {formatSolWithUnit(netLamports, 6)}
          </p>
          <p className="review-total-caption">
            From {formatCount(items.length, "selected account")}
          </p>
        </div>

        <dl className="review-breakdown">
          <div>
            <dt>Reclaimable rent</dt>
            <dd className="amount-positive">
              +{formatSolWithUnit(grossLamports, 6)}
            </dd>
          </div>
          <div>
            <dt>Reclaim SOL fee ({feePercent})</dt>
            <dd>−{formatSolWithUnit(feeLamports, 6)}</dd>
          </div>
          <div className="review-breakdown-total">
            <dt>You receive</dt>
            <dd>{formatSolWithUnit(netLamports, 6)}</dd>
          </div>
          <div className="review-breakdown-network">
            <dt>
              Solana network fee
              {estimatedBatchCount === null ? "" : ` (${formatCount(batchCount, "transaction")})`}
            </dt>
            <dd>
              ~{formatSolWithUnit(baseNetworkFee, 6)}
              <span>paid to Solana from your wallet</span>
            </dd>
          </div>
        </dl>

        {!coversBaseFee ? (
          <div className="callout callout-danger" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <p className="callout-title">Not enough SOL for network fees</p>
              <p className="callout-text">
                This wallet needs about {formatSolWithUnit(baseNetworkFee, 6)}{" "}
                of existing SOL to submit this run. Add SOL, then refresh the
                scan.
              </p>
            </div>
          </div>
        ) : lowFeeBuffer ? (
          <div className="callout callout-warning">
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <p className="callout-title">Low SOL for network fees</p>
              <p className="callout-text">
                Your wallet has {formatSolWithUnit(walletSolLamports, 6)} for
                fees. Keeping at least 0.005 SOL covers base fees and a small
                priority fee while transactions confirm.
              </p>
            </div>
          </div>
        ) : null}

        <div className="callout callout-info">
          <Info size={18} aria-hidden="true" />
          <p className="callout-text">
            The {feePercent} fee is paid to the treasury in the same transaction
            as each batch. If a batch fails before landing, no app fee is
            charged for it. Network fees are still paid to Solana.
          </p>
        </div>

        <section className="review-accounts" aria-labelledby="review-accounts-title">
          <div className="review-accounts-header">
            <h2 id="review-accounts-title" className="review-accounts-title">
              Selected accounts
            </h2>
            <span className="review-count">{items.length}</span>
          </div>

          <ul className="review-chips">
            {emptyCount > 0 && (
              <li>
                <PackageOpen size={14} aria-hidden="true" />
                {formatCount(emptyCount, "empty account")}
              </li>
            )}
            {withdrawCount > 0 && (
              <li>
                <Banknote size={14} aria-hidden="true" />
                {formatCount(withdrawCount, "excess account")}
              </li>
            )}
            {unwrapCount > 0 && (
              <li>
                <Coins size={14} aria-hidden="true" />
                {formatCount(unwrapCount, "wSOL account")}
              </li>
            )}
          </ul>

          <ul className="review-list">
            {items.map((item) => (
              <li className="review-row" key={item.pubkey}>
                <TokenAvatar item={item} />
                <div className="review-row-main">
                  <span className="review-row-title">{item.mintLabel}</span>
                  <span className="review-row-meta">
                    {item.action === "none"
                      ? "Skip"
                      : ACTION_LABELS[item.action]}
                    {item.program === "token-2022" ? " · Token-2022" : ""}
                  </span>
                </div>
                <span className="review-row-amount">
                  +{formatSol(item.reclaimableLamports, 6)} SOL
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
