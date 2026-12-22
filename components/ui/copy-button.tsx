"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useAlien, useClipboard } from "@alien-id/miniapps-react";
import { cn } from "@/lib/cn";

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  compact?: boolean;
  className?: string;
}

export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  compact = false,
  className,
}: CopyButtonProps) {
  const { isBridgeAvailable } = useAlien();
  const { writeText } = useClipboard();
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (isBridgeAvailable) {
      writeText(text);
    } else {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        return;
      }
    }

    setCopied(true);
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = window.setTimeout(() => {
      setCopied(false);
      timeoutRef.current = null;
    }, 1_800);
  };

  return (
    <button
      type="button"
      className={cn("copy-btn", compact && "copy-btn-compact", className)}
      onClick={() => void handleCopy()}
      aria-label={copied ? copiedLabel : label}
    >
      {copied ? (
        <Check size={15} strokeWidth={2.4} aria-hidden="true" />
      ) : (
        <Copy size={15} strokeWidth={2.2} aria-hidden="true" />
      )}
      {!compact && (
        <span aria-live="polite">{copied ? copiedLabel : label}</span>
      )}
    </button>
  );
}
