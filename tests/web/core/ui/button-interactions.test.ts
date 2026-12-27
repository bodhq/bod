import { bindButtonInteractions } from "@core/ui/actions/button-interactions";
import { fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("raised button feedback", () => {
  let button: HTMLButtonElement;
  let dispose: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    button = document.createElement("button");
    button.className = "ui-button";
    document.body.append(button);
    dispose = bindButtonInteractions();
  });

  afterEach(() => {
    dispose();
    button.remove();
    delete document.documentElement.dataset.reduceMotion;
    vi.useRealTimers();
  });

  it("shows a tap completed within one frame and settles without a timer", () => {
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    fireEvent.pointerUp(button);
    vi.advanceTimersToNextFrame();
    expect(button).toHaveAttribute("data-pointer-pressed", "true");
    vi.advanceTimersByTime(600);
    expect(button).not.toHaveAttribute("data-pointer-pressed");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("releases a keyboard press when focus moves before keyup", () => {
    button.focus();
    fireEvent.keyDown(button, { key: " " });
    expect(button).toHaveAttribute("data-keyboard-pressed", "true");
    button.blur();
    expect(button).not.toHaveAttribute("data-keyboard-pressed");
  });

  it("resets a cancelled touch immediately with motion disabled", () => {
    document.documentElement.dataset.reduceMotion = "true";
    fireEvent.pointerDown(button, { isPrimary: true, button: 0, pointerType: "touch" });
    vi.advanceTimersToNextFrame();
    expect(button).toHaveAttribute("data-pointer-pressed", "true");
    fireEvent.pointerCancel(button);
    vi.advanceTimersToNextFrame();
    expect(button).not.toHaveAttribute("data-pointer-pressed");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves hover and declarative state changes entirely to CSS", async () => {
    fireEvent.pointerOver(button);
    fireEvent.pointerOut(button);
    button.disabled = true;
    await Promise.resolve();
    expect(vi.getTimerCount()).toBe(0);
    expect(button.style.length).toBe(0);
  });

  it("does not release a newer press on the previous tap's frame", () => {
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    fireEvent.pointerUp(button);
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    vi.advanceTimersByTime(100);
    expect(button).toHaveAttribute("data-pointer-pressed", "true");
    fireEvent.blur(window);
    expect(button).not.toHaveAttribute("data-pointer-pressed");
  });
});
