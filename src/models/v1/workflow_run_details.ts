import type { WorkflowRunDetails as WorkflowRunDetailsInterface } from "../../interfaces/v1/workflow_run_details.js";
import type { WorkflowRunMeta, WorkflowRunStep } from "../../types/v1/workflow_runs.js";
import { WorkflowRun } from "./workflow_run.js";

export class WorkflowRunDetails extends WorkflowRun implements WorkflowRunDetailsInterface {
	declare steps: WorkflowRunStep[];
	declare meta: WorkflowRunMeta;
}
