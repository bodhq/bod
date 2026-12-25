import type { ReactNode } from "react";

import { ThemeProvider } from "next-themes";

import { QueryProvider } from "./api/QueryProvider";
import { AppearanceProvider } from "./appearance/components/AppearanceProvider";
import { LanguageProvider } from "./i18n/components/LanguageProvider";
import { useTouchFocus } from "./ui/hooks/useTouchFocus";
import { ConfirmProvider } from "./ui/overlays/ConfirmProvider";
import { TooltipProvider } from "./ui/overlays/Tooltip";

export function AppProviders({ children }: { children: ReactNode }) {
  useTouchFocus();
  return (
    <LanguageProvider>
      <QueryProvider>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <AppearanceProvider>
            <TooltipProvider>
              <ConfirmProvider>{children}</ConfirmProvider>
            </TooltipProvider>
          </AppearanceProvider>
        </ThemeProvider>
      </QueryProvider>
    </LanguageProvider>
  );
}
