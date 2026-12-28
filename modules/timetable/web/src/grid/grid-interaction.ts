import type { KeyboardEvent, RefObject } from "react";

import { motionReduced, playMotion } from "@bod/core";
import { useLayoutEffect, useRef } from "react";

const focusable =
  "button.timetable-lesson-content,button.timetable-more,button.planner-place:not(:disabled)";

export function moveGridFocus(event: KeyboardEvent<HTMLElement>) {
  const target = event.target;
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !event.key.startsWith("Arrow") ||
    !(target instanceof HTMLElement) ||
    !target.matches(focusable)
  )
    return;
  const cell = target.closest("td,li[data-slot]");
  if (!cell) return;
  const step = event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1;
  const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
  const nodes = [...cell.querySelectorAll<HTMLElement>(focusable)];
  const index = nodes.indexOf(target);
  const adjacent = nodes[index + step];
  let next: HTMLElement | undefined;
  if (adjacent) {
    const currentBox = target.getBoundingClientRect();
    const adjacentBox = adjacent.getBoundingClientRect();
    const alongside = adjacentBox.left >= currentBox.right || adjacentBox.right <= currentBox.left;
    if (vertical !== alongside) next = adjacent;
  }
  const row = cell.closest("tr");
  let sibling: Element | null = row && vertical ? row : cell;
  while (!next && sibling) {
    sibling = step === 1 ? sibling.nextElementSibling : sibling.previousElementSibling;
    const slot =
      row && vertical ? sibling?.children[(cell as HTMLTableCellElement).cellIndex] : sibling;
    const options = slot?.querySelectorAll<HTMLElement>(focusable);
    if (options?.length)
      next =
        options[
          vertical ? (step > 0 ? 0 : options.length - 1) : Math.min(index, options.length - 1)
        ];
  }
  if (next) {
    event.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

type Position = { slot: string; box: DOMRect; cell: HTMLElement };

export function useGridMotion(
  root: RefObject<HTMLDivElement | null>,
  date: string,
  perspective: string,
  pending: boolean,
  workspace: boolean,
) {
  const last = useRef<{
    date: string;
    perspective: string;
    positions: Map<string, Position>;
  } | null>(null);
  const animation = useRef<Animation | undefined>(undefined);
  useLayoutEffect(() => {
    const canvas = root.current?.querySelector<HTMLElement>("tbody,.timetable-agenda");
    if (!canvas || pending) return;
    if (motionReduced(canvas.ownerDocument)) {
      animation.current?.cancel();
      last.current = null;
      return;
    }
    const previous = last.current;
    const navigating = previous && (previous.date !== date || previous.perspective !== perspective);
    if (navigating) {
      animation.current?.cancel();
      animation.current = playMotion(canvas, [{ opacity: 0.84 }, { opacity: 1 }], "fast");
    }
    // pri prohlizeni se meni cela plocha, polohy jednotlivych hodin potrebuje jen editor
    if (workspace) {
      if (!previous || navigating) last.current = { date, perspective, positions: new Map() };
      return;
    }
    const nodes = canvas.querySelectorAll<HTMLElement>("[data-lesson-id]");
    if (
      !navigating &&
      previous &&
      previous.positions.size === nodes.length &&
      Array.from(nodes).every((node) => {
        const position = previous.positions.get(node.dataset.lessonId ?? "");
        const cell = node.closest<HTMLElement>("[data-slot]");
        return position && position.cell === cell && position.slot === cell?.dataset.slot;
      })
    )
      return;
    const positions = new Map<string, Position>();
    const origin = canvas.getBoundingClientRect();
    for (const node of nodes) {
      const cell = node.closest<HTMLElement>("[data-slot]");
      if (!cell) continue;
      const rect = node.getBoundingClientRect();
      const box = new DOMRect(rect.x - origin.x, rect.y - origin.y, rect.width, rect.height);
      positions.set(node.dataset.lessonId ?? "", { slot: cell.dataset.slot ?? "", box, cell });
    }
    last.current = { date, perspective, positions };
    if (!previous || navigating) return;
    const updates = [...positions].filter(
      ([id, position]) => previous.positions.get(id)?.slot !== position.slot,
    );
    if (updates.length > 10 || Math.abs(positions.size - previous.positions.size) > 10) return;
    for (const [id, position] of updates) {
      const prior = previous.positions.get(id)?.box;
      const node = [...position.cell.querySelectorAll<HTMLElement>("[data-lesson-id]")].find(
        (element) => element.dataset.lessonId === id,
      );
      if (!node) continue;
      const dx = prior ? prior.x - position.box.x : 0;
      const dy = prior ? prior.y - position.box.y : 0;
      // dlouhy presun by prekryl mezilehle hodiny
      const nearby =
        prior && Math.abs(dx) <= 2 * position.box.width && Math.abs(dy) <= 2 * position.box.height;
      playMotion(
        node,
        nearby
          ? [
              { transform: `translate(${dx}px, ${dy}px)`, opacity: 0.8 },
              { transform: "none", opacity: 1 },
            ]
          : [{ opacity: 0.65 }, { opacity: 1 }],
        nearby ? "surface" : "control",
        "glide",
      );
    }
    for (const [id, position] of previous.positions) {
      if (!positions.has(id) && position.cell.isConnected)
        playMotion(position.cell, [{ opacity: 0.55 }, { opacity: 1 }], "control");
    }
  });
}
