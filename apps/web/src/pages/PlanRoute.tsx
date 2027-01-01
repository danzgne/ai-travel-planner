import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { messageOf, problemSlug } from "../api.ts";
import { useUser } from "../auth.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { recordRecent, tripLabel } from "../recent.ts";
import { placeName, usePlaces } from "../places.ts";
import { usePlan } from "../usePlan.ts";
import { PlanEditor } from "./PlanEditor.tsx";
import { SavedPlan } from "./SavedPlan.tsx";
import { NotFound } from "./NotFound.tsx";

// /plans/:id: the author edits, and so does the group once the author lets it; anyone else reads the
// saved version.
export function PlanRoute() {
  const { planId = "" } = useParams();
  const user = useUser();
  const { plan, setPlan, trip, members, error } = usePlan(planId);
  const { places, byId } = usePlaces();

  // Remember the page for "Gần đây" on /trips/new, once the plan and trip have loaded.
  const authorId = plan && user?.id === plan.authorId ? plan.authorId : null;
  const dates = trip?.dates;
  useEffect(() => {
    if (authorId && dates)
      recordRecent(authorId, { kind: "plan", id: planId, label: tripLabel("Lịch trình", dates) });
  }, [authorId, dates, planId]);

  if (error) {
    if (problemSlug(error) === "not-found")
      return (
        <NotFound
          title="Không tìm thấy lịch trình"
          message="Lịch trình này không tồn tại, hoặc chưa được chia sẻ cho bạn."
          backTo="/groups"
          backLabel="← Các nhóm"
        />
      );
    return (
      <section>
        <ErrorState message={messageOf(error)} backTo="/groups" backLabel="← Các nhóm" />
      </section>
    );
  }
  if (!plan || !trip) return <Loading label="Đang tải lịch trình…" />;

  const isAuthor = user?.id === plan.authorId;
  const canEdit = isAuthor || plan.coEditing === true;
  return (
    <section className="postal-page">
      {canEdit && <title>Chỉnh lịch trình · AI Travel Planner</title>}
      {isAuthor && <Stepper step={3} />}
      {trip.groupId && (
        <Link to={`/groups/${trip.groupId}`} className="back">
          ← Về nhóm
        </Link>
      )}
      <h1>
        {isAuthor ? "Chỉnh lịch trình" : canEdit ? "Cùng sửa lịch trình" : "Lịch trình đã lưu"}
      </h1>
      <p className="muted small">
        {trip.dates.length} ngày · {trip.hours.from}–{trip.hours.to} · Xuất phát từ{" "}
        {placeName(byId, trip.startingPoint)}
        {isAuthor && plan.runId && (
          <>
            {" · "}
            <Link to={`/runs/${plan.runId}`}>Nhật ký chạy của trợ lý</Link>
          </>
        )}
      </p>
      {canEdit ? (
        // key: another plan never inherits this one's unsaved stops
        <PlanEditor
          key={plan.id}
          plan={plan}
          trip={trip}
          members={members}
          places={places}
          byId={byId}
          onPlan={setPlan}
          isAuthor={isAuthor}
          userId={user?.id}
        />
      ) : (
        <SavedPlan
          plan={plan}
          members={members}
          byId={byId}
          grouped={trip.groupId !== null}
          startingPoint={trip.startingPoint}
        />
      )}
    </section>
  );
}
