import { useExtension } from "../modules/extensions";

const labels: Record<string, string> = {
  admin: "Administrátor",
};
export function roleLabel(role?: string | null) {
  return role ? (labels[role] ?? role) : "Bez aktivní role";
}

export function useRoleLabel() {
  const names = useExtension<Record<string, string>>("access.role-labels") ?? {};
  return (role?: string | null) => (role ? (names[role] ?? roleLabel(role)) : roleLabel(role));
}
