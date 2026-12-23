import type { CursorPaginatedResultVantage } from "../../interfaces/vantage/cursor_paginated_result.js";
import { WorkflowRun } from "../../models/v1/workflow_run.js";
import { WorkflowRunDetails } from "../../models/v1/workflow_run_details.js";
import { WorkflowRunStarted } from "../../models/v1/workflow_run_started.js";
import type { ProjectWithTeam } from "../../types/v1/common_get_params.js";
import type { WorkflowRunParams, WorkflowRunStartParams } from "../../types/v1/workflow_runs.js";
import { isRecord } from "../../utils/type_guards.js";
import { BaseCollectionVantage } from "../base_collection_vantage.js";

export class WorkflowRuns extends BaseCollectionVantage<WorkflowRun, WorkflowRunDetails> {
	protected static override prefixURI =
		"teams/{!:team_id}/projects/{!:project_id}/workflow-runs/{:id}";

	protected override get elementClass(): new (
		json: Record<string, unknown>,
	) => WorkflowRun {
		return WorkflowRun;
	}

	list(request_params: WorkflowRunParams): Promise<CursorPaginatedResultVantage<WorkflowRun>> {
		return this.doListCursorVantage(request_params);
	}

	get(run_id: string, request_params: ProjectWithTeam): Promise<WorkflowRunDetails> {
		return this.createPromise<WorkflowRunDetails>(
			"GET",
			{ ...request_params, id: run_id },
			(json) => this.populateWithMeta(json, WorkflowRunDetails),
			null,
		);
	}

	start(
		workflow_id: string,
		request_params: ProjectWithTeam,
		body: WorkflowRunStartParams = {},
	): Promise<WorkflowRunStarted> {
		return this.createPromise<WorkflowRunStarted>(
			"POST",
			{ ...request_params, workflow_id },
			(json) => this.populateWithMeta(json, WorkflowRunStarted),
			body,
			"teams/{!:team_id}/projects/{!:project_id}/workflows/{!:workflow_id}/actions/run",
		);
	}

	private populateWithMeta<T>(
		json: Record<string, unknown>,
		model: new (json: Record<string, unknown>) => T,
	): T {
		const { data, meta } = json;

		if (!isRecord(data)) {
			throw new Error(
				`Expected 'data' to be an object for a workflow run but received: ${typeof data}`,
			);
		}

		if (!isRecord(meta)) {
			throw new Error(
				`Expected 'meta' to be an object for a workflow run but received: ${typeof meta}`,
			);
		}

		return new model({ ...data, meta });
	}
}
