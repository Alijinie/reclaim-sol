"use client";

import { CircleAlert, RotateCcw } from "lucide-react";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="fatal-state">
      <div className="fatal-card">
        <span className="state-icon state-icon-danger">
          <CircleAlert size={26} aria-hidden="true" />
        </span>
        <h1 className="fatal-title">Something went wrong</h1>
        <p className="fatal-text">
          Reclaim SOL hit an unexpected error. Your wallet and funds are
          untouched. Try again to reload the app.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-md"
          onClick={reset}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Try again
        </button>
      </div>
    </div>
  );
}
