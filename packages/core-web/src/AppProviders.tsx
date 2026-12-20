import type { ReactNode } from "react";

import { ThemeProvider } from "next-themes";

import { QueryProvider } from "./api/QueryProvider";
import { AppearanceProvider } from "./appearance/components/AppearanceProvider";
import { LanguageProvider } from "./i18n/components/LanguageProvider";
import { useTouchFocus } from "./ui/hooks/useTouchFocus";
import { ConfirmProvider } from "./ui/overlays/ConfirmProvider";

export function AppProviders({ children }: { children: ReactNode }) {
  useTouchFocus();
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
