import type { Row } from "@bod/core";
import type { DragEvent } from "react";
import type { useTimetableStudio } from "./useTimetableStudio";

import { playMotion } from "@bod/core";
import { useEffect, useRef, useState } from "react";

type Studio = ReturnType<typeof useTimetableStudio>;
type Drag = { source: HTMLButtonElement; entry: Row; revision: string | undefined };
function viewport(node: HTMLElement) {
  let parent: HTMLElement | null = node;
  while (parent) {
    if (
      parent.scrollHeight > parent.clientHeight + 1 &&
      ["auto", "scroll"].includes(getComputedStyle(parent).overflowY)
    )
      return parent;
    parent = parent.parentElement;
  }
  const root = node.ownerDocument.scrollingElement;
  if (root && root.scrollHeight > root.clientHeight) return root;
}
export function useLessonDrag(studio?: Studio) {
  const [drag, setDrag] = useState<Drag>();
  const active = useRef<HTMLElement | null>(null);
  const notice = useRef<HTMLSpanElement>(null);
  const dropped = useRef(false);
  const entry =
    drag &&
    studio?.writable &&
    studio.data.overview?.revision === drag.revision &&
    studio.visibleEntries.some((row) => row.id === drag.entry.id)
      ? drag.entry
      : undefined;
  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    let speed = 0;
    const scroller = viewport(drag.source);
    const step = () => {
      if (!scroller || !speed) {
        frame = 0;
        return;
      }
      scroller.scrollTop += speed;
      frame = requestAnimationFrame(step);
    };
    const update = (event: globalThis.DragEvent) => {
      if (!scroller) return;
      const area =
        scroller === document.scrollingElement
          ? new DOMRect(0, 0, scroller.clientWidth, scroller.clientHeight)
          : scroller.getBoundingClientRect();
      const edge = Math.min(56, area.height / 5);
      const y = event.clientY;
      speed =
        event.clientX < area.left || event.clientX > area.right
          ? 0
          : y < area.top + edge
            ? -8
            : y > area.bottom - edge
              ? 8
              : 0;
      if (!frame && speed) frame = requestAnimationFrame(step);
    };
    const finish = () => {
      if (!dropped.current && drag.source.isConnected)
        playMotion(
          drag.source,
          [
            { opacity: 0.55, transform: "scale(.97)" },
            { opacity: 1, transform: "none" },
          ],
          "control",
          "settle",
        );
      setDrag(undefined);
    };
    window.addEventListener("dragover", update);
    window.addEventListener("dragend", finish);
    window.addEventListener("drop", finish);
    window.addEventListener("blur", finish);
    return () => {
      if (active.current) delete active.current.dataset.drop;
      active.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener("dragover", update);
      window.removeEventListener("dragend", finish);
      window.removeEventListener("drop", finish);
      window.removeEventListener("blur", finish);
    };
  }, [drag]);
  const start = (event: DragEvent<HTMLButtonElement>, item: Row) => {
    if (!studio?.writable || item.is_locked || studio.selected) {
      event.preventDefault();
      return;
    }
    dropped.current = false;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-bod-lesson", String(item.id));
    const source = event.currentTarget;
    event.dataTransfer.setDragImage(
      source,
      Math.min(32, source.clientWidth / 2),
      Math.min(24, source.clientHeight / 2),
    );
    setDrag({ entry: item, source, revision: studio.data.overview?.revision });
  };
  function target(
    initial: Row,
    destination: (lessonId?: string) => {
      problem?: string;
      warning?: string;
      hint?: string;
      onPlace?: () => void;
    },
  ) {
    if (
      !entry ||
      !studio ||
      (entry.time_slot_id === initial.time_slot_id && entry.day_of_week === initial.day_of_week)
    )
      return {};
    // u soubeznych skupin patri cil konkretni hodine pod ukazatelem
    const resolve = (event: DragEvent<HTMLDivElement>) => {
      const lesson =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-lesson-id]")
          : null;
      const node = lesson ?? event.currentTarget;
      if (active.current !== node) {
        if (active.current) delete active.current.dataset.drop;
        active.current = node;
        const action = destination(lesson?.dataset.lessonId);
        node.dataset.drop =
          action.problem || !action.onPlace ? "blocked" : action.warning ? "warning" : "ready";
        if (notice.current)
          notice.current.textContent = action.problem ?? action.warning ?? action.hint ?? "";
      }
      return node;
    };
    const over = (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = resolve(event).dataset.drop === "blocked" ? "none" : "move";
    };
    return {
      onDragEnter: over,
      onDragOver: over,
      onDragLeave: (event: DragEvent<HTMLDivElement>) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        if (active.current && event.currentTarget.contains(active.current)) {
          delete active.current.dataset.drop;
          active.current = null;
        }
      },
      onDrop: (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        const { problem, onPlace } = destination(resolve(event).dataset.lessonId);
        if (
          !onPlace ||
          problem ||
          event.dataTransfer.getData("application/x-bod-lesson") !== String(entry.id)
        )
          return;
        dropped.current = true;
        onPlace();
        setDrag(undefined);
      },
    };
  }
  return { entry, start, target, notice };
}
