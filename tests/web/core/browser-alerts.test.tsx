import { BrowserAlerts, DeliveryHistory } from "@core/notifications/components/BrowserAlerts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../render";

vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const schemas = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  const query = schemas.zPushDeliveriesApiV1NotificationsPushDevicesDeviceIdDeliveriesGetQuery;
  const limit = query.shape.limit.unwrap().unwrap().max(2).default(2);
  return {
    ...schemas,
    zPushDeviceCreate: schemas.zPushDeviceCreate.extend({
      label: schemas.zPushDeviceCreate.shape.label.max(16),
    }),
    zPushDeliveriesApiV1NotificationsPushDevicesDeviceIdDeliveriesGetQuery: query.extend({ limit }),
  };
});
const api = vi.hoisted(() => ({ register: vi.fn(), pushConfig: vi.fn(), deliveries: vi.fn() }));
vi.mock("@core/notifications/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/notifications/api")>()),
  notificationsApi: api,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function open(history = false, canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      {history ? <DeliveryHistory id="device" /> : <BrowserAlerts canEdit={canEdit} />}
    </QueryClientProvider>,
  );
  return client;
}

function browser(permission = "default") {
  const subscribe = vi.fn().mockResolvedValue({
    endpoint: "https://example.test/push",
    toJSON: () => ({ keys: { auth: "auth", p256dh: "key" } }),
  });
  const register = vi.fn().mockResolvedValue({ active: {}, pushManager: { subscribe } });
  const requestPermission = vi.fn().mockResolvedValue("granted");
  vi.stubGlobal("Notification", { permission, requestPermission });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { serviceWorker: { register } });
  api.pushConfig.mockResolvedValue({ delivery_available: true, vapid_public_key: "-_8" });
  api.register.mockResolvedValue({ id: "device" });
  return { register, subscribe, requestPermission };
}

async function submit() {
  open();
  const input = await screen.findByRole("textbox");
  const button = screen.getByRole("button", { name: /Zapnout oznámení/ });
  fireEvent.change(input, { target: { value: "  " } });
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: "  Notebook  " } });
  fireEvent.click(button);
  return input;
}

it("registers the scoped worker with the decoded key and clears the label", async () => {
  const { register, subscribe } = browser();
  const input = await submit();
  await screen.findByText("Prohlížeč je připojený.");
  expect(input).toHaveValue("");
  expect(input).toHaveAttribute("maxlength", "16");
  expect(register).toHaveBeenCalledWith(expect.stringMatching(/^\/push-worker\.js\?title=./), {
    scope: "/push/",
  });
  expect(subscribe).toHaveBeenCalledWith({
    applicationServerKey: new Uint8Array([251, 255]),
    userVisibleOnly: true,
  });
  expect(api.register).toHaveBeenCalledWith({
    endpoint: "https://example.test/push",
    auth: "auth",
    p256dh: "key",
    command_id: expect.any(String),
    label: "Notebook",
  });
});

it.each([
  "denied",
  "redundant",
  "missing keys",
  "offline",
])("does not save a device on %s", async (failure) => {
  const { register, subscribe, requestPermission } = browser();
  if (failure === "denied") requestPermission.mockResolvedValue("denied");
  if (failure === "redundant")
    register.mockResolvedValue({
      installing: Object.assign(new EventTarget(), { state: "redundant" }),
    });
  if (failure === "missing keys") subscribe.mockResolvedValue({ toJSON: () => ({}) });
  if (failure === "offline") register.mockRejectedValue(new Error("offline"));
  const input = await submit();
  await screen.findAllByText(/Prohlížeč se nepodařilo připojit/);
  expect(api.register).not.toHaveBeenCalled();
  expect(input).toBeEnabled();
  if (failure === "denied") expect(register).not.toHaveBeenCalled();
});

it.each([
  ["denied", /Povolte oznámení/],
  ["insecure", /nepodporuje oznámení/],
  ["unavailable", /nemá aktivní službu/],
] as const)("explains %s before asking for permission", async (state, message) => {
  const { requestPermission } = browser(state === "denied" ? "denied" : "default");
  if (state === "insecure") vi.stubGlobal("isSecureContext", false);
  if (state === "unavailable") api.pushConfig.mockResolvedValue({ delivery_available: false });
  open();
  await screen.findByText(message);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(requestPermission).not.toHaveBeenCalled();
});

it("hides registration for read-only accounts even in a supported browser", async () => {
  browser();
  const client = open(false, false);
  await waitFor(() =>
    expect(client.getQueryState(["notifications", "push-config"])?.status).toBe("success"),
  );
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("loads delivery attempts only when opened and keeps failed attempts visible", async () => {
  api.deliveries.mockResolvedValue([]).mockResolvedValueOnce(
    ["accepted", "failed"].map((status, i) => ({
      id: String(i),
      status,
      attempts: i + 1,
      available_at: "2026-09-10T12:00:00Z",
    })),
  );
  open(true);
  expect(api.deliveries).not.toHaveBeenCalled();
  const toggle = screen.getByText("Historie doručení");
  fireEvent.click(toggle);
  await screen.findByText("Převzato doručovací službou");
  expect(api.deliveries).toHaveBeenCalledWith("device", 0, expect.anything());
  expect(screen.getByText("Odeslání selhalo").closest("div")).toHaveTextContent("Počet pokusů 2");
  fireEvent.click(await screen.findByText("Načíst další"));
  await waitFor(() => expect(api.deliveries).toHaveBeenCalledWith("device", 2, expect.anything()));
  await waitFor(() => expect(screen.queryByText("Načíst další")).toBeNull());
  fireEvent.click(toggle);
  expect(screen.queryByText("Odeslání selhalo")).toBeNull();
});
