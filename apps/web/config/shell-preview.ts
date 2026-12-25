import { applyAppearance, ShellPlaceholder } from "@bod/core/bootstrap";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { prepareAppearance } from "../src/bootstrap";

export const markup = renderToStaticMarkup(createElement(ShellPlaceholder));
export const appearanceScript = `(${prepareAppearance.toString()})(${applyAppearance.toString()})`;
