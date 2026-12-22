import type { TokenAccountItem } from "./types";

export function TokenAvatar({ item }: { item: TokenAccountItem }) {
  const initial = item.mintLabel.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      className="token-avatar"
      style={{ backgroundColor: item.mintColor, color: item.mintTextColor }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}
