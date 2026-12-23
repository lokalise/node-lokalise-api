import { WorkflowRun } from "../../../src/models/v1/workflow_run.js";
import { WorkflowRunDetails } from "../../../src/models/v1/workflow_run_details.js";
import { WorkflowRunStarted } from "../../../src/models/v1/workflow_run_started.js";
import { StructuredApiError } from "../../../src/models/vantage/api_error.js";
import type { WorkflowRunParams, WorkflowRunStatus } from "../../../src/types/v1/workflow_runs.js";
import { getCollectionItem } from "../../helpers/collection.js";
import { getTestApiKey } from "../../helpers/get_env.js";
import { describe, expect, it, LokaliseApiV1, Stub } from "../../setup.js";

describe("WorkflowRuns", () => {
	const lokaliseApi = new LokaliseApiV1({
		apiKey: getTestApiKey(),
	});
	const teamId = "176692";
	const projectId = "7565202469c53c30428ce0.33693563";
	const workflowId = "325ecf9d-793c-43bc-8d5f-54f792112d82";
	const runId = "edec6024-6267-4133-92e5-b86e9c923591";
	const uri = `teams/${teamId}/projects/${projectId}/workflow-runs`;
	const startedRunId = "2bd28477-2115-416d-9c8b-5cb6acf5d627";
	const startUri = `teams/${teamId}/projects/${projectId}/workflows/${workflowId}/actions/run`;

	it("lists", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			fixture: "workflow_runs/list.json",
			uri,
			version: "v1",
		});

		await stub.setStub();

		const runs = await lokaliseApi.workflowRuns().list(params);

		expect(runs.items).to.have.lengthOf(2);
		const run = getCollectionItem(runs);
		expect(run).to.be.instanceOf(WorkflowRun);
		expect(run.id).to.eq(runId);
		expect(run.workflowId).to.eq(workflowId);
		expect(run.workflowName).to.eq("Custom workflow");
		expect(run.status).to.eq("skipped");
		expect(run.type).to.eq("scheduled");
		expect(run.source).to.eq("schedule");
		expect(run.targetLanguageIds).to.deep.eq(["666", "673"]);
		expect(run.createdAt).to.eq("2026-12-22T23:00:00.089Z");
		expect(run.completedAt).to.eq("2026-12-22T23:00:02.208Z");
		expect(run.keysAffectedCount).to.eq(0);
		expect(run.currentStep).to.be.null;
		expect(run.error).to.be.null;
		expect(run).not.to.have.property("steps");

		expect(runs.cursor).to.eq("de0589f7-7d10-4a86-a335-a8b95a9ab2c4");
		expect(runs.count).to.eq(2);
		expect(runs.hasMore).to.be.true;
	});

	it("lists with pagination and filters", async () => {
		const query = {
			limit: 1,
			"filter-statuses": ["skipped"] as WorkflowRunStatus[],
			"filter-workflow-ids": [workflowId],
			"filter-target-language-ids": ["666", "673"],
			"filter-created-after": "2026-12-01T00:00:00.000Z",
			"filter-created-before": "2026-12-23T00:00:00.000Z",
		};

		// @ts-expect-error Test that undefined query parameters are omitted at runtime.
		const params: WorkflowRunParams = {
			team_id: teamId,
			project_id: projectId,
			after: undefined,
			...query,
		};

		const stub = new Stub({
			fixture: "workflow_runs/list_pagination.json",
			uri,
			version: "v1",
			query,
		});

		await stub.setStub();

		const runs = await lokaliseApi.workflowRuns().list(params);

		expect(runs.items).to.have.lengthOf(1);
		const run = getCollectionItem(runs);
		expect(run).to.be.instanceOf(WorkflowRun);
		expect(run.id).to.eq(runId);
		expect(run.workflowId).to.eq(workflowId);
		expect(run.status).to.eq("skipped");
		expect(run.targetLanguageIds).to.deep.eq(["666", "673"]);

		expect(runs.cursor).to.eq(runId);
		expect(runs.count).to.eq(1);
		expect(runs.hasMore).to.be.true;
	});

	it("retrieves", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			fixture: "workflow_runs/get.json",
			uri: `${uri}/${runId}`,
			version: "v1",
		});

		await stub.setStub();

		const run = await lokaliseApi.workflowRuns().get(runId, params);

		expect(run).to.be.instanceOf(WorkflowRunDetails);
		expect(run).to.be.instanceOf(WorkflowRun);
		expect(run.id).to.eq(runId);
		expect(run.workflowId).to.eq(workflowId);
		expect(run.workflowName).to.eq("Custom workflow");
		expect(run.status).to.eq("skipped");
		expect(run.type).to.eq("scheduled");
		expect(run.source).to.eq("schedule");
		expect(run.targetLanguageIds).to.deep.eq(["666", "673"]);
		expect(run.keysAffectedCount).to.eq(0);
		expect(run.currentStep).to.be.null;
		expect(run.error).to.be.null;

		expect(run.steps).to.have.lengthOf(1);
		expect(run.steps[0]).to.deep.eq({
			id: "TriggerStep",
			type: "trigger_step",
			title: "Trigger and scope",
			status: "completed",
			tasks: [],
		});

		expect(run.meta.links.tasks).to.eq(`https://api.lokalise.com/api2/projects/${projectId}/tasks`);
	});

	it("retrieves a failed workflow run", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			fixture: "workflow_runs/get_failed.json",
			uri: `${uri}/${runId}`,
			version: "v1",
		});

		await stub.setStub();

		const run = await lokaliseApi.workflowRuns().get(runId, params);

		expect(run).to.be.instanceOf(WorkflowRunDetails);
		expect(run.status).to.eq("failed");
		expect(run.type).to.eq("manual");
		expect(run.source).to.eq("api");
		expect(run.keysAffectedCount).to.eq(15);

		expect(run.currentStep).to.deep.eq({
			id: "ReviewStep",
			type: "review_task_step",
			title: "Review translations",
		});

		expect(run.steps).to.have.lengthOf(3);
		expect(run.steps[1]?.tasks).to.deep.eq([{ id: "123456" }]);
		expect(run.steps[2]?.status).to.eq("failed");

		expect(run.error).to.deep.eq({
			type: "configuration",
			message: "No reviewers are configured for the selected languages.",
		});
	});

	it("throws when data is missing", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			uri: `${uri}/${runId}`,
			version: "v1",
			data: JSON.stringify({ meta: {} }),
		});

		await stub.setStub();

		await expect(lokaliseApi.workflowRuns().get(runId, params)).rejects.toThrow(
			"Expected 'data' to be an object for a workflow run but received: undefined",
		);
	});

	it("throws when meta is missing", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			uri: `${uri}/${runId}`,
			version: "v1",
			data: JSON.stringify({ data: {} }),
		});

		await stub.setStub();

		await expect(lokaliseApi.workflowRuns().get(runId, params)).rejects.toThrow(
			"Expected 'meta' to be an object for a workflow run but received: undefined",
		);
	});

	it("starts a workflow run", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			fixture: "workflow_runs/start.json",
			uri: startUri,
			version: "v1",
			method: "POST",
			body: {},
			status: 202,
		});

		await stub.setStub();

		const run = await lokaliseApi.workflowRuns().start(workflowId, params);

		expect(run).to.be.instanceOf(WorkflowRunStarted);
		expect(run.id).to.eq(startedRunId);
		expect(run.workflowId).to.eq(workflowId);
		expect(run.status).to.eq("in_progress");
		expect(run.type).to.eq("manual");
		expect(run.source).to.eq("api");
		expect(run.createdAt).to.eq("2026-12-23T17:46:46.609Z");
		expect(run.meta.statusUrl).to.eq(`https://api.lokalise.com/v1/${uri}/${startedRunId}`);
	});

	it("starts a workflow run for selected keys", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const body = {
			keyIds: [123, 456, 789],
		};

		const stub = new Stub({
			fixture: "workflow_runs/start.json",
			uri: startUri,
			version: "v1",
			method: "POST",
			body,
			status: 202,
		});

		await stub.setStub();

		const run = await lokaliseApi.workflowRuns().start(workflowId, params, body);

		expect(run).to.be.instanceOf(WorkflowRunStarted);
		expect(run.id).to.eq(startedRunId);
		expect(run.workflowId).to.eq(workflowId);
		expect(run.status).to.eq("in_progress");
	});

	it("handles structured errors for workflow runs", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			uri: `${uri}/${runId}`,
			version: "v1",
			status: 404,
			data: JSON.stringify({
				message: "Cannot find specified workflow run",
				errorCode: "WORKFLOW_RUN_NOT_FOUND",
				details: { runId },
			}),
		});

		await stub.setStub();

		const request = lokaliseApi.workflowRuns().get(runId, params);

		await expect(request).rejects.toBeInstanceOf(StructuredApiError);
		await expect(request).rejects.toMatchObject({
			status: 404,
			code: "WORKFLOW_RUN_NOT_FOUND",
			message: "Cannot find specified workflow run",
			details: { runId },
		});
	});

	it("serializes multiple filter values as repeated query parameters", async () => {
		const params: WorkflowRunParams = {
			team_id: teamId,
			project_id: projectId,
			limit: 1,
			"filter-target-language-ids": ["666", "673"],
		};

		const stub = new Stub({
			fixture: "workflow_runs/list_pagination.json",
			uri: `${uri}?limit=1&filter-target-language-ids=666&filter-target-language-ids=673`,
			version: "v1",
		});

		await stub.setStub();

		const runs = await lokaliseApi.workflowRuns().list(params);

		expect(runs.count).to.eq(1);
		expect(runs.items).to.have.lengthOf(1);
	});
});
