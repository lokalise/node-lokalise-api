import type { Workflow as WorkflowInterface } from "../../interfaces/v1/workflow.js";
import type { WorkflowStatus, WorkflowTriggerType } from "../../types/v1/workflows.js";
import { BaseModel } from "../base_model.js";

export class Workflow extends BaseModel implements WorkflowInterface {
	declare id: string;
	declare name: string;
	declare status: WorkflowStatus;
	declare triggerType: WorkflowTriggerType;
	declare lastTriggeredAt: string | null;
	declare nextManualRunAvailableAt: string | null;
	declare createdAt: string;
	declare updatedAt: string | null;
}
