import type { CursorPaginatedResultVantage } from "../../interfaces/vantage/cursor_paginated_result.js";
import { Workflow } from "../../models/v1/workflow.js";
import type { ProjectWithTeam } from "../../types/v1/common_get_params.js";
import type { WorkflowParams } from "../../types/v1/workflows.js";
import { BaseCollectionVantage } from "../base_collection_vantage.js";

// Workflows apparently behave like Vantage collections
export class Workflows extends BaseCollectionVantage<Workflow> {
	protected static override prefixURI = "teams/{!:team_id}/projects/{!:project_id}/workflows/{:id}";

	protected override get elementClass(): new (
		json: Record<string, unknown>,
	) => Workflow {
		return Workflow;
	}

	list(request_params: WorkflowParams): Promise<CursorPaginatedResultVantage<Workflow>> {
		return this.doListCursorVantage(request_params);
	}

	get(workflow_id: string, request_params: ProjectWithTeam): Promise<Workflow> {
		return this.doGet(workflow_id, request_params);
	}
}
