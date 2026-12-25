import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";

// pro uzivatelskou volbu motivu, nevytvarej prepinace pro jednotlive agendy.
export function ThemeChoice() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <ChoiceGroup
      label={t("appearance.theme")}
      value={mounted ? (theme ?? "system") : "system"}
      onChange={setTheme}
      disabled={!mounted}
      options={[
        {
          value: "light",
          label: t("appearance.light"),
          icon: <Sun size={18} aria-hidden="true" />,
        },
        { value: "dark", label: t("appearance.dark"), icon: <Moon size={18} aria-hidden="true" /> },
        {
          value: "system",
          label: t("appearance.system"),
          icon: <Monitor size={18} aria-hidden="true" />,
        },
      ]}
    />
  );
}
