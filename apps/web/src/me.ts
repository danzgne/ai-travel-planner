import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { useUser } from "./auth.ts";

export type Role = "member" | "business" | "admin" | "observer";

/** The signed-in account's role, `null` until it is known. Hides links only: the API decides. */
export function useRole(): Role | null {
  const userId = useUser()?.id;
  const [known, setKnown] = useState<{ userId: string; role: Role } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let current = true;
    api<{ role: Role }>("/me").then(
      ({ role }) => {
        if (current) setKnown({ userId, role });
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [userId]);
  return known && known.userId === userId ? known.role : null;
}
