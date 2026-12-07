function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cmykToRgbTuple(c: number, m: number, y: number, k: number): [number, number, number] {
  const cNorm = clamp(c / 100, 0, 1);
  const mNorm = clamp(m / 100, 0, 1);
  const yNorm = clamp(y / 100, 0, 1);
  const kNorm = clamp(k / 100, 0, 1);
  return [
    Math.round(255 * (1 - cNorm) * (1 - kNorm)),
    Math.round(255 * (1 - mNorm) * (1 - kNorm)),
    Math.round(255 * (1 - yNorm) * (1 - kNorm)),
  ];
}

/** Converts CMYK percentages (0–100) into an approximate sRGB CSS color string for swatches. */
export function cmykToCssRgb(c: number, m: number, y: number, k: number): string {
  const [r, g, b] = cmykToRgbTuple(c, m, y, k);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Converts CMYK percentages (0–100) with a print tint percentage (0–100) into an approximate sRGB CSS color string
 * by blending the solid color toward white paper.
 */
export function cmykWithTintToCssRgb(
  c: number,
  m: number,
  y: number,
  k: number,
  tintPct = 100,
): string {
  const [baseR, baseG, baseB] = cmykToRgbTuple(c, m, y, k);
  const t = clamp(tintPct, 0, 100) / 100;
  const r = Math.round(255 - (255 - baseR) * t);
  const g = Math.round(255 - (255 - baseG) * t);
  const b = Math.round(255 - (255 - baseB) * t);
  return `rgb(${r}, ${g}, ${b})`;
}
