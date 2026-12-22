const LAMPORTS_PER_SOL = 1_000_000_000n;

function groupInteger(value: bigint): string {
  return value.toLocaleString("en-US");
}

export function formatSol(lamports: bigint, maxDecimals = 4): string {
  const decimals = Math.max(0, Math.min(9, maxDecimals));
  const negative = lamports < 0n;
  const absolute = negative ? -lamports : lamports;

  if (absolute === 0n) return "0";

  const threshold = 10n ** BigInt(9 - decimals);
  if (decimals > 0 && absolute < threshold) {
    return `<0.${"0".repeat(decimals - 1)}1`;
  }

  const whole = absolute / LAMPORTS_PER_SOL;
  const fraction = absolute % LAMPORTS_PER_SOL;
  const sign = negative ? "-" : "";

  if (fraction === 0n || decimals === 0) {
    return `${sign}${groupInteger(whole)}`;
  }

  const fractionDigits = fraction
    .toString()
    .padStart(9, "0")
    .slice(0, decimals)
    .replace(/0+$/, "");

  if (!fractionDigits) {
    return `${sign}${groupInteger(whole)}`;
  }

  return `${sign}${groupInteger(whole)}.${fractionDigits}`;
}

export function formatSolWithUnit(lamports: bigint, maxDecimals = 4): string {
  return `${formatSol(lamports, maxDecimals)} SOL`;
}

export function formatTokenAmount(
  rawAmount: string,
  decimals: number,
  maxFractionDigits = 4,
): string {
  let value: bigint;
  try {
    value = BigInt(rawAmount);
  } catch {
    return rawAmount;
  }

  if (value === 0n) return "0";

  const safeDecimals = Math.max(0, Math.min(18, Math.trunc(decimals)));
  const base = 10n ** BigInt(safeDecimals);
  const whole = value / base;
  const fraction = value % base;

  if (fraction === 0n || safeDecimals === 0) {
    return groupInteger(whole);
  }

  const fullFraction = fraction.toString().padStart(safeDecimals, "0");
  let fractionDigits = fullFraction
    .slice(0, maxFractionDigits)
    .replace(/0+$/, "");

  if (!fractionDigits && whole === 0n) {
    fractionDigits = fullFraction
      .slice(0, Math.min(safeDecimals, 8))
      .replace(/0+$/, "");
    if (!fractionDigits) return `<0.${"0".repeat(Math.min(safeDecimals, 8) - 1)}1`;
  }

  return fractionDigits
    ? `${groupInteger(whole)}.${fractionDigits}`
    : groupInteger(whole);
}

export function formatBpsPercent(feeBps: number): string {
  const percent = feeBps / 100;
  return `${Number.isInteger(percent) ? percent : percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

export function shortAddress(
  address: string,
  leading = 4,
  trailing = 4,
): string {
  if (address.length <= leading + trailing + 1) return address;
  return `${address.slice(0, leading)}…${address.slice(-trailing)}`;
}

export function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

export function formatCount(count: number, singular: string, plural?: string): string {
  return `${formatIntegerValue(count)} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export function formatIntegerValue(value: number | bigint): string {
  return value.toLocaleString("en-US");
}
