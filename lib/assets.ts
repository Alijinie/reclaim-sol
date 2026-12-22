import { publicConfig } from "@/lib/env";

export function assetPath(path: string): string {
  const normalized = path.replace(/^\/+/, "");
  return `${publicConfig.basePath}/${normalized}`;
}
