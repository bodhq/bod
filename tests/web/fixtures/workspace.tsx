import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { render } from "../render";
import { resources, workflows } from "./catalog";

export function mountWorkspace(content: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  return render(content, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>
          <ConfirmProvider>{children}</ConfirmProvider>
        </RecordCatalogProvider>
      </QueryClientProvider>
    ),
  });
}
