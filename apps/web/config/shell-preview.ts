import {
  appearanceRules,
  applyAppearance,
  EntryPreview,
  parseAppearance,
  ShellPlaceholder,
} from "@bod/core/bootstrap";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { prepareAppearance } from "../src/bootstrap";

export const markup =
  renderToStaticMarkup(createElement(EntryPreview)) +
  renderToStaticMarkup(createElement(ShellPlaceholder));
export const appearanceScript = `(${prepareAppearance.toString()})(${applyAppearance.toString()},${parseAppearance.toString()},${JSON.stringify(appearanceRules)})`;
