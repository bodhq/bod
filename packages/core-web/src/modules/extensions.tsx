import type { ModuleExtensions } from "../index";
import type { HostExtensions } from "./extension-types";

import { createContext, type ReactNode, useContext } from "react";

const Extensions = createContext<Record<string, unknown>>({});

export function ExtensionProvider({
  value,
  children,
}: {
  value: Record<string, unknown>;
  children: ReactNode;
}) {
  return <Extensions.Provider value={value}>{children}</Extensions.Provider>;
}

type ExtensionsByName = ModuleExtensions & HostExtensions;

export function useExtension<K extends keyof ExtensionsByName>(
  name: K,
): ExtensionsByName[K] | undefined {
  return useContext(Extensions)[name] as ExtensionsByName[K] | undefined;
}
