import type { ReactNode } from "react";

import { ThemeProvider } from "next-themes";

import { AppearanceProvider } from "./appearance/AppearanceProvider";
import { LanguageProvider } from "./i18n/LanguageProvider";
import { QueryProvider } from "./query";
import { ConfirmProvider } from "./ui/overlays/ConfirmProvider";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <LanguageProvider>
      <QueryProvider>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <AppearanceProvider>
            <ConfirmProvider>{children}</ConfirmProvider>
          </AppearanceProvider>
        </ThemeProvider>
      </QueryProvider>
    </LanguageProvider>
  );
}
