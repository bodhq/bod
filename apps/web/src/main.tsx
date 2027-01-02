import { AppProviders, bindButtonInteractions, HistoryGuard, Toaster } from "@bod/core";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { Application } from "./application/Application";
import "./random-uuid";

const unbindButtonInteractions = bindButtonInteractions();
import.meta.hot?.dispose(unbindButtonInteractions);

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <AppProviders>
        <HistoryGuard>
          <Application />
        </HistoryGuard>
        <Toaster />
      </AppProviders>
    ),
  },
]);
import.meta.hot?.dispose(() => router.dispose());
createRoot(root).render(<RouterProvider router={router} />);
