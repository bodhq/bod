import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";

// pro uzivatelskou volbu motivu, nevytvarej prepinace pro jednotlive agendy.
export function ThemeChoice({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const options = [
    { value: "light", label: t("appearance.light"), icon: <Sun size={18} aria-hidden="true" /> },
    { value: "dark", label: t("appearance.dark"), icon: <Moon size={18} aria-hidden="true" /> },
    {
      value: "system",
      label: t("appearance.system"),
      icon: <Monitor size={18} aria-hidden="true" />,
    },
  ];
  const selected = mounted ? (theme ?? "system") : "system";
  return (
    <ChoiceGroup
      variant={compact ? "filter" : "default"}
      layout={compact ? "icons" : "wrap"}
      stretch
      label={t("appearance.theme")}
      value={selected}
      onChange={setTheme}
      disabled={!mounted}
      options={
        compact ? options.map(({ icon, ...option }) => ({ ...option, content: icon })) : options
      }
    />
  );
}
