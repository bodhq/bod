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

  function mockTravel(finished: Promise<void>) {
    const label = document.createElement("span");
    label.className = "button-content";
    button.append(label);
    Object.defineProperty(label, "getAnimations", {
      value: () => [{ transitionProperty: "transform", finished }],
    });
  }

  it("waits for the press transition even when a tap ends in the same frame", async () => {
    const travel = Promise.withResolvers<void>();
    mockTravel(travel.promise);
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    fireEvent.pointerUp(button);
    vi.advanceTimersToNextFrame();
    expect(button).toHaveAttribute("data-pointer-pressed", "true");
    vi.advanceTimersByTime(600);
    expect(button).toHaveAttribute("data-pointer-pressed", "true");
    travel.resolve();
    await travel.promise;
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

  it("releases a tap even if the transition is cancelled", async () => {
    const travel = Promise.withResolvers<void>();
    mockTravel(travel.promise);
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    fireEvent.pointerUp(button);
    travel.reject(new Error("cancelled"));
    await Promise.resolve();
    expect(button).not.toHaveAttribute("data-pointer-pressed");
  });

  it("does not release a newer press when an earlier transition ends", async () => {
    mockTravel(Promise.resolve());
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    fireEvent.pointerUp(button);
    fireEvent.pointerDown(button, { isPrimary: true, button: 0 });
    await Promise.resolve();
    expect(button).toHaveAttribute("data-pointer-pressed", "true");
    fireEvent.blur(window);
    expect(button).not.toHaveAttribute("data-pointer-pressed");
  });
});
