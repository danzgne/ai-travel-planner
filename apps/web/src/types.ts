// Shapes of docs/contract/README.md section 3 as the wizard reads them.
export interface AgentWarning {
  code: "tool-limit" | "repair-limit" | "time-limit";
  detail: string;
}
export interface Item {
  item: string;
  qty: number;
  for: string[];
  unitPriceVnd?: number;
}
export interface Stop {
  date: string;
  place: string;
  start: string;
  end: string;
  items: Item[];
}
export interface Violation {
  code: string;
  pointer: string;
  detail: string;
}
export interface Spending {
  budgetVnd: number;
  totalVnd: number;
  members: { userId: string; spentVnd: number; limitVnd: number | null }[];
}
export interface Plan {
  id: string;
  tripId: string;
  authorId: string;
  revision: number;
  status: "draft" | "saved";
  savedRevision: number | null;
  savedAt: string | null;
  stops: Stop[];
  violations: Violation[];
  warning: AgentWarning | null;
  runId: string | null;
  spending: Spending;
  coEditing?: true;
  editedBy?: string | null;
}
export interface Trip {
  id: string;
  authorId: string;
  groupId: string | null;
  asOf: string;
  dates: string[];
  hours: { from: string; to: string };
  startingPoint: string;
  amountVnd: number | null;
}
export interface ProposalPlace {
  place: string;
  score: number;
  reason: string;
  slot: string;
}
export interface Proposal {
  id: string;
  tripId: string;
  status: "open" | "confirming" | "confirmed";
  places: ProposalPlace[];
  warning: AgentWarning | null;
  runId: string;
  planId: string | null;
}
// GET /v2/runs/{runId}: the log of the agent run behind a proposal (trips contract section 6).
export interface ToolCall {
  seq: number;
  tool: string;
  args: unknown;
}
export interface RunLog {
  id: string;
  tripId: string;
  toolCalls: ToolCall[];
  repairRounds: number;
  seconds: number;
  rounds: { violations: Violation[] }[];
  prompts: string[];
  usage: { inputTokens: number; outputTokens: number };
  reports: StopReport[];
}
export interface StopReport {
  id: string;
  planId: string;
  runId: string | null;
  placeId: string;
  date: string;
  kind: string;
  note: string;
  createdAt: string;
  mine: boolean;
}
export interface MyPlaces {
  wantToGo: string[];
  visits: { placeId: string; count: number; lastAt: string }[];
}
export interface Reviews {
  count: number;
  average: number | null;
  reviews: {
    userId: string;
    displayName: string;
    stars: number;
    text: string;
    createdAt: string;
  }[];
}
export interface Post {
  id: string;
  authorName: string;
  kind: "moment" | "promotional";
  text: string;
  placeId: string | null;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  likes: number;
  liked: boolean;
  comments: number;
  mine: boolean;
}
export interface PostComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}
export interface OwnCompanion {
  optedIn: boolean;
  about: string;
  blocked: { userId: string; displayName: string }[];
}
export interface Companion {
  userId: string;
  displayName: string;
  about: string;
  interests: string[];
  score: number;
  reason: string;
  source: "ai" | "overlap";
}
