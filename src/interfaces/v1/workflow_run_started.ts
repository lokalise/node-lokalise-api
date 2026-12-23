import type { WorkflowRunStartMeta } from "../../types/v1/workflow_runs.js";
import type { WorkflowRun } from "./workflow_run.js";

export interface WorkflowRunStarted
	extends Pick<WorkflowRun, "id" | "workflowId" | "status" | "type" | "source" | "createdAt"> {
	readonly meta: WorkflowRunStartMeta;
}
