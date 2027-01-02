import "@modules/communication/i18n";
import { CommunicationLayout } from "@modules/communication/workspace/views/CommunicationLoadingView";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { render } from "../../render";

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
});

it("restores the selected chat without reopening a previous search or message panel", () => {
  history.replaceState(
    null,
    "",
    "/app/communication?conversation=hello&panel=files&message=m1&inbox=unread",
  );
  render(<CommunicationLayout>Obsah</CommunicationLayout>);
  const switchTo = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  switchTo("Týmy");
  expect(new URLSearchParams(location.search).has("conversation")).toBe(false);
  switchTo("Uložené");
  switchTo("Chaty");
  expect(Object.fromEntries(new URLSearchParams(location.search))).toEqual({
    pane: "chats",
    conversation: "hello",
    inbox: "unread",
  });
});
