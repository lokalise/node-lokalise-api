import type { WorkflowRun as WorkflowRunInterface } from "../../interfaces/v1/workflow_run.js";
import type {
	WorkflowRunCurrentStep,
	WorkflowRunError,
	WorkflowRunOrigin,
	WorkflowRunSource,
	WorkflowRunStatus,
} from "../../types/v1/workflow_runs.js";
import type { WorkflowTriggerType } from "../../types/v1/workflows.js";
import { BaseModel } from "../base_model.js";

export class WorkflowRun extends BaseModel implements WorkflowRunInterface {
	declare id: string;
	declare workflowId: string;
	declare status: WorkflowRunStatus;
	declare type: WorkflowTriggerType;
	declare source: WorkflowRunSource;
	declare createdAt: string;
	declare origin?: WorkflowRunOrigin;
	declare workflowName: string;
	declare targetLanguageIds: string[];
	declare completedAt: string | null;
	declare keysAffectedCount: number | null;
	declare currentStep: WorkflowRunCurrentStep | null;
	declare error: WorkflowRunError | null;
}
