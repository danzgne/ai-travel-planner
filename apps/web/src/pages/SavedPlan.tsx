import { ReportStop } from "../components/ReportStop.tsx";
import { SpendingPanel } from "../components/SpendingPanel.tsx";
import { StopCard } from "../components/StopCard.tsx";
import { formatDateTime } from "../labels.ts";
import { dateLabel, groupByDay } from "../planUtil.ts";
import { placeName, type PlaceSummary } from "../places.ts";
import { useMenus } from "../usePlan.ts";
import type { Plan } from "../types.ts";

interface Props {
  plan: Plan;
  members: { id: string; name: string }[];
  byId: Map<string, PlaceSummary>;
  grouped: boolean;
}

// What a group member sees: the last saved version, read-only.
export function SavedPlan({ plan, members, byId, grouped }: Props) {
  const { menus } = useMenus(plan.stops.map((s) => s.place));
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Thành viên";
  return (
    <>
      <title>Lịch trình đã lưu · AI Travel Planner</title>
      <p className="panel saved-note">
        Lịch trình do <strong>{nameOf(plan.authorId)}</strong> chia sẻ
        {plan.savedAt && ` lúc ${formatDateTime(plan.savedAt)}`}. Bạn chỉ xem được; muốn thay đổi,
        hãy nhờ người lập lịch.
      </p>
      {groupByDay(plan.stops).map((d) => (
        <div key={d.date} className="day">
          <h2>{dateLabel(d.date)}</h2>
          <ol className="stops">
            {d.stops.map(({ stop, index }) => (
              <StopCard
                key={index}
                readOnly
                stop={stop}
                number={index + 1}
                name={placeName(byId, stop.place)}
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
