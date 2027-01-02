import type { ReactNode } from "react";

import { ThemeProvider } from "next-themes";

import { QueryProvider } from "./api/QueryProvider";
import { AppearanceProvider } from "./appearance/components/AppearanceProvider";
import { SessionFeedback } from "./auth/SessionFeedback";
import { LanguageProvider } from "./i18n/components/LanguageProvider";
import { usePointerFocus } from "./ui/hooks/usePointerFocus";
import { ConfirmProvider } from "./ui/overlays/ConfirmProvider";
import { TooltipProvider } from "./ui/overlays/Tooltip";

export function AppProviders({ children }: { children: ReactNode }) {
  usePointerFocus();
  return (
    <LanguageProvider>
      <QueryProvider>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <AppearanceProvider>
            <TooltipProvider>
              <SessionFeedback>
                <ConfirmProvider>{children}</ConfirmProvider>
              </SessionFeedback>
            </TooltipProvider>
          </AppearanceProvider>
        </ThemeProvider>
      </QueryProvider>
    </LanguageProvider>
  );
}
