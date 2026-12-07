import * as React from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button, type ButtonProps } from "../../ui/actions/Button";
import { useAuth } from "../hooks/useAuth";

export const LogoutButton = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, onClick, ...props }, ref) => {
    const { logoutAsync, isPending } = useAuth();
    const { t } = useTranslation();

    const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        await logoutAsync();
      } catch (_err) {
        // chybu zpracuje useAuth
      }
      if (onClick) {
        onClick(e);
      }
    };

    return (
      <Button ref={ref} tone="danger" onClick={handleClick} isLoading={isPending} {...props}>
        {children || t("auth.signOut")}
      </Button>
    );
  },
);

LogoutButton.displayName = "LogoutButton";
