import { AnswerOptions, QuestionWorkspace } from "@core/ui/forms/QuestionWorkspace";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Options({ initial = ["A", "B"] }: { initial?: string[] }) {
  const [values, set] = useState(initial);
  const [correct, mark] = useState(1);
  return (
    <AnswerOptions
      values={values}
      correct={correct}
      maximum={4}
      maxLength={5}
      onChange={(next, selected) => {
        set(next);
        mark(selected);
      }}
    />
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const values = () => screen.getAllByRole<HTMLInputElement>("textbox").map((input) => input.value);

const paste = (text: string) =>
  fireEvent.paste(screen.getByLabelText("Možnost 1"), {
    clipboardData: { getData: () => text },
  });

it("keeps the correct answer attached to its value on insertion and clears it on deletion", () => {
  render(<Options />);
  paste(" C \r\n\n D ");
  expect(values()).toEqual(["C", "D", "B"]);
  expect(button("Označit možnost 3 jako správnou")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("Odebrat možnost 3"));
  expect(screen.queryByRole("button", { pressed: true })).toBeNull();
  fireEvent.click(button("Označit možnost 1 jako správnou"));
  fireEvent.click(button("Odebrat možnost 2"));
  expect(button("Odebrat možnost 1")).toBeDisabled();
  expect(button("Označit možnost 1 jako správnou")).toHaveAttribute("aria-pressed", "true");
});

it.each(["A\nB\nC\nD", "123456\nB"])("rejects an oversized paste atomically (%s)", (text) => {
  render(<Options />);
  paste(text);
  expect(values()).toEqual(["A", "B"]);
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Možnost 1"), { target: { value: " B " } });
  expect(screen.queryByText(/Zkontrolujte počet/)).toBeNull();
  expect(screen.getByText("Každá možnost musí mít jiný název.")).toBeVisible();
});

it("replaces unused rows and focuses the new option after Enter outside composition", () => {
  vi.useFakeTimers();
  render(<Options initial={["", "", ""]} />);
  paste("A\n B");
  const input = screen.getByLabelText("Možnost 1");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(values()).toEqual(["A", "B"]);
  fireEvent.keyDown(input, { key: "Enter" });
  act(() => vi.advanceTimersToNextFrame());
  expect(values()).toEqual(["A", "", "B"]);
  expect(screen.getByLabelText("Možnost 2")).toHaveFocus();
  fireEvent.click(button("Přidat možnost"));
  expect(button("Přidat možnost")).toBeDisabled();
});

it("edits a copy independently, moves it and focuses the adjacent question after removal", () => {
  vi.useFakeTimers();
  function Editor() {
    const [fields, set] = useState<{ id: string; title: string }[]>([]);
    return (
      <QuestionWorkspace
        fields={fields}
        maximum={2}
        onChange={set}
        create={(copy) => ({ id: crypto.randomUUID(), title: copy?.title ?? "" })}
        complete={(field) => !!field.title}
        summary={(field) => field.title}
      >
        {(field, update) => (
          <input value={field.title} onChange={(event) => update({ title: event.target.value })} />
        )}
      </QuestionWorkspace>
    );
  }
  render(<Editor />);
  fireEvent.click(button("Přidat otázku"));
  const input = () => screen.getByRole("textbox");
  fireEvent.change(input(), { target: { value: "Originál" } });
  fireEvent.click(button("Duplikovat otázku"));
  expect(input()).toHaveValue("Originál");
  expect(button("Duplikovat otázku")).toBeDisabled();
  fireEvent.change(input(), { target: { value: "Kopie" } });
  fireEvent.click(button("Přesunout výš"));
  expect(button("Přesunout výš")).toBeDisabled();
  expect(input()).toHaveValue("Kopie");
  fireEvent.click(button("Přesunout níž"));
  fireEvent.click(button("Odebrat otázku"));
  const selected = screen.getByRole("button", { pressed: true });
  selected.scrollIntoView = vi.fn();
  act(() => vi.advanceTimersToNextFrame());
  expect(input()).toHaveValue("Originál");
  expect(input()).toHaveFocus();
  expect(selected.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  expect(button("Odebrat otázku")).toBeDisabled();
});
