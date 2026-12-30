import type { User } from "./api";

import { create } from "zustand";

interface AuthState {
  user: User | null;
  sessionVersion: number;
  setUser: (user: User | null) => void;
  setSessionUser: (user: User | null) => void;
}

type Account = Pick<User, "id" | "person_id">;

// skolni vazby pouzivaji osobu, prihlaseni a autorstvi pouzivaji ucet
export function personIdFor(account: Account): string;
export function personIdFor(account: Account | null | undefined): string | undefined;
export function personIdFor(account: Account | null | undefined) {
  return account?.person_id ?? account?.id;
}

export function hasSameAuthContext(previous: User | null, next: User | null): boolean {
  const previousPermissions = previous?.permissions ?? [];
  const nextPermissions = next?.permissions ?? [];
  return (
    previous?.id === next?.id &&
    personIdFor(previous) === personIdFor(next) &&
    previous?.active_role === next?.active_role &&
    previous?.active_context === next?.active_context &&
    Boolean(previous?.must_change_password) === Boolean(next?.must_change_password) &&
    previousPermissions.length === nextPermissions.length &&
    previousPermissions.every((permission) => nextPermissions.includes(permission))
  );
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  sessionVersion: 0,
  setUser: (user) =>
    set((state) => ({
      user,
      sessionVersion: state.sessionVersion + Number(!hasSameAuthContext(state.user, user)),
    })),
  // A new login is a new session even when it belongs to the same account and role.
  setSessionUser: (user) => set((state) => ({ user, sessionVersion: state.sessionVersion + 1 })),
}));

export const useAuthUser = () => useAuthStore((state) => state.user);

export function accountDisplayName(user: User | null) {
  return (
    user?.display_name ||
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.username
  );
}
