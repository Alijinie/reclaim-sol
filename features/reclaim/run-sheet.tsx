"use client";

import type { ComponentType } from "react";
import {
  CheckCircle2,
  Clock3,
  ExternalLink,
  Layers,
  TriangleAlert,
  XCircle,
  type LucideProps,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import {
  formatCount,
  formatSolWithUnit,
  shortAddress,
} from "@/lib/format";
import { SOLSCAN_TX_URL } from "./constants";
import type {
  BatchProgress,
  BatchStatus,
  ExecutionResult,
} from "./types";

interface RunSheetProps {
  open: boolean;
  progress: BatchProgress[];
  result: ExecutionResult | null;
  onClose: () => void;
}

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent" | "info";

interface StatusMeta {
  label: string;
  tone: BadgeTone;
  Icon?: ComponentType<LucideProps>;
  busy?: boolean;
}

const BATCH_STATUS_META: Record<BatchStatus, StatusMeta> = {
  queued: { label: "Queued", tone: "neutral", busy: true },
  simulating: { label: "Simulating", tone: "info", busy: true },
  sending: { label: "Waiting for Alien", tone: "info", busy: true },
  confirming: { label: "Confirming", tone: "info", busy: true },
  confirmed: { label: "Confirmed", tone: "success", Icon: CheckCircle2 },
  pending: { label: "Confirmation pending", tone: "warning", Icon: Clock3 },
  failed: { label: "Failed", tone: "danger", Icon: XCircle },
  split: { label: "Retrying smaller", tone: "warning", Icon: Layers },
  skipped: { label: "Skipped", tone: "neutral", Icon: XCircle },
};

interface ResultPresentation {
  eyebrow: string;
  title: string;
  description: string;
  tone: "success" | "warning" | "info" | "danger";
  Icon: ComponentType<LucideProps>;
  amountLabel: string;
}

function getResultPresentation(result: ExecutionResult): ResultPresentation {
  const pendingNet = formatSolWithUnit(result.pendingNetLamports, 6);

  if (result.status === "success") {
    return {
      eyebrow: "Step 2 of 2",
      title: "Reclaim complete",
      description: result.message
        ? result.message
        : "Confirmed on Solana. The reclaimed SOL is now in your wallet.",
      tone: "success",
      Icon: CheckCircle2,
      amountLabel: "Net received",
    };
  }
  if (result.status === "partial") {
    return {
      eyebrow: "Step 2 of 2",
      title: "Reclaim partially complete",
      description:
        "Some batches were confirmed, while others need attention. Only confirmed amounts are counted as received.",
      tone: "warning",
      Icon: TriangleAlert,
      amountLabel: "Net received",
    };
  }
  if (result.status === "pending") {
    return {
      eyebrow: "Step 2 of 2",
      title: "Reclaim submitted",
      description: `Solana didn't confirm within 90 seconds. The transaction may still land, so check Solscan before retrying. ${pendingNet} is pending.`,
      tone: "info",
      Icon: Clock3,
      amountLabel: "Pending net amount",
    };
  }
  return {
    eyebrow: "Step 2 of 2",
    title: "Reclaim failed",
    description:
      result.message ??
      "No transactions were confirmed. Reclaim SOL did not charge an app fee.",
    tone: "danger",
    Icon: XCircle,
    amountLabel: "Net received",
  };
}

function BatchRow({
  batch,
  index,
}: {
  batch: BatchProgress;
  index: number;
}) {
  const meta = BATCH_STATUS_META[batch.status];
  const showAmounts = batch.status !== "split" && batch.status !== "skipped";

  return (
    <li className={cn("run-batch", `run-batch-${batch.status}`)}>
      <span className="run-batch-icon" aria-hidden="true">
        {meta.busy ? (
          <Spinner size={18} />
        ) : meta.Icon ? (
          <meta.Icon size={19} strokeWidth={2.1} />
        ) : null}
      </span>

      <div className="run-batch-main">
        <div className="run-batch-top">
          <span className="run-batch-title">
            Batch {index + 1}
            <span className="run-batch-accounts">
              · {formatCount(batch.items.length, "account")}
            </span>
          </span>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>

        {showAmounts && (
          <p className="run-batch-meta">
            Net {formatSolWithUnit(batch.netLamports, 6)} · Fee{" "}
            {formatSolWithUnit(batch.feeLamports, 6)}
          </p>
        )}

        {batch.status === "skipped" && (
          <p className="run-batch-meta">Not submitted.</p>
        )}

        {batch.error && <p className="run-batch-error">{batch.error}</p>}

        {batch.signature && (
          <a
            className="tx-link"
            href={`${SOLSCAN_TX_URL}${batch.signature}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {shortAddress(batch.signature, 6, 6)}
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
      </div>
    </li>
  );
}

function RunningPanel({
  progress,
  activeBatchCount,
  settledBatchCount,
}: {
  progress: BatchProgress[];
  activeBatchCount: number;
  settledBatchCount: number;
}) {
  const hasOpenBatch = progress.some(
    (batch) =>
      batch.status === "simulating" ||
      batch.status === "sending" ||
      batch.status === "confirming",
  );
  const percent =
    activeBatchCount > 0
      ? Math.min(100, Math.round((settledBatchCount / activeBatchCount) * 100))
      : 0;

  return (
    <div className="run-live">
      <div className="run-live-card">
        <span className="run-live-icon" aria-hidden="true">
          <Spinner size={22} />
        </span>
        <div>
          <p className="run-live-title" aria-live="polite">
            {hasOpenBatch
              ? "Waiting for Alien and Solana"
              : "Preparing the next batch"}
          </p>
          <p className="run-live-text">
            {settledBatchCount} of {activeBatchCount}{" "}
            {activeBatchCount === 1 ? "batch" : "batches"} settled
          </p>
        </div>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Reclaim progress"
        aria-valuemin={0}
        aria-valuemax={activeBatchCount}
        aria-valuenow={settledBatchCount}
      >
        <span className="progress-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function RunSheet({ open, progress, result, onClose }: RunSheetProps) {
  const presentation = result ? getResultPresentation(result) : null;
  const activeBatches = progress.filter((batch) => batch.status !== "split");
  const settledBatchCount = activeBatches.filter((batch) =>
    ["confirmed", "failed", "pending", "skipped"].includes(batch.status),
  ).length;

  const resultAmount =
    result?.status === "success" || result?.status === "partial"
      ? result.confirmedNetLamports
      : result?.status === "pending"
        ? result.pendingNetLamports
        : 0n;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow={presentation?.eyebrow ?? "Step 2 of 2"}
      title={presentation?.title ?? "Reclaiming your SOL"}
      description={
        presentation?.description ??
        "Each batch is simulated, signed in Alien, and confirmed on Solana."
      }
      dismissible={result !== null}
      dismissNotice="Keep this open while transactions confirm."
      footer={
        result ? (
          <div className="sheet-actions">
            <Button fullWidth onClick={onClose}>
              Done
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="run-content">
        {result && presentation ? (
          <div className={`run-result run-result-${presentation.tone}`}>
            <span className="run-result-icon" aria-hidden="true">
              <presentation.Icon size={26} strokeWidth={2.1} />
            </span>
            <div className="run-result-copy">
              <p className="run-result-label">{presentation.amountLabel}</p>
              <p className="run-result-value">
                {formatSolWithUnit(resultAmount, 6)}
              </p>
            </div>

            <dl className="run-stats">
              <div>
                <dt>Accounts reclaimed</dt>
                <dd>{formatCount(result.confirmedAccountCount, "account")}</dd>
              </div>
              <div>
                <dt>Success fee paid</dt>
                <dd>{formatSolWithUnit(result.confirmedFeeLamports, 6)}</dd>
              </div>
              {result.pendingNetLamports > 0n && (
                <div>
                  <dt>Pending net</dt>
                  <dd>{formatSolWithUnit(result.pendingNetLamports, 6)}</dd>
                </div>
              )}
              {result.failedBatchCount > 0 && (
                <div>
                  <dt>Failed batches</dt>
                  <dd>{formatCount(result.failedBatchCount, "batch", "batches")}</dd>
                </div>
              )}
              {result.skippedCount > 0 && (
                <div>
                  <dt>Skipped accounts</dt>
                  <dd>{formatCount(result.skippedCount, "account")}</dd>
                </div>
              )}
            </dl>

            {result.message && result.status !== "failed" && (
              <p className="run-result-note">{result.message}</p>
            )}
          </div>
        ) : (
          <RunningPanel
            progress={progress}
            activeBatchCount={activeBatches.length}
            settledBatchCount={settledBatchCount}
          />
        )}

        {progress.length > 0 && (
          <section className="run-batches" aria-labelledby="run-batches-title">
            <div className="run-batches-header">
              <h2 id="run-batches-title" className="run-batches-title">
                Transactions
              </h2>
              <span className="run-batches-count">
                {formatCount(progress.length, "batch", "batches")}
              </span>
            </div>
            <ul className="run-batch-list">
              {progress.map((batch, index) => (
                <BatchRow batch={batch} index={index} key={batch.id} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}
