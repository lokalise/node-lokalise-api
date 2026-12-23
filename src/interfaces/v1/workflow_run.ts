import type {
	WorkflowRunCurrentStep,
	WorkflowRunError,
	WorkflowRunOrigin,
	WorkflowRunSource,
	WorkflowRunStatus,
} from "../../types/v1/workflow_runs.js";
import type { WorkflowTriggerType } from "../../types/v1/workflows.js";

export interface WorkflowRun {
	readonly id: string;
	readonly workflowId: string;
	readonly status: WorkflowRunStatus;
	readonly type: WorkflowTriggerType;
	readonly source: WorkflowRunSource;
	readonly createdAt: string;
	readonly origin?: WorkflowRunOrigin;
	readonly workflowName: string;
	readonly targetLanguageIds: string[];
	readonly completedAt: string | null;
	readonly keysAffectedCount: number | null;
	readonly currentStep: WorkflowRunCurrentStep | null;
	readonly error: WorkflowRunError | null;
}
