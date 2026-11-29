"use client";

import { ean13Bits } from "@/lib/fg";

/** EAN-13 barcode as SVG (guard bars drawn longer, digits underneath). */
export function Barcode({ code, width = 190 }: { code: string; width?: number }) {
  const bits = ean13Bits(code);
  const m = width / (bits.length + 14);
  const h = 52;
  return (
    <svg width={width} height={h + 14} viewBox={`0 0 ${width} ${h + 14}`} role="img" aria-label={`EAN-13 ${code}`}>
      <rect width={width} height={h + 14} fill="#fff" />
      {bits.split("").map((b, i) => (b === "1" ? <rect key={i} x={(i + 7) * m} y={0} width={m} height={i < 3 || (i >= 45 && i < 50) || i >= 92 ? h + 6 : h} fill="#000" /> : null))}
      <text x={width / 2} y={h + 13} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#000">{code}</text>
    </svg>
  );
}
