import { Workflow } from "../../../src/models/v1/workflow.js";
import type { WorkflowParams, WorkflowStatus } from "../../../src/types/v1/workflows.js";
import { getCollectionItem } from "../../helpers/collection.js";
import { getTestApiKey } from "../../helpers/get_env.js";
import { describe, expect, it, LokaliseApiV1, Stub } from "../../setup.js";

describe("Webhooks", () => {
	const lokaliseApi = new LokaliseApiV1({
		apiKey: getTestApiKey(),
	});
	const teamId = "176692";
	const projectId = "7565202469c53c30428ce0.33693563";
	const workflowId = "325ecf9d-793c-43bc-8d5f-54f792112d82";

	it("lists", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			fixture: "workflows/list.json",
			uri: `teams/${teamId}/projects/${projectId}/workflows`,
			version: "v1",
		});

		await stub.setStub();

		const workflows = await lokaliseApi.workflows().list(params);

		expect(workflows.items).to.have.lengthOf(2);
		const workflow = getCollectionItem(workflows);
		expect(workflow.status).to.eq("draft");
		expect(workflow).to.be.instanceOf(Workflow);

		expect(workflows.cursor).to.eq("325ecf9d-793c-43bc-8d5f-54f792112d82");
		expect(workflows.count).to.eq(2);
		expect(workflows.hasMore).to.be.false;
	});

	it("lists with pagination", async () => {
		const query = {
			limit: 1,
			"filter-statuses": ["draft"] as WorkflowStatus[],
		};

		const params: WorkflowParams = {
			team_id: teamId,
			project_id: projectId,
			...query,
		};

		const stub = new Stub({
			fixture: "workflows/list_pagination.json",
			uri: `teams/${teamId}/projects/${projectId}/workflows`,
			version: "v1",
			query,
		});

		await stub.setStub();

		const workflows = await lokaliseApi.workflows().list(params);

		expect(workflows.items).to.have.lengthOf(1);
		const workflow = getCollectionItem(workflows);
		expect(workflow.status).to.eq("draft");
		expect(workflow).to.be.instanceOf(Workflow);

		expect(workflows.cursor).to.eq("325ecf9d-793c-43bc-8d5f-54f792112d82");
		expect(workflows.count).to.eq(1);
		expect(workflows.hasMore).to.be.false;
	});

	it("retrieves", async () => {
		const params = {
			team_id: teamId,
			project_id: projectId,
		};

		const stub = new Stub({
			fixture: "workflows/get.json",
			uri: `teams/${teamId}/projects/${projectId}/workflows/${workflowId}`,
			version: "v1",
		});

		await stub.setStub();

		const workflow = await lokaliseApi.workflows().get(workflowId, params);

		expect(workflow.id).to.eq(workflowId);
		expect(workflow.name).to.eq("Custom workflow");
		expect(workflow.status).to.eq("live");
		expect(workflow.triggerType).to.eq("scheduled");
		expect(workflow.lastTriggeredAt).to.eq("2026-12-22T23:00:00.089Z");
		expect(workflow.nextManualRunAvailableAt).to.be.null;
		expect(workflow.createdAt).to.eq("2026-09-24T14:02:06.193Z");
		expect(workflow.updatedAt).to.eq("2026-09-24T14:09:53.229Z");
	});
});
