import type { Dataset, Place, Setting } from "../data/dataset.ts";
import type { Weekday } from "../data/time.ts";

export type StopItem = { item: string; qty: number; for: string[] };
export type Stop = {
  date: string;
  place: string;
  start: string;
  end: string;
  items: StopItem[];
};

export type TripRequest = {
  id: string;
  asOf: string;
  dates: string[];
  hours: { from: string; to: string };
  startingPoint: string;
  members: { id: string; capVnd: number | null }[];
  budget: { kind: "individual"; amountVnd: number } | { kind: "group"; totalVnd: number };
  interests: Readonly<Record<string, readonly string[]>>;
  /** Places each member has checked in to; absent when nobody has. */
  visited?: Readonly<Record<string, readonly string[]>>;
};

export type ViolationCode =
  | "bad-times"
  | "outside-request"
  | "unknown-place"
  | "not-candidate"
  | "closed"
  | "travel-time"
  | "rain"
  | "unknown-item"
  | "unknown-member"
  | "no-item"
  | "empty-day"
  | "over-member-limit"
  | "over-group-total";
export type Violation = { code: ViolationCode; pointer: string; detail: string };

export type Spending = {
  budgetVnd: number;
  totalVnd: number;
  members: { userId: string; spentVnd: number; limitVnd: number | null }[];
};

export type ValidatePlan = (
  stops: readonly Stop[],
  trip: TripRequest,
  data: Dataset,
) => Violation[];
export type PriceStops = (stops: readonly Stop[], trip: TripRequest, data: Dataset) => Spending;

export type PlaceQuery = {
  type?: string;
  district?: string;
  setting?: Setting;
  openAt?: { day: Weekday; minute: number };
  priceLevel?: number;
};
export type SearchPlaces = (data: Dataset, query: PlaceQuery) => Place[];

export type ToolName =
  | "get_profile"
  | "search_places"
  | "get_menu"
  | "get_travel_time"
  | "get_weather"
  | "compute_cost"
  | "validate_plan";
export type ToolCall = { seq: number; tool: ToolName; args: unknown };

export type AgentWarning = {
  code: "tool-limit" | "repair-limit" | "time-limit";
  detail: string;
};
export type RunLog = {
  toolCalls: ToolCall[];
  repairRounds: number;
  seconds: number;
  rounds: { violations: Violation[] }[];
  prompts: string[];
  usage: { inputTokens: number; outputTokens: number };
};

export type Slot = "morning" | "midday" | "afternoon" | "evening";
export type ProposedPlace = { place: string; score: number; reason: string; slot: Slot };
export type Proposal = { places: ProposedPlace[]; warning: AgentWarning | null; run: RunLog };
export type Choice = { pinned: string[]; removed: string[] };
export type Draft = {
  stops: Stop[];
  violations: Violation[];
  warning: AgentWarning | null;
  run: RunLog;
};
export type ScheduleResult =
  { ok: true; draft: Draft } | { ok: false; unschedulablePins: string[] };

/** Told of every step of a run as it happens. `data` holds codes and numbers, never a prompt. */
export type RunObserver = (
  event: "tool.call" | "model.call" | "repair.round" | "plan.checked",
  data: Record<string, unknown>,
) => void;

export type Agent = {
  propose(trip: TripRequest, observe?: RunObserver): Promise<Proposal>;
  schedule(
    trip: TripRequest,
    proposal: Proposal,
    choice: Choice,
    observe?: RunObserver,
  ): Promise<ScheduleResult>;
};
