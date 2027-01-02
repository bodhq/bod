import { ClockFields, clockValue, readClock } from "@core/ui/forms/ClockFields";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";

import { render } from "../../render";

afterEach(cleanup);

function ClockEditor() {
  const [clock, setClock] = useState(readClock(""));
  const value = clockValue(clock);
  return (
    <>
      <ClockFields clock={clock} error={value ? "" : "Čas není platný"} onChange={setClock} />
      <output>{value}</output>
    </>
  );
}

function start() {
  render(<ClockEditor />);
  const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
  return { hour: field("Hodina"), minute: field("Minuta"), value: screen.getByRole("status") };
}

it("advances only for a valid hour and pads single digits on blur", () => {
  const { hour, minute, value } = start();
  hour.focus();
  expect(hour.selectionEnd).toBe(2);
  fireEvent.change(hour, { target: { value: "25" } });
  expect(hour).toHaveFocus();
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.change(hour, { target: { value: "12" } });
  expect(minute).toHaveFocus();
  fireEvent.change(minute, { target: { value: "3" } });
  fireEvent.blur(minute);
  expect(minute).toHaveValue("03");
  expect(value).toHaveTextContent("12:03");
  fireEvent.change(hour, { target: { value: "xx" } });
  expect(hour).toHaveValue("12");
  hour.focus();
  expect(fireEvent.keyDown(hour, { key: "Enter" })).toBe(false);
  expect(minute).toHaveFocus();
});

it("wraps hours and minutes independently and synchronizes choices", () => {
  const { hour, minute, value } = start();
  const select = (name: string, label: string) =>
    fireEvent.click(within(screen.getByRole("radiogroup", { name })).getByText(label));
  select("Hodina", "23");
  select("Minuta", "55");
  expect(value).toHaveTextContent("23:55");
  fireEvent.keyDown(hour, { key: "ArrowUp" });
  expect(value).toHaveTextContent("00:55");
  select("Minuta", "00");
  fireEvent.keyDown(minute, { key: "ArrowDown" });
  expect(value).toHaveTextContent("00:59");
});

it.each([
  [" 9:05 ", "09:05"],
  ["2345", "23:45"],
  ["24:60", ""],
  ["text", "08:00"],
])("pastes %s without accepting an invalid time", (text, expected) => {
  const { minute, value } = start();
  fireEvent.paste(minute, { clipboardData: { getData: () => text } });
  expect(value.textContent).toBe(expected);
  if (!expected) expect(screen.getByRole("alert")).toBeVisible();
});
