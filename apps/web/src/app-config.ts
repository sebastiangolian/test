export function getProductName(value: string | undefined): string {
  return value?.trim() || "SupplyLens";
}

export function normalizeBasePath(value: string | undefined): string {
  const base = (value || "/").trim();

  if (
    !base.startsWith("/") ||
    base.startsWith("//") ||
    /[?#\\\\]/.test(base) ||
    base.split("/").includes("..")
  ) {
    throw new Error(
      "VITE_BASE_PATH must be a safe absolute path beginning with one slash.",
    );
  }

  return base.endsWith("/") ? base : `${base}/`;
}
