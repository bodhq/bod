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
    fireEvent.pointerDown(button, { button: 0 });
    const rest = button.style.getPropertyValue("--button-travel");
    fireEvent.pointerUp(button);
    vi.advanceTimersToNextFrame();
    expect(button.style.getPropertyValue("--button-travel")).not.toBe(rest);
    vi.advanceTimersByTime(600);
    expect(button.style.getPropertyValue("--button-travel")).toBe(rest);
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
    fireEvent.pointerDown(button, { button: 0, pointerType: "touch" });
    const rest = button.style.getPropertyValue("--button-travel");
    vi.advanceTimersToNextFrame();
    expect(button.style.getPropertyValue("--button-travel")).not.toBe(rest);
    fireEvent.pointerCancel(button);
    vi.advanceTimersToNextFrame();
    expect(button.style.getPropertyValue("--button-travel")).toBe(rest);
    expect(button).not.toHaveAttribute("data-pointer-pressed");
  });
});
