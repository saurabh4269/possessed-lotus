export type Format = "auto" | "fixed" | "percent";

export function formatNumber(n: number, format: Format = "auto"): string {
  if (!Number.isFinite(n)) return "ERR";
  if (Object.is(n, -0)) n = 0;
  if (format === "percent") {
    return (n * 100).toFixed(1).replace(/\.0$/, "") + "%";
  }
  if (format === "fixed") {
    return n.toFixed(2);
  }
  const cents = Math.round(n * 100) / 100;
  if (Math.abs(n - cents) < 1e-6) {
    if (Math.abs(cents - Math.round(cents)) < 1e-6) return String(Math.round(cents));
    return cents.toFixed(2);
  }
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e12 || abs < 1e-4)) return n.toExponential(2);
  const rounded = Math.round(n * 1e8) / 1e8;
  return String(rounded);
}

/** Auditor copy: always two decimals, with thousands separators. */
export function money(n: number): string {
  if (!Number.isFinite(n)) return "ERR";
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  const [whole, frac] = v.toFixed(2).split(".");
  return sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + frac;
}

export function percentOf(part: number, whole: number): string {
  if (!whole) return "";
  const p = (part / whole) * 100;
  const rounded = Math.round(p * 10) / 10;
  return (Math.abs(rounded - Math.round(rounded)) < 0.05 ? String(Math.round(rounded)) : rounded.toFixed(1)) + "%";
}

export function fit(text: string, width: number): string {
  if (width < 1) return "";
  if (text.length > width) return "*".repeat(width);
  return text;
}
