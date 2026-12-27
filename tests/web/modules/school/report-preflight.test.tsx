import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { PreflightForm } from "@modules/school/administration/collections/components/PreflightForm";
import "@modules/school/i18n";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const preflight = vi.hoisted(() => vi.fn());
vi.mock("@modules/school/administration/api", () => ({ preflightCollection: preflight }));
afterEach(() => {
  cleanup();
  preflight.mockReset();
});
function mount() {
  render(
    <ConfirmProvider>
      <PreflightForm collection="fixture" onClose={vi.fn()} />
    </ConfirmProvider>,
  );
  return screen.getByRole<HTMLButtonElement>("button", { name: "Zkontrolovat strukturu XML" });
}
const result = { collection_id: "fixture", sha256: "a".repeat(64), well_formed: true, issue: null };
it("sends original bytes and shows profile errors on well-formed XML", async () => {
  preflight.mockResolvedValue({
    ...result,
    profile_fields_checked: true,
    local_valid: false,
    issues: [{ code: "registry_xml_field_missing", field: "IZO", severity: "error" }],
  });
  const button = mount();
  const file = new File([new Uint8Array([60, 120, 62, 158, 60, 47, 120, 62])], "report.xml", {
    type: "application/xml",
  });
  const input = screen.getByLabelText(/Soubor XML/);
  fireEvent.change(input, { target: { files: [file] } });
  expect(preflight).not.toHaveBeenCalled();
  expect(button).toBeEnabled();
  if (!button.form) throw new Error("Missing preflight form");
  fireEvent.submit(button.form);
  await screen.findByText(/neprošlo kontrolou výkazového profilu/);
  expect(preflight).toHaveBeenCalledWith("fixture", {
    file_type: "SS.026",
    content_base64: "PHg+njwveD4=",
  });
  expect(screen.getByText(/Doplňte povinnou položku ve větě/)).toBeVisible();
  fireEvent.change(input, { target: { files: [] } });
  expect(screen.queryByText(result.sha256)).toBeNull();
  expect(button.disabled).toBe(true);
});
it("keeps the UTF-8 text mode separate from file input", async () => {
  preflight.mockResolvedValue({ ...result, profile_fields_checked: false, local_valid: false });
  const button = mount();
  fireEvent.click(screen.getByText("PO.026"));
  fireEvent.click(screen.getByText("Vložit text"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "<x/>" } });
  fireEvent.click(button);
  await screen.findByText(/SHA-256 vloženého textu/);
  expect(preflight).toHaveBeenCalledWith("fixture", { file_type: "PO.026", xml: "<x/>" });
  expect(screen.queryByText(/prošlo místní kontrolou/)).toBeNull();
});
it("rejects empty or oversized files before contacting the server", () => {
  const button = mount();
  for (const size of [0, 20_000_001]) {
    fireEvent.change(screen.getByLabelText(/Soubor XML/), { target: { files: [{ size }] } });
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Soubor je prázdný/)).toBeVisible();
  }
  expect(preflight).not.toHaveBeenCalled();
});
