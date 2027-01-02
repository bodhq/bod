import { downloadCsv } from "@core/files/export";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("quotes Czech CSV, neutralizes formulas without changing negative numbers and releases the download URL", async () => {
  vi.useFakeTimers();
  const revoke = vi.fn(),
    create = vi.fn((_blob: Blob) => "blob:csv");
  class CsvURL extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  }
  vi.stubGlobal("URL", CsvURL);
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.download).toBe("Škola-1-A.csv");
    expect(this.href).toBe("blob:csv");
  });
  downloadCsv(
    "Škola/1:A.csv",
    ["Jméno", "Skóre"],
    [
      ['Novák; "A"', -3],
      [" =1+1", "-2"],
      ["@x", "+y"],
    ],
  );
  expect(click).toHaveBeenCalledOnce();
  const blob = create.mock.calls[0]?.[0];
  expect(blob?.type).toBe("text/csv;charset=utf-8");
  expect(await blob?.text()).toBe(
    '"Jméno";"Skóre"\r\n"Novák; ""A""";"-3"\r\n"\' =1+1";"\'-2"\r\n"\'@x";"\'+y"',
  );
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(10000);
  expect(revoke).toHaveBeenCalledWith("blob:csv");
});
