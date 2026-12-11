import { CommandForm } from "../forms/CommandForm";

export function CommandDialog(props: Omit<Parameters<typeof CommandForm>[0], "presentation">) {
  return <CommandForm {...props} presentation="dialog" />;
}
