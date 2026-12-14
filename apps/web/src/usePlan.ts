import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.ts";
import type { Group } from "./pages/Groups.tsx";
import type { Menu } from "./planUtil.ts";
import type { Plan, Trip } from "./types.ts";

// The plan, its trip, and the names of the people in it (the group's members, else "Bạn").
// `error` is the raw ApiError, so a page can branch on its problem type.
export function usePlan(planId: string) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(
    () => api<Plan>(`/plans/${planId}`).then((p) => (setPlan(p), p)),
    [planId],
  );

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const p = await reload();
        const t = await api<Trip>(`/trips/${p.tripId}`);
        const g = t.groupId ? await api<Group>(`/groups/${t.groupId}`) : null;
        if (!live) return;
        setTrip(t);
        setGroup(g);
      } catch (e) {
        if (live) setError(e);
      }
    })();
    return () => {
      live = false;
    };
  }, [reload]);

  const members = useMemo(
    () =>
      group
        ? group.members.map((m) => ({ id: m.userId, name: m.displayName }))
        : plan
          ? [{ id: plan.authorId, name: "Bạn" }]
          : [],
    [group, plan],
  );
  return { plan, setPlan, trip, members, error, reload };
}

// Menus (names, unit prices) of the places a plan uses: one request per distinct place, ever.
export function useMenus(placeIds: string[]) {
  const [menus, setMenus] = useState<Map<string, Menu[]>>(new Map());
  const requested = useRef(new Map<string, Promise<Menu[]>>());
  const ensure = useCallback((id: string) => {
    let p = requested.current.get(id);
    if (!p) {
      p = api<{ menu: Menu[] }>(`/places/${id}`).then((r) => r.menu);
      requested.current.set(id, p);
      p.then(
        (menu) => setMenus((m) => new Map(m).set(id, menu)),
        () => requested.current.delete(id), // a failed request may be asked again
      );
    }
    return p;
  }, []);
  const key = [...new Set(placeIds)].join(",");
  useEffect(() => {
    for (const id of key ? key.split(",") : []) ensure(id).catch(() => undefined);
  }, [key, ensure]);
  return { menus, ensure };
}
