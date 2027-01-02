import { lazy } from "react";

export const AccessView = lazy(() => import("../access/views/AccessView"));
export const AppearanceView = lazy(() => import("./views/AppearanceView"));
export const ProfileView = lazy(() => import("./views/ProfileView"));
export const SecurityView = lazy(() => import("./views/SecurityView"));
export const SystemView = lazy(() => import("../system/views/SystemView"));
