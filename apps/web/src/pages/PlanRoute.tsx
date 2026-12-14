import { Link, useParams } from "react-router";
import { useUser } from "../auth.ts";
import { Stepper } from "../components/Stepper.tsx";
import { usePlaces } from "../places.ts";
import { usePlan } from "../usePlan.ts";
import { PlanEditor } from "./PlanEditor.tsx";
import { SavedPlan } from "./SavedPlan.tsx";

// /plans/:id: the author edits, any other member reads the saved version.
export function PlanRoute() {
  const { planId = "" } = useParams();
  const user = useUser();
  const { plan, setPlan, trip, members, error, reload } = usePlan(planId);
  const { places, byId } = usePlaces();

  if (error)
    return (
      <div className="status">
        <p role="alert" className="status-error">
          {error}
        </p>
        <Link to="/groups">← Quay lại</Link>
      </div>
    );
  if (!plan || !trip) return <p className="status">Đang tải lịch trình…</p>;

  const isAuthor = user?.id === plan.authorId;
  return (
    <section>
      {isAuthor && <Stepper step={3} />}
      {trip.groupId && (
        <Link to={`/groups/${trip.groupId}`} className="back">
          ← Về nhóm
        </Link>
      )}
      <h1>{isAuthor ? "Chỉnh lịch trình" : "Lịch trình đã lưu"}</h1>
      {isAuthor ? (
        <PlanEditor
          plan={plan}
          trip={trip}
          members={members}
          places={places}
          byId={byId}
          onPlan={setPlan}
          reload={reload}
        />
      ) : (
        <SavedPlan plan={plan} members={members} byId={byId} />
      )}
    </section>
  );
}
