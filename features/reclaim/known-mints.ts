import { shortAddress } from "@/lib/format";
import { WSOL_MINT } from "./constants";

interface MintMeta {
  label: string;
  color: string;
  textColor: string;
}

const KNOWN_MINTS: Record<string, MintMeta> = {
  [WSOL_MINT]: { label: "wSOL", color: "#14F195", textColor: "#052E1B" },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    label: "USDC",
    color: "#2775CA",
    textColor: "#FFFFFF",
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    label: "USDT",
    color: "#26A17B",
    textColor: "#FFFFFF",
  },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    label: "JUP",
    color: "#C7F284",
    textColor: "#18321A",
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    label: "BONK",
    color: "#F5A623",
    textColor: "#3A2200",
  },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    label: "WIF",
    color: "#C79A6B",
    textColor: "#2A1908",
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    label: "JitoSOL",
    color: "#5B8DEF",
    textColor: "#FFFFFF",
  },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: {
    label: "mSOL",
    color: "#1B8E7A",
    textColor: "#FFFFFF",
  },
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": {
    label: "PYUSD",
    color: "#0070E0",
    textColor: "#FFFFFF",
  },
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": {
    label: "RAY",
    color: "#5AC8FA",
    textColor: "#06263A",
  },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: {
    label: "ORCA",
    color: "#FFD15C",
    textColor: "#3A2C00",
  },
  "3S8qX1MsMqRbiwKg2cQyx7nis1oHMgaCuc9cV7U6P3Nr": {
    label: "WEN",
    color: "#F6C445",
    textColor: "#3A2C00",
  },
};

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

export function getMintMeta(mint: string): MintMeta {
  const known = KNOWN_MINTS[mint];
  if (known) return known;

  const hue = hashString(mint) % 360;
  return {
    label: shortAddress(mint, 4, 4),
    color: `hsl(${hue} 52% 38%)`,
    textColor: "#FFFFFF",
  };
}
