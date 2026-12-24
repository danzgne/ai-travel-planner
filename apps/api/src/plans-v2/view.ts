import type { Spending, Violation } from "../shared/types.ts";
import type { StoredPlan } from "../store/types.ts";

/** The Plan of `README.md` section 3, plus `spending`. Used by confirmation 1 and by plan reads. */
export function planView(plan: StoredPlan, violations: Violation[], spending: Spending) {
  return {
    id: plan.id,
    tripId: plan.tripId,
    authorId: plan.authorId,
    revision: plan.revision,
    status: plan.savedRevision === plan.revision ? "saved" : "draft",
    savedRevision: plan.savedRevision,
    savedAt: plan.savedAt,
    stops: plan.stops,
    violations,
    warning: plan.warning,
    runId: plan.runId,
    spending,
    ...(plan.coEditing && { coEditing: true, editedBy: plan.editedBy }),
  };
}
