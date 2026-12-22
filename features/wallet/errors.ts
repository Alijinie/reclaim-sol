import { WALLET_ERROR } from "@alien-id/miniapps-contract";
import { AlienWalletError } from "@alien-id/miniapps-solana-provider";

export function isUserRejection(error: unknown): boolean {
  return (
    error instanceof AlienWalletError &&
    error.code === WALLET_ERROR.USER_REJECTED
  );
}

export function describeWalletError(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof AlienWalletError) {
    switch (error.code) {
      case WALLET_ERROR.USER_REJECTED:
        return "You cancelled the request in Alien.";
      case WALLET_ERROR.REQUEST_EXPIRED:
        return "Alien didn't respond in time. Try again.";
      case WALLET_ERROR.INVALID_PARAMS:
        return "Alien couldn't read this request. Please try again.";
      case WALLET_ERROR.INTERNAL_ERROR:
        return fallback;
      default:
        return fallback;
    }
  }

  if (
    error instanceof Error &&
    /bridge is not available/i.test(error.message)
  ) {
    return "Open this app inside Alien to connect your wallet.";
  }

  return fallback;
}
