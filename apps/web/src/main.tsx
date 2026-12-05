import { AppProviders, BrowserRouter, Toaster } from "@bod/core";
import "@bod/core/styles.css";
import { createRoot } from "react-dom/client";

import { Application } from "./application/Application";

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
