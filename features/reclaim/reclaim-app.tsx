"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useBackButton,
  useClose,
  useHaptic,
} from "@alien-id/miniapps-react";
import { PublicKey } from "@solana/web3.js";
import {
  ArrowRight,
  CircleAlert,
  ExternalLink,
  History as HistoryIcon,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { HistorySheet } from "@/features/history/history-sheet";
import { addHistoryEntry, buildHistoryEntry } from "@/features/history/store";
import { useHistory } from "@/features/history/use-history";
import { WalletButton } from "@/features/wallet/wallet-button";
import { WalletSheet } from "@/features/wallet/wallet-sheet";
import { useWallet } from "@/features/wallet/wallet-provider";
import { assetPath } from "@/lib/assets";
import { publicConfig, validatePublicConfig } from "@/lib/env";
import {
  formatBpsPercent,
  formatCount,
  formatSolWithUnit,
} from "@/lib/format";
import { AccountList } from "./account-list";
import {
  BASE_NETWORK_FEE_LAMPORTS,
  MIN_RECOMMENDED_SOL_FOR_FEES,
} from "./constants";
import { executeReclaim } from "./execute";
import { computeFeeLamports } from "./instructions";
import { HeroSection, HowItWorks, SiteFooter } from "./marketing";
import { planBatches } from "./plan";
import { ReviewSheet } from "./review-sheet";
import { toUserMessage } from "./rpc";
import { RunSheet } from "./run-sheet";
import { scanWallet } from "./scan";
import type {
  BatchProgress,
  ExecutionResult,
  ScanResult,
  TokenAccountItem,
} from "./types";

type SheetName = "wallet" | "history" | "review" | "run" | null;

function ScanSkeleton() {
  return (
    <div className="scan-loading" role="status" aria-live="polite">
      <div className="scan-loading-head">
        <Spinner size={20} label="Scanning your token accounts" />
        <div>
          <p className="scan-loading-title">Scanning your token accounts</p>
          <p className="scan-loading-text">
            Checking SPL Token and Token-2022 accounts on Solana mainnet…
          </p>
        </div>
      </div>
      <div className="skeleton-card" aria-hidden="true">
        <span className="skeleton-line skeleton-sm" />
        <span className="skeleton-line skeleton-xl" />
        <span className="skeleton-line skeleton-md" />
      </div>
      <div className="skeleton-list" aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <div className="skeleton-row" key={row}>
            <span className="skeleton-avatar" />
            <span className="skeleton-row-text">
              <span className="skeleton-line skeleton-md" />
              <span className="skeleton-line skeleton-sm" />
            </span>
            <span className="skeleton-line skeleton-amount" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyScanState({
  scan,
  onRefresh,
}: {
  scan: ScanResult;
  onRefresh: () => void;
}) {
  const hasAccounts = scan.totalAccounts > 0;

  return (
    <div className="empty-state scan-empty">
      <span className="empty-icon">
        <Wallet size={24} aria-hidden="true" />
      </span>
      <h3 className="empty-title">
        {hasAccounts ? "No reclaimable SOL right now" : "No token accounts found"}
      </h3>
      <p className="empty-text">
        {hasAccounts
          ? `We scanned ${formatCount(scan.totalAccounts, "token account")}, but none have SOL we can safely reclaim yet. Accounts holding tokens with only their rent reserve are left alone.`
          : "This wallet has no SPL Token or Token-2022 accounts yet. When you have some, their rent deposits will show up here."}
      </p>
      <Button variant="secondary" onClick={onRefresh}>
        <RefreshCw size={15} aria-hidden="true" />
        Scan again
      </Button>
    </div>
  );
}

export function ReclaimApp() {
  const { address } = useWallet();
  return <ReclaimWorkspace key={address ?? "disconnected"} />;
}

function ReclaimWorkspace() {
  const {
    address,
    isBridgeAvailable,
    isConnected,
    isConnecting,
    connect,
    signAndSend,
  } = useWallet();
  const { close } = useClose();
  const { impactOccurred, notificationOccurred, selectionChanged } = useHaptic();
  const history = useHistory();

  const configValidation = useMemo(() => validatePublicConfig(), []);
  const configOk = configValidation.valid;

  const [sheet, setSheet] = useState<SheetName>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(Boolean(address && configOk));
  const [scanError, setScanError] = useState<string | null>(() => {
    if (!address) return null;
    if (!configOk) return "This app isn't configured correctly yet.";
    return null;
  });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [progress, setProgress] = useState<BatchProgress[]>([]);
  const [runResult, setRunResult] = useState<ExecutionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const scanRequestRef = useRef(0);
  const runIdRef = useRef(0);
  const runningRef = useRef(false);

  const applyScan = useCallback(
    async (
      ownerAddress: string,
      mode: "initial" | "refresh",
      requestId: number,
    ) => {
      try {
        const data = await scanWallet(ownerAddress);
        if (requestId !== scanRequestRef.current) return;

        setScan(data);
        setScanError(null);
        setSelected((previous) => {
          const next = new Set<string>();
          if (mode === "initial") {
            for (const item of data.items) {
              if (item.selectable && item.defaultSelected) {
                next.add(item.pubkey);
              }
            }
          } else {
            const selectableKeys = new Set(
              data.items
                .filter((item) => item.selectable)
                .map((item) => item.pubkey),
            );
            for (const key of previous) {
              if (selectableKeys.has(key)) next.add(key);
            }
          }
          return next;
        });
      } catch (error) {
        if (requestId !== scanRequestRef.current) return;
        setScanError(toUserMessage(error, "scan"));
      } finally {
        if (requestId === scanRequestRef.current) {
          setIsScanning(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!address || !configOk) return;
    const requestId = ++scanRequestRef.current;
    void applyScan(address, "initial", requestId);

    return () => {
      scanRequestRef.current += 1;
    };
  }, [address, configOk, applyScan]);

  const selectableItems = useMemo<TokenAccountItem[]>(
    () => (scan ? scan.items.filter((item) => item.selectable) : []),
    [scan],
  );

  const selectedItems = useMemo<TokenAccountItem[]>(
    () =>
      scan
        ? scan.items.filter(
            (item) => item.selectable && selected.has(item.pubkey),
          )
        : [],
    [scan, selected],
  );

  const grossLamports = useMemo(
    () => selectedItems.reduce((total, item) => total + item.reclaimableLamports, 0n),
    [selectedItems],
  );
  const feeLamports = useMemo(
    () => computeFeeLamports(grossLamports, publicConfig.feeBps),
    [grossLamports],
  );
  const netLamports = grossLamports - feeLamports;
  const feePercent = formatBpsPercent(publicConfig.feeBps);

  const estimatedBatchCount = useMemo(() => {
    if (!address || selectedItems.length === 0) return null;
    try {
      return planBatches(
        selectedItems,
        new PublicKey(address),
        new PublicKey(publicConfig.treasuryAddress),
        publicConfig.feeBps,
      ).length;
    } catch {
      return null;
    }
  }, [address, selectedItems]);

  const canReview =
    selectedItems.length > 0 && !isScanning && !isRunning && configOk;

  const lowWalletSol =
    scan !== null &&
    scan.walletSolLamports < MIN_RECOMMENDED_SOL_FOR_FEES;

  const refreshScan = () => {
    if (!address || isRunning || isScanning) return;
    const requestId = ++scanRequestRef.current;
    setIsScanning(true);
    setScanError(null);
    void applyScan(address, scan ? "refresh" : "initial", requestId);
  };

  const toggleItem = (pubkey: string) => {
    if (isRunning) return;
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(pubkey)) next.delete(pubkey);
      else next.add(pubkey);
      return next;
    });
    selectionChanged();
  };

  const toggleGroup = (items: TokenAccountItem[]) => {
    if (isRunning) return;
    setSelected((previous) => {
      const next = new Set(previous);
      const allSelected = items.every((item) => next.has(item.pubkey));
      for (const item of items) {
        if (allSelected) next.delete(item.pubkey);
        else next.add(item.pubkey);
      }
      return next;
    });
    selectionChanged();
  };

  const startReclaim = async () => {
    if (!address || runningRef.current || selected.size === 0) return;

    const selectedSnapshot = new Set(selected);
    const ownerAddress = address;
    const runId = ++runIdRef.current;

    runningRef.current = true;
    setIsRunning(true);
    setRunResult(null);
    setProgress([]);
    setSheet("run");
    impactOccurred("medium");

    try {
      const execution = await executeReclaim({
        ownerAddress,
        selectedKeys: selectedSnapshot,
        feeBps: publicConfig.feeBps,
        treasuryAddress: publicConfig.treasuryAddress,
        signAndSend,
        onProgress: (batches) => {
          if (runIdRef.current === runId) setProgress(batches);
        },
      });

      if (runIdRef.current !== runId) return;

      setRunResult(execution);
      setProgress(execution.batches);

      if (execution.status === "success") {
        notificationOccurred("success");
      } else if (execution.status === "pending") {
        notificationOccurred("warning");
      } else {
        notificationOccurred("error");
      }

      const entry = buildHistoryEntry(execution, ownerAddress);
      if (entry.transactions.length > 0) {
        addHistoryEntry(entry);
      }
    } catch (error) {
      if (runIdRef.current !== runId) return;
      const message = toUserMessage(error, "run");
      setRunResult({
        status: "failed",
        batches: [],
        confirmedGrossLamports: 0n,
        confirmedFeeLamports: 0n,
        confirmedNetLamports: 0n,
        pendingGrossLamports: 0n,
        pendingFeeLamports: 0n,
        pendingNetLamports: 0n,
        confirmedAccountCount: 0,
        pendingAccountCount: 0,
        selectedAccountCount: selectedSnapshot.size,
        skippedCount: selectedSnapshot.size,
        failedBatchCount: 0,
        message,
      });
      notificationOccurred("error");
    } finally {
      if (runIdRef.current === runId) {
        runningRef.current = false;
        setIsRunning(false);
      }
    }
  };

  const handleCloseRun = () => {
    setSheet(null);
    if (address && configOk) {
      refreshScan();
    }
  };

  const handleBack = () => {
    if (isRunning) return;
    if (sheet === "run") {
      handleCloseRun();
      return;
    }
    if (sheet) {
      setSheet(null);
      return;
    }
    close();
  };

  const { show: showBackButton, hide: hideBackButton } =
    useBackButton(handleBack);

  useEffect(() => {
    if (!isBridgeAvailable) return;
    if (isRunning) hideBackButton();
    else showBackButton();
  }, [hideBackButton, isBridgeAvailable, isRunning, showBackButton]);

  const handleReview = () => {
    if (!canReview) return;
    setSheet("review");
  };

  const handleConfirm = () => {
    if (runningRef.current) return;
    void startReclaim();
  };

  const connectingWithBridge = isBridgeAvailable && isConnecting;

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href={assetPath("")} aria-label="Reclaim SOL home">
            <Image
              src={assetPath("logo.svg")}
              alt=""
              width={36}
              height={36}
              priority
            />
            <span className="brand-text">
              Reclaim<span className="brand-accent">SOL</span>
            </span>
          </a>

          <div className="header-actions">
            <button
              type="button"
              className="history-trigger"
              onClick={() => setSheet("history")}
              aria-label={`Reclaim history${history.length > 0 ? `, ${history.length} entries` : ""}`}
            >
              <HistoryIcon size={18} aria-hidden="true" />
              <span className="history-label">History</span>
              {history.length > 0 && (
                <span className="header-count">{history.length}</span>
              )}
            </button>
            <WalletButton onOpen={() => setSheet("wallet")} />
          </div>
        </div>
      </header>

      <main id="main-content" className="page-shell">
        {!configOk && (
          <div className="config-banner" role="alert">
            <CircleAlert size={20} aria-hidden="true" />
            <div>
              <p className="config-banner-title">
                Reclaim SOL needs configuration
              </p>
              <p className="config-banner-text">
                {configValidation.errors.join(" ")}
              </p>
            </div>
          </div>
        )}

        <HeroSection feeBps={publicConfig.feeBps} />

        <section className="workspace" aria-labelledby="workspace-title">
          {!isConnected ? (
            <div className="connect-card">
              <div className="connect-copy">
                <p className="section-kicker">Your wallet</p>
                <h2 id="workspace-title" className="section-title">
                  See what&apos;s waiting in your token accounts
                </h2>
                <p className="section-lede">
                  Connect your Alien wallet to scan for reclaimable SOL. No
                  signature is needed just to look.
                </p>

                <div className="connect-actions">
                  {isBridgeAvailable ? (
                    <Button
                      size="lg"
                      onClick={() => void connect()}
                      loading={connectingWithBridge}
                      disabled={!configOk}
                    >
                      {!connectingWithBridge && (
                        <Wallet size={18} aria-hidden="true" />
                      )}
                      Connect Alien wallet
                    </Button>
                  ) : (
                    <a
                      className="btn btn-primary btn-lg"
                      href={publicConfig.deeplink}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={17} aria-hidden="true" />
                      Open in Alien
                    </a>
                  )}
                </div>

                <ul className="trust-list">
                  <li>
                    <ShieldCheck size={15} aria-hidden="true" />
                    Scans SPL Token and Token-2022 accounts
                  </li>
                  <li>
                    <ShieldCheck size={15} aria-hidden="true" />
                    {feePercent} fee only when a batch succeeds
                  </li>
                  <li>
                    <ShieldCheck size={15} aria-hidden="true" />
                    Signing always happens inside Alien
                  </li>
                </ul>
              </div>

              <div className="connect-art" aria-hidden="true">
                <span className="connect-ring connect-ring-one" />
                <span className="connect-ring connect-ring-two" />
                <div className="connect-art-card">
                  <span className="connect-art-icon">
                    <Wallet size={26} />
                  </span>
                  <span className="connect-art-label">Alien wallet</span>
                  <span className="connect-art-dots">•••</span>
                </div>
                <span className="connect-art-chip">
                  <ShieldCheck size={14} />
                  Read-only scan
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="dashboard">
                <div className="dashboard-main">
                  <div className="section-heading-row">
                    <div>
                      <p className="section-kicker">Your wallet</p>
                      <h2 id="workspace-title" className="section-title">
                        Reclaimable SOL
                      </h2>
                    </div>
                    <button
                      type="button"
                      className="refresh-btn"
                      onClick={refreshScan}
                      disabled={isScanning || isRunning}
                      aria-label={
                        isScanning ? "Scanning token accounts" : "Refresh scan"
                      }
                    >
                      <RefreshCw
                        size={15}
                        className={isScanning ? "spin" : undefined}
                        aria-hidden="true"
                      />
                      <span>{isScanning ? "Scanning…" : "Refresh"}</span>
                    </button>
                  </div>

                  {scanError && scan && (
                    <div className="inline-alert" role="alert">
                      <CircleAlert size={18} aria-hidden="true" />
                      <p>{scanError}</p>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={refreshScan}
                      >
                        Try again
                      </button>
                    </div>
                  )}

                  {!scan && isScanning && <ScanSkeleton />}

                  {!scan && !isScanning && scanError && (
                    <div className="state-card">
                      <span className="state-icon state-icon-danger">
                        <CircleAlert size={24} aria-hidden="true" />
                      </span>
                      <h3 className="state-title">
                        Couldn&apos;t scan your wallet
                      </h3>
                      <p className="state-text">{scanError}</p>
                      <Button
                        variant="secondary"
                        onClick={refreshScan}
                        disabled={!address || !configOk}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                        Try again
                      </Button>
                    </div>
                  )}

                  {scan && (
                    <>
                      {selectableItems.length > 0 ? (
                        <>
                          <div className="balance-card">
                            <div className="balance-main">
                              <p className="balance-label">
                                You receive after fee
                              </p>
                              <p className="balance-value">
                                {formatSolWithUnit(netLamports, 6)}
                              </p>
                              <p className="balance-sub">
                                {selectedItems.length} of{" "}
                                {formatCount(selectableItems.length, "eligible account")}{" "}
                                selected
                              </p>
                            </div>

                            <dl className="balance-stats">
                              <div>
                                <dt>Reclaimable rent</dt>
                                <dd>{formatSolWithUnit(grossLamports, 6)}</dd>
                              </div>
                              <div>
                                <dt>Success fee ({feePercent})</dt>
                                <dd>−{formatSolWithUnit(feeLamports, 6)}</dd>
                              </div>
                              <div>
                                <dt>Wallet SOL</dt>
                                <dd>
                                  {formatSolWithUnit(scan.walletSolLamports, 6)}
                                </dd>
                              </div>
                            </dl>

                            {lowWalletSol && (
                              <p className="balance-warning">
                                <TriangleAlert size={16} aria-hidden="true" />
                                Keep at least 0.005 SOL for network fees.
                                Reclaimed SOL can&apos;t pay for the transaction
                                that frees it.
                              </p>
                            )}
                          </div>

                          <AccountList
                            items={scan.items}
                            selected={selected}
                            onToggleItem={toggleItem}
                            onToggleGroup={toggleGroup}
                          />
                        </>
                      ) : (
                        <>
                          <EmptyScanState
                            scan={scan}
                            onRefresh={refreshScan}
                          />
                          <AccountList
                            items={scan.items}
                            selected={selected}
                            onToggleItem={toggleItem}
                            onToggleGroup={toggleGroup}
                          />
                        </>
                      )}
                    </>
                  )}
                </div>

                {scan && selectableItems.length > 0 && (
                  <aside className="summary-aside" aria-label="Reclaim summary">
                    <div className="summary-aside-card">
                      <p className="aside-kicker">Ready when you are</p>
                      <h3 className="aside-title">Reclaim summary</h3>

                      <dl className="aside-breakdown">
                        <div>
                          <dt>Selected</dt>
                          <dd>{formatCount(selectedItems.length, "account")}</dd>
                        </div>
                        <div>
                          <dt>Gross rent</dt>
                          <dd>{formatSolWithUnit(grossLamports, 6)}</dd>
                        </div>
                        <div>
                          <dt>Fee ({feePercent})</dt>
                          <dd>−{formatSolWithUnit(feeLamports, 6)}</dd>
                        </div>
                        <div className="aside-total">
                          <dt>You receive</dt>
                          <dd>{formatSolWithUnit(netLamports, 6)}</dd>
                        </div>
                      </dl>

                      <Button
                        fullWidth
                        size="lg"
                        onClick={handleReview}
                        disabled={!canReview}
                      >
                        <ShieldCheck size={17} aria-hidden="true" />
                        Review &amp; reclaim
                      </Button>

                      {estimatedBatchCount !== null &&
                        selectedItems.length > 0 && (
                          <p className="aside-note">
                            Estimated{" "}
                            {formatCount(estimatedBatchCount, "transaction")} ·
                            base network fee ~
                            {formatSolWithUnit(
                              BASE_NETWORK_FEE_LAMPORTS *
                                BigInt(estimatedBatchCount),
                              6,
                            )}
                          </p>
                        )}

                      <p className="aside-fineprint">
                        You approve each transaction in Alien. Nothing is sent
                        until you confirm.
                      </p>
                    </div>
                  </aside>
                )}
              </div>

              {scan && selectableItems.length > 0 && (
                <div className="mobile-action-bar">
                  <div className="mobile-action-summary">
                    <span>
                      {formatCount(selectedItems.length, "account")} selected
                    </span>
                    <strong>{formatSolWithUnit(netLamports, 6)}</strong>
                  </div>
                  <Button
                    onClick={handleReview}
                    disabled={!canReview}
                    aria-label="Review and reclaim"
                  >
                    Review
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              )}
            </>
          )}
        </section>

        <HowItWorks />
      </main>

      <SiteFooter feeBps={publicConfig.feeBps} />

      <WalletSheet
        open={sheet === "wallet"}
        onClose={() => setSheet(null)}
      />
      <HistorySheet
        open={sheet === "history"}
        onClose={() => setSheet(null)}
      />
      <ReviewSheet
        open={sheet === "review"}
        onClose={() => setSheet(null)}
        items={selectedItems}
        feeBps={publicConfig.feeBps}
        grossLamports={grossLamports}
        feeLamports={feeLamports}
        netLamports={netLamports}
        walletSolLamports={scan?.walletSolLamports ?? 0n}
        estimatedBatchCount={estimatedBatchCount}
        onConfirm={handleConfirm}
      />
      <RunSheet
        open={sheet === "run"}
        progress={progress}
        result={runResult}
        onClose={handleCloseRun}
      />
    </>
  );
}
