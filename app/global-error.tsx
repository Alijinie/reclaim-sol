"use client";

import "./globals.css";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <div className="fatal-state">
          <div className="fatal-card">
            <h1 className="fatal-title">Reclaim SOL couldn&apos;t load</h1>
            <p className="fatal-text">
              An unexpected error stopped the app from starting. Your wallet and
              funds are untouched.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-md"
              onClick={reset}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
