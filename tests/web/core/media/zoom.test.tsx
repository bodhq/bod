import { useMediaZoom } from "@core/media/hooks/useMediaZoom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { mustExist } from "../../must-exist";

afterEach(cleanup);

function Viewer({ ready = true }) {
  const { stage, percent } = useMediaZoom(ready);
  return (
    <dialog open>
      <div ref={stage}>
        <img alt="preview" />
      </div>
      <output>{percent}%</output>
    </dialog>
  );
}

function viewer() {
  const { rerender } = render(<Viewer />);
  const image = screen.getByRole("img");
  const area = mustExist(image.parentElement);
  const held = new Set<number>();
  Object.assign(area, {
    getBoundingClientRect: () => new DOMRect(0, 0, 400, 200),
    setPointerCapture: (id: number) => held.add(id),
    hasPointerCapture: (id: number) => held.has(id),
    releasePointerCapture: (id: number) => held.delete(id),
  });
  Object.defineProperties(area, { clientWidth: { value: 400 }, clientHeight: { value: 200 } });
  Object.defineProperties(image, { offsetWidth: { value: 400 }, offsetHeight: { value: 200 } });
  function pointer(type: string, id: number, x: number, pointerType = "touch", buttons = 1) {
    fireEvent(
      image,
      new PointerEvent(type, {
        pointerId: id,
        clientX: x,
        clientY: 100,
        buttons,
        pointerType,
        bubbles: true,
      }),
    );
  }
  return {
    area,
    image,
    held,
    pointer,
    key: (key: string) => fireEvent.keyDown(image, { key }),
    reset: () => rerender(<Viewer ready={false} />),
    percent: screen.getByRole("status"),
  };
}

it("bounds keyboard pan and zoom and releases shortcuts when the preview unloads", () => {
  const { key, image, area, percent, reset } = viewer();
  expect(key("ArrowUp")).toBe(true);
  expect(fireEvent.keyDown(image, { key: "+", ctrlKey: true })).toBe(true);
  expect(key("+")).toBe(false);
  expect(percent).toHaveTextContent("125%");
  key("ArrowLeft");
  key("ArrowDown");
  expect(image.style.transform).toContain("translate3d(50px, -25px");
  key("-");
  expect(area).toHaveAttribute("data-viewer-space");
  for (let i = 0; i < 10; i++) key("=");
  expect(percent).toHaveTextContent("600%");
  key("0");
  expect(percent).toHaveTextContent("100%");
  key("+");
  reset();
  expect(image.style.transform).toBe("");
  expect(key("+")).toBe(true);
  expect(percent).toHaveTextContent("100%");
});

it("anchors mouse zoom at the cursor and clears a lost mouse release", () => {
  const { pointer, image, area, held } = viewer();
  pointer("pointerdown", 1, 300, "mouse");
  pointer("pointerup", 1, 300, "mouse");
  expect(image.style.transform).toContain("translate3d(-100px, 0px, 0) scale(2)");
  pointer("pointerdown", 1, 300, "mouse");
  pointer("pointermove", 1, 350, "mouse");
  expect(area).toHaveAttribute("data-panning");
  expect(image.style.transform).toContain("-50px");
  pointer("pointermove", 1, 360, "mouse", 0);
  expect(area).not.toHaveAttribute("data-panning");
  expect(held.size).toBe(0);
});

it("ignores duplicate wheel zoom during pinch and cancels both pointers on blur", () => {
  const { area, percent, held, pointer } = viewer();
  pointer("pointerdown", 1, 150);
  pointer("pointerdown", 2, 250);
  pointer("pointermove", 2, 350);
  fireEvent.wheel(area, { deltaY: -120, ctrlKey: true });
  expect(percent).toHaveTextContent("200%");
  fireEvent(window, new Event("blur"));
  expect(held.size).toBe(0);
  pointer("pointermove", 2, 220);
  expect(percent).toHaveTextContent("200%");
  for (let i = 0; i < 2; i++) {
    pointer("pointerdown", 1, 200);
    pointer("pointerup", 1, 200);
  }
  expect(percent).toHaveTextContent("100%");
});

it("uses the initial scale throughout a Safari gesture and accepts wheel again afterwards", () => {
  const { area, percent } = viewer();
  function gesture(type: string, scale: number) {
    fireEvent(
      area,
      Object.assign(new Event(type, { cancelable: true }), { scale, clientX: 100, clientY: 50 }),
    );
  }
  gesture("gesturestart", 1);
  gesture("gesturechange", 1.5);
  gesture("gesturechange", 2);
  expect(percent).toHaveTextContent("200%");
  gesture("gestureend", 2);
  fireEvent.wheel(area, { deltaY: 1, deltaMode: 2 });
  expect(percent).toHaveTextContent("121%");
  fireEvent.wheel(area, { deltaY: 10, deltaMode: 1 });
  expect(percent).toHaveTextContent("100%");
});
