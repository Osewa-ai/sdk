export function validateApiKeyForBrowser(key: string | undefined | null): void {
  if (!key) {
    throw new Error("[osewa] publishableKey is required");
  }
  if (key.startsWith("sk_")) {
    throw new Error(
      "[osewa] a SECRET key (sk_) must never be used in the browser — use your PUBLISHABLE key (pk_).",
    );
  }
  if (!key.startsWith("pk_")) {
    throw new Error("[osewa] publishableKey must start with pk_");
  }
}
