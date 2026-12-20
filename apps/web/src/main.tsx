import { AppProviders, BrowserRouter, bindButtonInteractions, Toaster } from "@bod/core";
import { createRoot } from "react-dom/client";

import { Application } from "./application/Application";
import "./random-uuid";

const unbindButtonInteractions = bindButtonInteractions();
import.meta.hot?.dispose(unbindButtonInteractions);

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(
  <BrowserRouter>
    <AppProviders>
      <Application />
      <Toaster />
    </AppProviders>
  </BrowserRouter>,
);
