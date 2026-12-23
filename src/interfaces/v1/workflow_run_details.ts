import type { WorkflowRunMeta, WorkflowRunStep } from "../../types/v1/workflow_runs.js";
import type { WorkflowRun } from "./workflow_run.js";

export interface WorkflowRunDetails extends WorkflowRun {
	readonly steps: WorkflowRunStep[];
	readonly meta: WorkflowRunMeta;
}
