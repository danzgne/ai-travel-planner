import type { CSSProperties } from "react";
import { ReportStop } from "../components/ReportStop.tsx";
import { SpendingPanel } from "../components/SpendingPanel.tsx";
import { RouteMap } from "../components/RouteMap.tsx";
import { DayHead, StopCard } from "../components/StopCard.tsx";
import { formatDateTime } from "../labels.ts";
import { dayColor, groupByDay } from "../planUtil.ts";
import { placeName, type PlaceSummary } from "../places.ts";
import { useMenus } from "../usePlan.ts";
import type { Plan } from "../types.ts";

interface Props {
  plan: Plan;
  members: { id: string; name: string }[];
  byId: Map<string, PlaceSummary>;
  grouped: boolean;
  startingPoint: string;
}

// What a group member sees: the last saved version, read-only.
export function SavedPlan({ plan, members, byId, grouped, startingPoint }: Props) {
  const { menus } = useMenus(plan.stops.map((s) => s.place));
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Thành viên";
  const days = groupByDay(plan.stops);
  return (
    <>
      <title>Lịch trình đã lưu · AI Travel Planner</title>
      <p className="panel saved-note">
        Lịch trình do <strong>{nameOf(plan.authorId)}</strong> chia sẻ
        {plan.savedAt && ` lúc ${formatDateTime(plan.savedAt)}`}. Bạn chỉ xem được; muốn thay đổi,
        hãy nhờ người lập lịch.
      </p>
      <RouteMap days={days} byId={byId} start={byId.get(startingPoint)} />
      {days.map((d, n) => (
        <div key={d.date} className="day" style={{ "--day": dayColor(n) } as CSSProperties}>
          <DayHead date={d.date} />
          <ol className="stops">
            {d.stops.map(({ stop, index }) => (
              <StopCard
                key={index}
                id={`stop-${index}`}
                readOnly
                stop={stop}
                number={index + 1}
                name={placeName(byId, stop.place)}
                place={byId.get(stop.place)}
                menu={menus.get(stop.place)}
                members={members}
                violations={[]}
              >
                <ReportStop planId={plan.id} stop={stop} />
              </StopCard>
            ))}
          </ol>
        </div>
      ))}
      <SpendingPanel spending={plan.spending} name={nameOf} grouped={grouped} />
    </>
  );
}
