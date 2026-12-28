// rozmer i aktivni bod jsou v css pixelech, nasobi se jen rastr
export const cursorSize = 22;
type Point = readonly [number, number];
export type CursorShape = {
  tip: Point;
  outline: string;
  detail?: string;
  fill?: "ink" | "paper";
};

const center = cursorSize / 2;
const origin: Point = [center, center];
const diagonal = (radius: number) => radius * Math.SQRT1_2;

function circle(x: number, y: number, radius: number) {
  return `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
}

// obe kridla jsou zrcadlena kolem osy odklonene o 30 stupnu od svislice
function pointer(): CursorShape {
  const tip: Point = [2, 2];
  const cos = Math.sqrt(3) / 2;
  const point = (length: number, offset: number) =>
    `${tip[0] + length / 2 + offset * cos} ${tip[1] + length * cos - offset / 2}`;
  return {
    tip,
    fill: "ink",
    outline: `M${tip.join(" ")}L${point(16, 7.5)}L${point(12, 0)}L${point(16, -7.5)}Z`,
  };
}

// prsty sdileji roztec a pulkruhove zakonceni, pri sevreni se nemeni stred dlane
function hand(heights: readonly [number, number, number, number], pointing = false): CursorShape {
  const radius = 1.5;
  const pitch = 2 * radius;
  const left = 6.5;
  const right = left + heights.length * pitch;
  const fingers = heights
    .map((top) => `V${top + radius}a${radius} ${radius} 0 0 1 ${pitch} 0`)
    .join("");
  const seams = heights.slice(1).map((top, index) => {
    const y = Math.max(top, heights[index] ?? top) + radius;
    return `M${left + pitch * (index + 1)} ${y}v${radius}`;
  });
  // palec je pulkruh mezi rovnobeznymi tecnami pod uhlem 45 stupnu
  const joint = pointing ? 11 : 12;
  const reach = 1;
  const across = diagonal(pitch);
  const x = left - reach - across;
  const y = joint - reach + across;
  const wrist = 19;
  const bend = x + wrist - y;
  const corner = diagonal(1);
  const palm = `V${wrist - 6}Q${right} ${wrist} ${right - 3} ${wrist}H${bend + 1}`;
  const thumb = `Q${bend} ${wrist} ${bend - corner} ${wrist - corner}L${x} ${y}a${radius} ${radius} 0 0 1 ${across} ${-across}`;
  return {
    tip: pointing ? [left + radius, heights[0]] : origin,
    fill: "paper",
    outline: `M${left} ${joint}${fingers}${palm}${thumb}Z`,
    detail: seams.join(""),
  };
}

function magnifier(): CursorShape {
  const lens = 9;
  const radius = 6;
  const joint = lens + diagonal(radius);
  const end = lens + diagonal(2 * radius);
  return {
    tip: [lens, lens],
    outline: `${circle(lens, lens, radius)}M${joint} ${joint}L${end} ${end}`,
    detail: `M${lens - 2.5} ${lens}h5M${lens} ${lens - 2.5}v5`,
  };
}

function prohibited(): CursorShape {
  const radius = 8;
  const start = center - diagonal(radius);
  const end = center + diagonal(radius);
  return {
    tip: origin,
    outline: `${circle(center, center, radius)}M${start} ${start}L${end} ${end}`,
  };
}

export const cursors = {
  arrow: pointer(),
  link: hand([3, 7, 8, 9.5], true),
  text: { tip: origin, outline: "M8 3.5H14M11 3.5V18.5M8 18.5H14" },
  zoom: magnifier(),
  grab: hand([4, 3, 3.5, 5]),
  grabbing: hand([7.5, 6, 6.5, 7.5]),
  blocked: prohibited(),
  progress: { tip: origin, outline: "M11 4a7 7 0 1 0 7 7", detail: "M11 7v4l3 2" },
  move: {
    tip: origin,
    outline: "M11 3V19M3 11H19M8 6L11 3 14 6M8 16L11 19 14 16M6 8L3 11 6 14M16 8L19 11 16 14",
  },
} satisfies Record<string, CursorShape>;
