import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useUser } from "../auth.ts";

export function RequireUser({ children }: { children: ReactNode }) {
  const user = useUser();
  const { pathname, search } = useLocation();
  if (!user)
    return <Navigate to={`/sign-in?next=${encodeURIComponent(pathname + search)}`} replace />;
  return children;
}
