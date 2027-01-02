import { apiClient } from "@core/api/client";
import { methodsApi as api, forgetSchool, schoolCallback } from "@core/auth/methods-api";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

function browser() {
  const credentials = { create: vi.fn(), get: vi.fn() };
  vi.stubGlobal("navigator", { credentials });
  vi.stubGlobal(
    "PublicKeyCredential",
    Object.assign(vi.fn(), {
      isConditionalMediationAvailable: async () => true,
    }),
  );
  return credentials;
}

function credential(id: string) {
  const bytes = new Uint8Array([1]).buffer;
  return {
    id,
    rawId: bytes,
    type: "public-key",
    getClientExtensionResults: () => ({}),
    response: {
      clientDataJSON: bytes,
      attestationObject: bytes,
      signature: bytes,
      authenticatorData: bytes,
    },
  };
}

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  forgetSchool();
  vi.unstubAllGlobals();
  document.querySelector("input[autocomplete=webauthn]")?.remove();
  apiClient.setConfig({ baseUrl });
});

const proof = { password: "example", otp: "123456" };
const challenge = { ticket: "one", options: JSON.stringify({ challenge: "test" }) };

function serve(...replies: unknown[]) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const calls: { path: string; method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname.replace("/api/v1/auth/methods", "");
    calls.push({ path, method: req.method, body: req.body ? await req.json() : null });
    const data = replies.shift();
    return data instanceof Response ? data : Response.json(data ?? {});
  });
  return calls;
}

it("drops a late autofill credential after the user switches login methods", async () => {
  const calls = serve(challenge);
  const controller = new AbortController();
  const input = document.createElement("input");
  input.setAttribute("autocomplete", "webauthn");
  document.body.append(input);
  const credentials = browser();
  credentials.get.mockImplementationOnce(async () => {
    controller.abort();
    return credential("late");
  });
  await expect(api.passkey(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(credentials.get).toHaveBeenCalledWith(
    expect.objectContaining({ mediation: "conditional" }),
  );
  expect(calls.map((c) => c.path)).toEqual(["/passkeys/challenge"]);
});

it("binds browser credentials to their own setup and login tickets", async () => {
  const setup = {
    ...challenge,
    options: JSON.stringify({ challenge: "test", user: { id: "AQ" } }),
  };
  const calls = serve(setup, { id: "key" }, { ...challenge, ticket: "two" }, { ticket: "done" });
  const credentials = browser();
  credentials.create.mockResolvedValueOnce(credential("setup"));
  credentials.get.mockResolvedValueOnce(credential("login"));
  expect(await api.addKey("Notebook", proof)).toEqual({ id: "key" });
  expect(await api.passkey()).toEqual({ ticket: "done" });
  expect(calls[0]?.body).toEqual({ name: "Notebook", ...proof });
  expect(calls[1]?.body).toMatchObject({
    ticket: "one",
    credential: expect.stringContaining('"id":"setup"'),
  });
  expect(calls[3]?.body).toMatchObject({
    ticket: "two",
    credential: expect.stringContaining('"id":"login"'),
  });
});

it.each([
  ["", {}],
  ["123456", { otp: "123456" }],
  ["example-code", { recovery_code: "example-code" }],
] as const)("sends only the selected second factor (%s)", async (factor, expected) => {
  const calls = serve();
  await api.finish("pending", factor);
  expect(calls[0]?.body).toEqual({ ticket: "pending", ...expected });
});

it("keeps the device approval code separate from the polling ticket", async () => {
  const calls = serve({ ticket: "poll" }, {}, { approved: true }, { ticket: "login" });
  const { ticket } = await api.device("student");
  await api.approve("code", proof);
  await api.deviceApproved(ticket, new AbortController().signal);
  await api.verifyDevice(ticket);
  expect(calls.map((c) => [c.path, c.body])).toEqual([
    ["/device/request", { username: "student" }],
    ["/device/approve", { code: "code", ...proof }],
    ["/device/status", { ticket: "poll" }],
    ["/device/verify", { ticket: "poll" }],
  ]);
});

it("uses the tab's school ticket and discards it after the callback", async () => {
  const assign = vi.fn();
  vi.stubGlobal("location", { assign });
  const calls = serve({ ticket: "local", url: "https://school.example/login" });
  await api.startSchool();
  expect(assign).toHaveBeenCalledWith("https://school.example/login");
  expect(schoolCallback("?code=missing-state")).toBeNull();
  const search = "?code=a%2Bb&state=state&ticket=ignored";
  const callback = schoolCallback(search);
  expect(callback).toEqual({ ticket: "local", code: "a+b", state: "state" });
  await api.verifySchool(mustExist(callback));
  expect(calls[1]?.body).toEqual(callback);
  forgetSchool();
  expect(schoolCallback(search)).toBeNull();
});

it("preserves the role and revision on a rejected policy change", async () => {
  const policy = {
    device: true,
    passkey: true,
    email: false,
    school: true,
    passkey_alone: false,
    revision: "old",
  };
  const calls = serve(policy, Response.json({}, { status: 409 }));
  const current = await api.policy("teacher");
  await expect(api.savePolicy("teacher", { policy: current, ...proof })).rejects.toMatchObject({
    status: 409,
  });
  expect(calls[1]).toEqual({ path: "/policy/teacher", method: "PUT", body: { policy, ...proof } });
});
