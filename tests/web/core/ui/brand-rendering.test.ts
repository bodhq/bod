import { observeCursors } from "@core/appearance/cursors";
import design from "@core/appearance/cursors.json";
import { mountGlass } from "@core/ui/brand/glass";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const root = document.documentElement;
const original = root.style.cssText;
const theme = root.dataset.theme;
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const stop of cleanups.splice(0)) stop();
  root.style.cssText = original;
  if (theme === undefined) delete root.dataset.theme;
  else root.dataset.theme = theme;
  delete root.dataset.cursorsReady;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function palette(color: string) {
  root.style.setProperty("--color-text-primary", color);
  root.style.setProperty("--theme-surface-0", "white");
  root.style.setProperty("--color-brand-base", "green");
  root.dataset.theme = color;
}

it.each([true, false])("commits only the last decoded cursor set (retina %s)", async (retina) => {
  vi.stubGlobal("CSS", { supports: () => retina });
  vi.stubGlobal("Path2D", class {});
  const pen = { stroke: vi.fn(), fill: vi.fn(), scale: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    pen as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(
    () => "data:image/png," + root.dataset.theme,
  );
  let release!: () => void;
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode() {
        if (this.src.endsWith("blue")) return slow;
        if (this.src.endsWith("red")) return Promise.reject(new Error("decode"));
        return Promise.resolve();
      }
    },
  );
  palette("blue");
  const stop = observeCursors();
  cleanups.push(stop);
  expect(root.dataset.cursorsReady).toBeUndefined();
  palette("green");
  await vi.waitFor(() => expect(root.dataset.cursorsReady).toBe("true"));
  release();
  palette("red");
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (const [name, shape] of Object.entries(design.cursors)) {
    const image = root.style.getPropertyValue("--cursor-" + name + "-image");
    expect(image).toContain("png,green");
    expect(image.includes("image-set")).toBe(retina);
    expect(root.style.getPropertyValue("--cursor-" + name + "-value")).toContain(
      shape.tip.join(" "),
    );
  }
  stop();
  palette("black");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(root.style.getPropertyValue("--cursor-arrow-image")).toContain("png,green");
});

it("leaves native fallback in place without canvas support", () => {
  palette("black");
  vi.stubGlobal("CSS", { supports: () => false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  cleanups.push(observeCursors());
  expect(root.dataset.cursorsReady).toBeUndefined();
  expect(mountGlass(document.body)).toBeUndefined();
});

it.each(["compile", "link", "render"])("cleans up glass on %s termination", async (mode) => {
  const host = document.createElement("section");
  document.body.append(host);
  cleanups.push(() => host.remove());
  Object.defineProperties(host, { clientWidth: { value: 1600 }, clientHeight: { value: 1000 } });
  vi.stubGlobal("devicePixelRatio", 3);
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());

  const gl = {
    createProgram: () => ({}),
    createShader: () => (mode === "compile" ? null : {}),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    attachShader: vi.fn(),
    deleteShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: () => mode !== "link",
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    getUniformLocation: (_: unknown, key: string) => key,
    uniform1f: vi.fn(),
    uniform2f: vi.fn(),
    uniform1i: vi.fn(),
    viewport: vi.fn(),
    drawArrays: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    gl as unknown as WebGL2RenderingContext,
  );
  const dispose = mountGlass(host);
  if (dispose) cleanups.push(dispose);
  expect(host.childElementCount).toBe(0);
  if (mode === "render") {
    expect(gl.viewport).toHaveBeenCalledWith(0, 0, 1600, 1000);
    mustExist(frames.shift())(100);
    mustExist(frames.shift())(5100);
    expect(gl.uniform1f).toHaveBeenLastCalledWith("time", 1);
    expect(frames).toHaveLength(0);
    root.dataset.theme = "dark";
    await Promise.resolve();
    expect(gl.uniform1i).toHaveBeenLastCalledWith("dark", 1);
    mustExist(host.querySelector("canvas")).dispatchEvent(new Event("webglcontextlost"));
    dispose?.();
    expect(host.childElementCount).toBe(0);
  }
  expect(gl.deleteProgram).toHaveBeenCalledOnce();
});
