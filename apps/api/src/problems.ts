import type { Response } from "express";

const problems = {
  "invalid-json": [400, "Malformed JSON"],
  validation: [400, "Invalid request"],
  unauthenticated: [401, "Authentication required"],
  "bad-credentials": [401, "Wrong email or password"],
  "not-plan-author": [403, "Not the plan's author"],
  "not-own-cap": [403, "Not your spending cap"],
  "not-group-owner": [403, "Not the group's owner"],
  "not-allowed": [403, "Not allowed for this role"],
  "check-in-required": [403, "Check in first"],
  "not-opted-in": [403, "Not opted in"],
  "not-found": [404, "Not found"],
  "email-taken": [409, "Email already registered"],
  "already-confirmed": [409, "Proposal already confirmed"],
  "save-in-progress": [409, "Save in progress"],
  "revision-conflict": [409, "Plan has changed"],
  "not-shared": [409, "Plan not shared yet"],
  "plan-invalid": [422, "Plan breaks the rules"],
  "pin-unschedulable": [422, "Pinned place cannot fit"],
  "rate-limited": [429, "Too many agent runs"],
  internal: [500, "Internal error"],
  "validator-unavailable": [503, "Cannot validate now"],
  "agent-unavailable": [503, "Planner unavailable"],
} as const;

type PointerDetail = { pointer: string; detail: string };
type Extensions = {
  validation: { errors: PointerDetail[] };
  "plan-invalid": { violations: (PointerDetail & { code: string })[] };
  "revision-conflict": { currentRevision: number };
  "pin-unschedulable": { places: string[] };
};

export function sendProblem<Slug extends keyof typeof problems>(
  res: Response,
  slug: Slug,
  detail: string,
  ...fields: Slug extends keyof Extensions ? [Extensions[Slug]] : []
) {
  const [status, title] = problems[slug];
  res
    .status(status)
    .type("application/problem+json")
    .json({
      type: `https://ai-travel-planner.example/problems/${slug}`,
      title,
      status,
      detail,
      ...fields[0],
    });
}

export function sendNotFound(res: Response) {
  sendProblem(res, "not-found", "The requested resource was not found.");
}
