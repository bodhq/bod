import type { Page } from "@playwright/test";

import { controlsPath } from "../../../apps/web/tests/controls/route";
import { loadExample } from "./visual-example";

export { controlsPath };

// Vite loads the real providers and styles. Only this navigation gets a test entry.
export async function openControls(page: Page, section = "", origin = "") {
  return loadExample(page, origin + controlsPath + section, "/tests/controls/ControlSamples.tsx");
}
