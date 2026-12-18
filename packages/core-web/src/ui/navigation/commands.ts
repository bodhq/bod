import type { LucideIcon } from "lucide-react";

import { createContext, useContext, useId, useLayoutEffect } from "react";

export type PageCommand = {
  id: string;
  title: string;
  icon?: LucideIcon;
} & ({ href: string; run?: never } | { run: () => void; href?: never });

type Register = (id: string, commands: readonly PageCommand[]) => () => void;

export const CommandRegistration = createContext<Register | null>(null);
export const CommandNavigation = createContext(false);
export const OpenCommands = createContext<(() => void) | null>(null);

export function usePageCommands(commands: readonly PageCommand[] | undefined) {
  const register = useContext(CommandRegistration);
  const id = useId();
  useLayoutEffect(() => {
    if (register && commands?.length) return register(id, commands);
  }, [register, id, commands]);
}
