import { useAuthStore } from "@core/auth/store";
import "@modules/school/i18n";
import { records } from "@modules/school/identity/api";
import { RevealValue } from "@modules/school/identity/components/RevealValue";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const result = { kind: "legal_name", value: "Eva Malá" };
const version = useAuthStore.getState().sessionVersion;
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  useAuthStore.setState({ sessionVersion: version });
});

function open(proposal?: string) {
  const ui = (student: string, id?: string) => (
    <RevealValue student={student} field="legal_name" proposal={id} />
  );
  const { rerender } = render(ui("a", proposal));
  fireEvent.click(screen.getByText(proposal ? "Zobrazit návrh žadatele" : "Zobrazit ověřený údaj"));
  const password = screen.getByLabelText(/Aktuální heslo/);
  const otp = screen.getByLabelText(/Kód při zapnutém/);
  fireEvent.change(password, { target: { value: "test-only" } });
  fireEvent.change(otp, { target: { value: " 123456 " } });
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit" }));
  expect(password).toHaveValue("");
  expect(otp).toHaveValue("");
  return (student: string, id?: string) => rerender(ui(student, id));
}

it.each([
  "student",
  "proposal",
  "session",
  "hidden",
  "manual",
])("clears sensitive values on %s change", async (mode) => {
  const reveal = vi.spyOn(records, "reveal").mockResolvedValue(result);
  const update = open("first");
  await screen.findByText(result.value);
  expect(reveal).toHaveBeenCalledWith(
    "a",
    "legal_name",
    {
      password: "test-only",
      otp: "123456",
      proposal_id: "first",
    },
    expect.anything(),
  );
  if (mode === "student") update("b", "first");
  if (mode === "proposal") update("a", "second");
  if (mode === "session") act(() => useAuthStore.setState({ sessionVersion: version + 1 }));
  if (mode === "hidden") {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
  }
  if (mode === "manual") fireEvent.click(screen.getByRole("button", { name: "Skrýt" }));
  expect(screen.queryByText(result.value)).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("aborts pending disclosure and ignores a late response", async () => {
  let finish!: (value: typeof result) => void;
  const reveal = vi.spyOn(records, "reveal").mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  open();
  expect(screen.getByRole("button", { name: "Zobrazit" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Zrušit" }));
  expect(mustExist(reveal.mock.calls[0])[3]?.aborted).toBe(true);
  await act(async () => finish(result));
  expect(screen.queryByText(result.value)).toBeNull();
});

it("removes the value after thirty seconds", async () => {
  vi.useFakeTimers();
  vi.spyOn(records, "reveal").mockResolvedValue(result);
  open();
  await act(async () => {});
  act(() => vi.advanceTimersByTime(29999));
  expect(screen.getByText(result.value)).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText(result.value)).toBeNull();
});

it("does not display server error details after denial", async () => {
  vi.spyOn(records, "reveal").mockRejectedValue(new Error(result.value));
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent(/Ověřte oprávnění/);
  expect(screen.queryByText(result.value)).toBeNull();
});
