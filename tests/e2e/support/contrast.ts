function luminance(color: readonly number[]) {
  if (
    color.length !== 3 ||
    color.some((channel) => !Number.isFinite(channel) || channel < 0 || channel > 255)
  )
    throw new Error("An opaque sRGB color is required");
  const [r = 0, g = 0, b = 0] = color.map((byte) => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(ink: readonly number[], surface: readonly number[]) {
  const a = luminance(ink);
  const b = luminance(surface);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
