"use client";

import { useSyncExternalStore } from "react";
import {
  getHistoryServerSnapshot,
  getHistorySnapshot,
  subscribeHistory,
} from "./store";

export function useHistory() {
  return useSyncExternalStore(
    subscribeHistory,
    getHistorySnapshot,
    getHistoryServerSnapshot,
  );
}
