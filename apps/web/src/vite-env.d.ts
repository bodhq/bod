/// <reference types="vite/client" />

declare module "virtual:bod-extension-owners" {
  const owners: Readonly<Partial<Record<keyof import("@bod/core").ModuleExtensions, string>>>;
  export default owners;
}
