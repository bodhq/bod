import { drawerTracks, type PanelTrack } from "@bod/core";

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
          clipPath: `inset(${inset} round var(--chat-panel-radii))`,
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
      (progress) => {
        const end = `calc(${100 * progress}% + ${progress} * var(--edge-span))`;
        return {
          transform: `translateX(calc((100% - var(--bod-space-4)) * ${(left ? 1 : -1) * (1 - progress)}))`,
          // Poslední snímek už odkrývá celý obsah včetně okraje.
          "--chat-reveal": `linear-gradient(to ${left ? "right" : "left"},
            black calc(${end} - var(--edge-span)),
            var(--edge-high) calc(${end} - 0.75 * var(--edge-span)),
            var(--edge-low) calc(${end} - 0.25 * var(--edge-span)),
            transparent ${end})`,
          opacity: fade((progress - 0.5) * 2),
        };
      },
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
  const chat = layout.querySelector(":scope > .communication-thread");
  const shade = layout.querySelector(":scope > .communication-context-dismiss > .ui-drawer-shade");
  if (!panel || !chat || !shade) return [];
  return drawerTracks(panel, chat, shade, "right");
}
