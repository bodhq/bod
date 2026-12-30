import type { PanelTrack } from "@bod/core";

function fade(progress: number) {
  const x = Math.max(0, Math.min(1, progress));
  return x * x * (3 - 2 * x);
}

// Viditelná část má vlastní zaoblené rohy. Text se pohne pouze o vnitřní odsazení.
function dockedMotion(grid: Element, panel: Element, left: boolean): PanelTrack[] {
  const size = left ? "var(--context-pane-width)" : "var(--chat-panel-width)";
  const tracks: PanelTrack[] = [
    [
      grid,
      (progress) => {
        const track = `minmax(0, calc(${size} * ${progress}))`;
        return {
          gridTemplateColumns: left ? `${track} minmax(0, 1fr)` : `minmax(0, 1fr) ${track}`,
          columnGap: `calc(var(--bod-space-4) * ${progress})`,
        };
      },
    ],
    [
      panel,
      (progress) => {
        const hidden = `${100 * (1 - progress)}%`;
        const inset = left ? `0 0 0 ${hidden}` : `0 ${hidden} 0 0`;
        return {
          clipPath: `inset(${inset} round var(--radius-context))`,
          opacity: fade(progress / 0.8),
        };
      },
    ],
  ];
  const content = panel.querySelector(
    ":scope > :is(.communication-directory-body, .communication-context-content)",
  );
  if (content)
    tracks.push([
      content,
      (progress) => ({
        transform: `translateX(calc((100% - var(--bod-space-4)) * ${(left ? 1 : -1) * (1 - progress)}))`,
        // Měkký okraj sleduje odkrytou šířku pouze na obsahu, rámeček zůstává ostrý.
        "--chat-reveal": `linear-gradient(to ${left ? "right" : "left"}, black ${125 * progress - 25}%, transparent ${100 * progress}%)`,
        opacity: fade((progress - 0.5) * 2),
      }),
    ]);
  return tracks;
}

export function directoryMotion(layout: HTMLElement): PanelTrack[] {
  const grid = layout.closest(".ui-master-detail");
  const panel = grid?.querySelector(
    ":scope > .ui-master-detail-navigation > .communication-directory",
  );
  return grid && panel ? dockedMotion(grid, panel, true) : [];
}

export function detailMotion(layout: HTMLElement): PanelTrack[] {
  const panel = layout.querySelector(":scope > .communication-context-panel");
  return panel ? dockedMotion(layout, panel, false) : [];
}

export function drawerMotion(layout: HTMLElement): PanelTrack[] {
  const panel = layout.querySelector(":scope > .communication-context-panel");
  const shade = layout.querySelector(":scope > .communication-context-dismiss");
  if (!panel || !shade) return [];
  return [
    [
      panel,
      (progress) => ({
        opacity: fade(progress / 0.8),
        transform: `translateX(${100 * (1 - progress)}%)`,
      }),
    ],
    [shade, (progress) => ({ opacity: progress / 2 })],
  ];
}
