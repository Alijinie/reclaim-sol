"use client";

import "@/lib/buffer-polyfill";
import type { ReactNode } from "react";
import { AlienProvider } from "@alien-id/miniapps-react";
import { Toaster } from "react-hot-toast";
import { DebugPanel } from "@/features/debug/debug-panel";
import { WalletProvider } from "@/features/wallet/wallet-provider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AlienProvider>
      <WalletProvider>
        {children}
        <Toaster
          position="top-center"
          containerStyle={{
            top: "calc(12px + var(--safe-area-top, 0px))",
          }}
          toastOptions={{
            duration: 4_000,
            style: {
              background: "var(--toast-bg)",
              color: "var(--toast-fg)",
              border: "1px solid var(--toast-border)",
              boxShadow: "var(--shadow-lg)",
              borderRadius: "14px",
              fontSize: "14px",
              fontWeight: 500,
              maxWidth: "calc(100vw - 32px)",
            },
            success: {
              iconTheme: {
                primary: "var(--primary)",
                secondary: "var(--primary-contrast)",
              },
            },
            error: {
              iconTheme: {
                primary: "var(--danger)",
                secondary: "var(--danger-contrast)",
              },
            },
          }}
        />
        <DebugPanel />
      </WalletProvider>
    </AlienProvider>
  );
}
