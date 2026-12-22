import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { assetPath } from "@/lib/assets";
import { Providers } from "./providers";
import "./globals.css";

const title = "Reclaim SOL — Clean up your Solana token accounts";
const description =
  "Close empty Solana token accounts, withdraw excess rent, and unwrap wSOL. Reclaim SOL returns rent deposits from SPL Token and Token-2022 accounts inside Alien.";

export const metadata: Metadata = {
  title,
  description,
  applicationName: "Reclaim SOL",
  icons: {
    icon: [{ url: assetPath("logo.svg"), type: "image/svg+xml" }],
    apple: [{ url: assetPath("logo.png"), type: "image/png" }],
  },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "Reclaim SOL",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f7f2" },
    { media: "(prefers-color-scheme: dark)", color: "#07100c" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
