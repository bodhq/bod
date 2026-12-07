import type { RenderOptions } from "@testing-library/react";
import type { ReactNode } from "react";

import { BrowserRouter } from "@core/routing";
import { render as renderUI } from "@testing-library/react";
import { Fragment } from "react";

/** Unit screens use the same routing context as the application host. */
export function render(ui: ReactNode, options?: RenderOptions) {
  const Wrapper = options?.wrapper ?? Fragment;
  return renderUI(ui, {
    ...options,
    wrapper: ({ children }) => (
      <BrowserRouter>
        <Wrapper>{children}</Wrapper>
      </BrowserRouter>
    ),
  });
}
