import type { WorkflowStatus, WorkflowTriggerType } from "../../types/v1/workflows.js";

export interface Workflow {
	readonly id: string;
	readonly name: string;
	readonly status: WorkflowStatus;
	readonly triggerType: WorkflowTriggerType;
	readonly lastTriggeredAt: string | null;
	readonly nextManualRunAvailableAt: string | null;
	readonly createdAt: string;
	readonly updatedAt: string | null;
}
