"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock3,
  ExternalLink,
  History,
  Trash2,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { SOLSCAN_TX_URL } from "@/features/reclaim/constants";
import type { ExecutionStatus } from "@/features/reclaim/types";
import {
  formatCount,
  formatDateTime,
  formatSolWithUnit,
  shortAddress,
} from "@/lib/format";
import {
  clearHistory,
  type HistoryEntry,
  type HistoryTransaction,
} from "./store";
import { useHistory } from "./use-history";

interface HistorySheetProps {
  open: boolean;
  onClose: () => void;
}

const STATUS_META: Record<
  ExecutionStatus,
  {
    label: string;
    tone: "success" | "warning" | "info" | "danger";
    Icon: typeof CheckCircle2;
  }
> = {
  success: { label: "Complete", tone: "success", Icon: CheckCircle2 },
  partial: { label: "Partial", tone: "warning", Icon: TriangleAlert },
  pending: { label: "Pending", tone: "info", Icon: Clock3 },
  failed: { label: "Failed", tone: "danger", Icon: XCircle },
};

const TX_STATUS_META: Record<
  HistoryTransaction["status"],
  { label: string; tone: "success" | "info" | "danger" }
> = {
  confirmed: { label: "Confirmed", tone: "success" },
  pending: { label: "Submitted", tone: "info" },
  failed: { label: "Failed", tone: "danger" },
};

function safeBigInt(value: string): bigint {
  try {
    return BigInt(value);
  } catch {
    return 0n;
  }
}

function HistoryItem({ entry }: { entry: HistoryEntry }) {
  const meta = STATUS_META[entry.status];
  const confirmedNet = safeBigInt(entry.netLamports);
  const pendingNet = safeBigInt(entry.pendingNetLamports);
  const showPendingOnly = confirmedNet === 0n && pendingNet > 0n;

  return (
    <article className="history-entry">
      <header className="history-entry-header">
        <div>
          <time className="history-date" dateTime={new Date(entry.createdAt).toISOString()}>
            {formatDateTime(entry.createdAt)}
          </time>
          <p className="history-wallet">{shortAddress(entry.walletAddress, 6, 6)}</p>
        </div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </header>

      <div className="history-amount">
        <span className="history-amount-label">
          {showPendingOnly ? "Submitted, pending" : "Net received"}
        </span>
        <strong className="history-amount-value">
          {formatSolWithUnit(showPendingOnly ? pendingNet : confirmedNet, 6)}
        </strong>
      </div>

      <dl className="history-breakdown">
        <div>
          <dt>Accounts</dt>
          <dd>{formatCount(entry.accountCount, "account")}</dd>
        </div>
        <div>
          <dt>Reclaimed</dt>
          <dd>{formatSolWithUnit(safeBigInt(entry.grossLamports), 6)}</dd>
        </div>
        <div>
          <dt>Success fee</dt>
          <dd>{formatSolWithUnit(safeBigInt(entry.feeLamports), 6)}</dd>
        </div>
      </dl>

      {!showPendingOnly && pendingNet > 0n && (
        <p className="history-pending-note">
          Plus {formatSolWithUnit(pendingNet, 6)} awaiting confirmation.
        </p>
      )}

      {entry.transactions.length > 0 && (
        <ul className="history-tx-list" aria-label="Transactions">
          {entry.transactions.map((transaction) => {
            const txMeta = TX_STATUS_META[transaction.status];
            return (
              <li className="history-tx" key={transaction.signature}>
                <div className="history-tx-row">
                  <Badge tone={txMeta.tone}>{txMeta.label}</Badge>
                  <a
                    className="tx-link"
                    href={`${SOLSCAN_TX_URL}${transaction.signature}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {shortAddress(transaction.signature, 6, 6)}
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </div>
                <p className="history-tx-meta">
                  {formatCount(transaction.accountCount, "account")} ·{" "}
                  {formatSolWithUnit(safeBigInt(transaction.grossLamports), 6)}{" "}
                  reclaimed
                </p>
                {transaction.error && (
                  <p className="history-tx-error">{transaction.error}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

function HistorySheetBody() {
  const entries = useHistory();
  const [confirmingClear, setConfirmingClear] = useState(false);

  if (entries.length === 0) {
    return (
      <div className="empty-state compact">
        <span className="empty-icon">
          <History size={24} aria-hidden="true" />
        </span>
        <h2 className="empty-title">No reclaims yet</h2>
        <p className="empty-text">
          Completed and submitted runs will show up here with links to Solscan.
        </p>
      </div>
    );
  }

  return (
    <div className="history-content">
      <div className="history-toolbar">
        {confirmingClear ? (
          <div
            className="clear-confirm"
            role="group"
            aria-label="Confirm clearing history"
          >
            <span>Clear all history?</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setConfirmingClear(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                clearHistory();
                setConfirmingClear(false);
              }}
            >
              Clear
            </Button>
          </div>
        ) : (
          <button
            type="button"
            className="text-btn text-btn-danger"
            onClick={() => setConfirmingClear(true)}
          >
            <Trash2 size={14} aria-hidden="true" />
            Clear history
          </button>
        )}
      </div>

      <div className="history-list">
        {entries.map((entry) => (
          <HistoryItem entry={entry} key={entry.id} />
        ))}
      </div>
    </div>
  );
}

export function HistorySheet({ open, onClose }: HistorySheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="This device"
      title="Reclaim history"
      description="Your last 25 reclaim runs, stored only in this browser."
      footer={
        <div className="sheet-actions">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <HistorySheetBody key={open ? "open" : "closed"} />
    </Sheet>
  );
}
