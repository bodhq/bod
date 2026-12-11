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
export function useExtension<T>(name: string): T | undefined {
  return useContext(Extensions)[name] as T | undefined;
}
