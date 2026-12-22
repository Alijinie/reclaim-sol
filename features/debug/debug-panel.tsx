"use client";

import { useRef, useState } from "react";
import { Bug } from "lucide-react";

interface ErudaController {
  show: () => void;
  hide: () => void;
}

export function DebugPanel() {
  const erudaRef = useRef<ErudaController | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  if (process.env.NODE_ENV !== "development") return null;

  const toggle = async () => {
    if (loading) return;

    if (!erudaRef.current) {
      setLoading(true);
      try {
        const erudaModule = await import("eruda");
        erudaModule.default.init({ useShadowDom: true });
        erudaRef.current = erudaModule.default;
        erudaRef.current.show();
        setOpen(true);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (open) {
      erudaRef.current.hide();
      setOpen(false);
    } else {
      erudaRef.current.show();
      setOpen(true);
    }
  };

  return (
    <button
      type="button"
      className="debug-toggle"
      onClick={() => void toggle()}
      aria-pressed={open}
    >
      <Bug size={14} aria-hidden="true" />
      {open ? "Close debug" : "Debug"}
    </button>
  );
}
