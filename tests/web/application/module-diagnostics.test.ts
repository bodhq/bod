import { afterEach, describe, expect, it, vi } from "vitest";

import { warnModule } from "../../../apps/web/src/application/module-diagnostics";

describe("warnModule diagnostics", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sanitizes module identifiers and never forwards raw values", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});

    warnModule({
      code: "module_load_failed",
      id: "timetable",
      entry: "plugin",
      timeout: true,
    });
    warnModule({
      code: "unsupported_extension_version",
      id: "https://evil.example/token=secret",
      extensionVersion: "2; drop table",
    });
    warnModule({
      code: "duplicate_module_extension",
      extension: "records.lesson-choice",
      providers: ["timetable", "bad/provider", "calendar"],
    });

    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy.mock.calls[0]?.[0]).toBe("module_load_failed");
    expect(spy.mock.calls[0]?.[2]).toEqual({
      id: "timetable",
      entry: "plugin",
      timeout: true,
    });
    expect(spy.mock.calls[1]?.[2]).toEqual({
      id: null,
      extensionVersion: null,
    });
    expect(spy.mock.calls[2]?.[2]).toEqual({
      extension: "records.lesson-choice",
      providers: ["calendar", null, "timetable"],
    });
  });
});
