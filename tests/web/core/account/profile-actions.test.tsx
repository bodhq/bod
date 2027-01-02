import { AuthenticatorSetup } from "@core/account/components/AuthenticatorSetup";
import { AvatarCropDialog } from "@core/account/components/AvatarCropDialog";
import { cropAvatar } from "@core/account/crop-avatar";
import AppearanceView from "@core/account/views/AppearanceView";
import { useAppearanceStore } from "@core/appearance/preferences";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const setTheme = vi.fn();
vi.mock("../../../../packages/core-web/node_modules/next-themes/dist/index.mjs", () => ({
  useTheme: () => ({ theme: "system", setTheme }),
}));
vi.mock("../../../../packages/core-web/node_modules/react-easy-crop/index.module.mjs", () => ({
  default: ({
    onCropComplete,
    mediaProps,
  }: {
    onCropComplete: (a: null, b: typeof area) => void;
    mediaProps: { onError: () => void };
  }) => (
    <>
      <button type="button" onClick={() => onCropComplete(null, area)}>
        Výřez
      </button>
      <button type="button" onClick={mediaProps.onError}>
        Chyba
      </button>
    </>
  ),
}));
vi.mock("@core/ui/visuals/QrCode", () => ({ QrCode: () => <span>QR</span> }));
const area = { x: 20, y: 40, width: 900, height: 900 };
const file = new File(["data"], "photo.png");
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useAppearanceStore.getState().reset();
});

function canvas() {
  const close = vi.fn(),
    drawImage = vi.fn();
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ close }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  const encode = vi
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation((callback, type) => callback(new Blob(["image"], { type })));
  return { close, drawImage, encode };
}

function dialog() {
  const onSave = vi.fn(),
    onClose = vi.fn(),
    revoke = vi.fn();
  class LocalURL extends URL {
    static createObjectURL = () => "blob:local";
    static revokeObjectURL = revoke;
  }
  vi.stubGlobal("URL", LocalURL);
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <AvatarCropDialog file={file} onSave={onSave} onClose={onClose} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { onSave, onClose, revoke, ...view };
}

it("saves the selected crop as a bounded webp and releases both image resources", async () => {
  const { close, drawImage } = canvas();
  const { onSave, onClose, revoke, unmount } = dialog();
  const save = screen.getByRole("button", { name: "Uložit fotografii" });
  expect(save).toBeDisabled();
  fireEvent.click(await screen.findByText("Výřez"));
  fireEvent.click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ name: "avatar.webp", type: "image/webp" }),
  );
  expect(drawImage).toHaveBeenCalledWith(expect.anything(), 20, 40, 900, 900, 0, 0, 512, 512);
  expect(close).toHaveBeenCalledOnce();
  unmount();
  expect(revoke).toHaveBeenCalledWith("blob:local");
});
it("never saves an unreadable photo", async () => {
  const { onSave } = dialog();
  fireEvent.click(await screen.findByText("Chyba"));
  expect(screen.getByText("Nepodařilo se načíst fotografii.")).toBeVisible();
  expect(screen.queryByText("Uložit fotografii")).toBeNull();
  expect(onSave).not.toHaveBeenCalled();
});
it("closes the bitmap on encoding failure", async () => {
  const { close, encode } = canvas();
  encode.mockImplementation((cb) => cb(null));
  await expect(cropAvatar(file, area)).rejects.toThrow();
  expect(close).toHaveBeenCalledOnce();
});
it("allows retry after a refused clipboard and only accepts a normalized six digit code", async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  const onChange = vi.fn();
  render(
    <AuthenticatorSetup
      enrollment={{ uri: "test", secret: "DEMOONLY" }}
      factor=""
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByText("Zadat klíč ručně"));
  fireEvent.click(screen.getByText("Zkopírovat klíč"));
  expect(await screen.findByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByText("Zkopírovat klíč"));
  expect(await screen.findByText("Klíč zkopírován")).toBeVisible();
  expect(writeText).toHaveBeenLastCalledWith("DEMOONLY");
  const input = screen.getByRole("textbox");
  for (const value of ["12a", "1234567", "123- 456"])
    fireEvent.change(input, { target: { value } });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledWith("123456");
});
it("requires confirmation to reset custom appearance", async () => {
  render(
    <ConfirmProvider>
      <AppearanceView />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByText("Tmavý"));
  expect(setTheme).toHaveBeenCalledWith("dark");
  fireEvent.click(screen.getByText("Plné"));
  expect(useAppearanceStore.getState().corners).toBe("round");
  const name = "Obnovit výchozí vzhled";
  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
  await waitFor(() => expect(useAppearanceStore.getState().corners).toBe("soft"));
  expect(setTheme).toHaveBeenLastCalledWith("system");
});
