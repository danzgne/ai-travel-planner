import { useCallback, useEffect, useMemo, useState } from "react";
import { api, messageOf } from "./api.ts";
import type { Group } from "./pages/Groups.tsx";
import type { Menu } from "./planUtil.ts";
import type { Plan, Trip } from "./types.ts";

// The plan, its trip, and the names of the people in it (the group's members, else "Bạn").
export function usePlan(planId: string) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState("");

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
        if (live) setError(messageOf(e));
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

// Menus (names, unit prices) of the places a plan uses, one request per distinct place.
export function useMenus(placeIds: string[]) {
  const [menus, setMenus] = useState<Map<string, Menu[]>>(new Map());
  const need = [...new Set(placeIds)].filter((id) => !menus.has(id)).join(",");
  useEffect(() => {
    for (const id of need ? need.split(",") : []) {
      api<{ menu: Menu[] }>(`/places/${id}`).then(
        (r) => setMenus((m) => new Map(m).set(id, r.menu)),
        () => setMenus((m) => new Map(m).set(id, [])),
      );
    }
  }, [need]);
  const ensure = useCallback(async (id: string) => {
    const r = await api<{ menu: Menu[] }>(`/places/${id}`);
    setMenus((m) => new Map(m).set(id, r.menu));
    return r.menu;
  }, []);
  return { menus, ensure };
}
