import bs58 from "bs58";

export const DEFAULT_TREASURY_ADDRESS =
  "FtL6v99sDn627cB7GUzg5Xke7SdawmSw8ELErxKYXWBb";
export const DEFAULT_FEE_BPS = 500;
export const DEFAULT_CLUSTER = "mainnet-beta";
export const DEFAULT_PROVIDER_ADDRESS = "0000000e0400000000001eef4e638ec8";
export const DEFAULT_MINIAPP_DEEPLINK = "https://alien.app/miniapp/reclaim-sol";

function parseFeeBps(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_FEE_BPS;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    return DEFAULT_FEE_BPS;
  }
  return value;
}

function normalizeBasePath(raw: string | undefined): string {
  if (!raw) return "";
  return `/${raw.replace(/^\/+|\/+$/g, "")}`.replace(/^\/$/, "");
}

const rawFeeBps = process.env.NEXT_PUBLIC_FEE_BPS;

export const publicConfig = Object.freeze({
  rpcProxyUrl: (process.env.NEXT_PUBLIC_RPC_PROXY_URL ?? "").trim(),
  treasuryAddress: (
    process.env.NEXT_PUBLIC_TREASURY_ADDRESS || DEFAULT_TREASURY_ADDRESS
  ).trim(),
  feeBps: parseFeeBps(rawFeeBps),
  cluster: (process.env.NEXT_PUBLIC_SOLANA_CLUSTER || DEFAULT_CLUSTER).trim(),
  providerAddress: (
    process.env.NEXT_PUBLIC_ALIEN_PROVIDER_ADDRESS || DEFAULT_PROVIDER_ADDRESS
  ).trim(),
  deeplink: (
    process.env.NEXT_PUBLIC_MINIAPP_DEEPLINK || DEFAULT_MINIAPP_DEEPLINK
  ).trim(),
  basePath: normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH),
});

export interface ConfigValidation {
  valid: boolean;
  errors: string[];
}

function isValidPublicKey(value: string): boolean {
  try {
    return bs58.decode(value).length === 32;
  } catch {
    return false;
  }
}

function isValidRpcUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    if (url.protocol !== "http:") return false;
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function isValidDeeplink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function validatePublicConfig(): ConfigValidation {
  const errors: string[] = [];

  if (!isValidRpcUrl(publicConfig.rpcProxyUrl)) {
    errors.push("RPC proxy URL is missing or invalid.");
  }
  if (!isValidPublicKey(publicConfig.treasuryAddress)) {
    errors.push("Treasury address is invalid.");
  }
  if (
    rawFeeBps !== undefined &&
    rawFeeBps.trim() !== "" &&
    (!Number.isInteger(Number(rawFeeBps)) ||
      Number(rawFeeBps) < 0 ||
      Number(rawFeeBps) > 10_000)
  ) {
    errors.push("Fee bps must be an integer between 0 and 10000.");
  }
  if (publicConfig.cluster !== "mainnet-beta") {
    errors.push("This app only supports Solana mainnet-beta.");
  }
  if (!/^[0-9a-fA-F]{32}$/.test(publicConfig.providerAddress)) {
    errors.push("Alien provider address is invalid.");
  }
  if (!isValidDeeplink(publicConfig.deeplink)) {
    errors.push("Mini app deeplink is invalid.");
  }
  if (
    process.env.NEXT_PUBLIC_BASE_PATH &&
    !process.env.NEXT_PUBLIC_BASE_PATH.startsWith("/")
  ) {
    errors.push("Base path must start with a slash.");
  }

  return { valid: errors.length === 0, errors };
}
