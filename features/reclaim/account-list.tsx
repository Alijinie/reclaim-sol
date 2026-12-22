"use client";

import { useEffect, useRef, type ComponentType } from "react";
import {
  Banknote,
  Coins,
  PackageOpen,
  TriangleAlert,
  type LucideProps,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  formatCount,
  formatSol,
  formatSolWithUnit,
  formatTokenAmount,
  shortAddress,
} from "@/lib/format";
import { TokenAvatar } from "./token-avatar";
import type { ReclaimAction, TokenAccountItem } from "./types";

interface GroupDefinition {
  action: Exclude<ReclaimAction, "none">;
  title: string;
  description: string;
  shortLabel: string;
  Icon: ComponentType<LucideProps>;
}

const GROUPS: GroupDefinition[] = [
  {
    action: "close",
    title: "Empty token accounts",
    description:
      "Nothing is held in these accounts. Closing each one returns its full rent deposit.",
    shortLabel: "Close",
    Icon: PackageOpen,
  },
  {
    action: "withdraw",
    title: "Excess lamports",
    description:
      "These accounts hold tokens plus extra SOL above their rent reserve. Your tokens stay put.",
    shortLabel: "Withdraw",
    Icon: Banknote,
  },
  {
    action: "unwrap",
    title: "Wrapped SOL",
    description:
      "Closing a wSOL account unwraps its full balance back into SOL. Choose whether to include it.",
    shortLabel: "Unwrap",
    Icon: Coins,
  },
];

const ACTION_SHORT_LABEL: Record<Exclude<ReclaimAction, "none">, string> = {
  close: "Close",
  withdraw: "Withdraw",
  unwrap: "Unwrap",
};

interface SelectAllCheckboxProps {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  label: string;
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
  label,
}: SelectAllCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      className="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={label}
    />
  );
}

function getItemDescription(item: TokenAccountItem): string {
  const accountRef = shortAddress(item.pubkey, 4, 4);

  if (item.action === "close") {
    return `Empty account · ${accountRef}`;
  }
  if (item.action === "withdraw") {
    const balance = formatTokenAmount(item.tokenBalanceRaw, item.decimals, 4);
    return `Keeps ${balance} ${item.mintLabel} · ${accountRef}`;
  }
  const wrapped = formatTokenAmount(item.tokenBalanceRaw, item.decimals, 4);
  return `Unwraps ${wrapped} wSOL · ${accountRef}`;
}

interface AccountListProps {
  items: TokenAccountItem[];
  selected: ReadonlySet<string>;
  onToggleItem: (pubkey: string) => void;
  onToggleGroup: (items: TokenAccountItem[]) => void;
}

export function AccountList({
  items,
  selected,
  onToggleItem,
  onToggleGroup,
}: AccountListProps) {
  const groups = GROUPS.map((definition) => ({
    definition,
    items: items.filter(
      (item) => item.selectable && item.action === definition.action,
    ),
  })).filter((group) => group.items.length > 0);

  const leftAlone = items.filter(
    (item) => !item.selectable && (item.attention || item.reason),
  );

  if (groups.length === 0 && leftAlone.length === 0) return null;

  return (
    <div className="account-groups">
      {groups.map(({ definition, items: groupItems }) => {
        const selectedCount = groupItems.filter((item) =>
          selected.has(item.pubkey),
        ).length;
        const allSelected = selectedCount === groupItems.length;
        const someSelected = selectedCount > 0 && !allSelected;
        const { Icon } = definition;

        return (
          <section
            className="account-group"
            key={definition.action}
            aria-labelledby={`group-${definition.action}-title`}
          >
            <header className="group-header">
              <div className="group-heading">
                <span className={cn("group-icon", `group-icon-${definition.action}`)}>
                  <Icon size={17} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <div>
                  <h3 id={`group-${definition.action}-title`} className="group-title">
                    {definition.title}
                    <span className="count-chip">{groupItems.length}</span>
                  </h3>
                  <p className="group-description">{definition.description}</p>
                </div>
              </div>

              <label className="select-all">
                <SelectAllCheckbox
                  checked={allSelected}
                  indeterminate={someSelected}
                  onChange={() => onToggleGroup(groupItems)}
                  label={`${allSelected ? "Deselect" : "Select"} all ${definition.title.toLowerCase()}`}
                />
                <span>{allSelected ? "Clear" : "Select all"}</span>
              </label>
            </header>

            <ul className="account-list">
              {groupItems.map((item) => {
                const checked = selected.has(item.pubkey);
                return (
                  <li key={item.pubkey}>
                    <label
                      className={cn(
                        "account-row",
                        checked && "account-row-selected",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={checked}
                        onChange={() => onToggleItem(item.pubkey)}
                        aria-label={`${ACTION_SHORT_LABEL[definition.action]} ${item.mintLabel} account ${shortAddress(item.pubkey)}, reclaim ${formatSolWithUnit(item.reclaimableLamports, 6)}`}
                      />
                      <TokenAvatar item={item} />
                      <span className="account-main">
                        <span className="account-title-line">
                          <span className="account-title">{item.mintLabel}</span>
                          {item.program === "token-2022" && (
                            <span className="program-tag">Token-2022</span>
                          )}
                        </span>
                        <span className="account-meta">
                          {getItemDescription(item)}
                        </span>
                      </span>
                      <span className="account-amount" aria-hidden="true">
                        <span className="account-amount-value">
                          +{formatSol(item.reclaimableLamports, 6)}
                        </span>
                        <span className="account-amount-unit">SOL</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {leftAlone.length > 0 && (
        <details className="attention-panel">
          <summary className="attention-summary">
            <span className="attention-summary-main">
              <TriangleAlert size={16} aria-hidden="true" />
              Accounts we left alone
              <span className="count-chip">{leftAlone.length}</span>
            </span>
            <span className="attention-hint">Why?</span>
          </summary>

          <ul className="attention-list">
            {leftAlone.map((item) => (
              <li className="attention-row" key={item.pubkey}>
                <TokenAvatar item={item} />
                <div className="attention-main">
                  <p className="attention-title-line">
                    <span className="account-title">{item.mintLabel}</span>
                    <span className="program-tag">{item.programLabel}</span>
                  </p>
                  <p className="attention-reason">
                    {item.attention ?? item.reason}
                  </p>
                </div>
                <span className="attention-deposit">
                  {item.lamports > 0n
                    ? `${formatSol(item.lamports, 6)} SOL`
                    : "No deposit"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {groups.length > 0 && (
        <p className="list-footnote">
          Scanned {formatCount(items.length, "token account")}. Your token
          balances in non-empty accounts are never moved by Withdraw.
        </p>
      )}
    </div>
  );
}
