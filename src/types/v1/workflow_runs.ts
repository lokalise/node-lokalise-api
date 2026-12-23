import type { CursorPaginationParams } from "../vantage/cursor_pagination_params.js";

export type WorkflowRunStatus = "in_progress" | "completed" | "failed" | "skipped";

export type WorkflowRunSource = "ui" | "api" | "schedule" | "import" | (string & {});

export type WorkflowRunStepType =
	| "trigger_step"
	| "clear_translations_step"
	| "apply_tm_step"
	| "translate_task_step"
	| "ai_mt_translation_step"
	| "ai_mt_translation_ai_scoring_step"
	| "review_task_step"
	| "review_task_ai_scoring_step"
	| "end_step";

export type WorkflowRunStepStatus = "in_progress" | "completed" | "failed";

export type WorkflowRunErrorType = "configuration" | "entitlement" | "rate_limit" | "system";

export type WorkflowRunOrigin = {
	readonly type: "file_upload";
	readonly source: "ui" | "api";
	readonly fileNames: string[];
};

export type WorkflowRunCurrentStep = {
	readonly id: string;
	readonly type: WorkflowRunStepType;
	readonly title: string;
};

export type WorkflowRunTask = {
	readonly id: string;
};

export type WorkflowRunStep = WorkflowRunCurrentStep & {
	readonly status: WorkflowRunStepStatus;
	readonly tasks: WorkflowRunTask[];
};

export type WorkflowRunError = {
	readonly type: WorkflowRunErrorType;
	readonly message: string;
};

export type WorkflowRunMeta = {
	readonly links: {
		readonly tasks: string;
	};
};

export type WorkflowRunParams = CursorPaginationParams & {
	project_id: string;
	team_id: number | string;
	"filter-workflow-ids"?: string[];
	"filter-statuses"?: WorkflowRunStatus[];
	"filter-target-language-ids"?: string[];
	"filter-created-after"?: string;
	"filter-created-before"?: string;
};

export type WorkflowRunStartParams = {
	keyIds?: number[];
};

export type WorkflowRunStartMeta = {
	readonly statusUrl: string;
};
