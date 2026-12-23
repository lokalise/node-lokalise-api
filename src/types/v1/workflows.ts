import type { CursorPaginationParams } from "../vantage/cursor_pagination_params.js";

export type WorkflowStatus = "draft" | "live" | "paused" | "canceled";

export type WorkflowTriggerType = "manual" | "scheduled" | "automated";

export type WorkflowParams = CursorPaginationParams & {
	project_id: string;
	team_id: number | string;
	"filter-statuses"?: WorkflowStatus[];
	"filter-trigger-types"?: WorkflowTriggerType[];
};
