import type { WorkflowRunStarted as WorkflowRunStartedInterface } from "../../interfaces/v1/workflow_run_started.js";
import type {
	WorkflowRunSource,
	WorkflowRunStartMeta,
	WorkflowRunStatus,
} from "../../types/v1/workflow_runs.js";
import type { WorkflowTriggerType } from "../../types/v1/workflows.js";
import { BaseModel } from "../base_model.js";

export class WorkflowRunStarted extends BaseModel implements WorkflowRunStartedInterface {
	declare id: string;
	declare workflowId: string;
	declare status: WorkflowRunStatus;
	declare type: WorkflowTriggerType;
	declare source: WorkflowRunSource;
	declare createdAt: string;
	declare meta: WorkflowRunStartMeta;
}
