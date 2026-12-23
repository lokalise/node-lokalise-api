import { ApiError } from "../../../src/models/api_error.js";
import { AuditEventV1 } from "../../../src/models/v1/audit_event.js";
import type { AuditLogParams } from "../../../src/types/v1/audit_logs.js";
import { getCollectionItem } from "../../helpers/collection.js";
import { getTestApiKey } from "../../helpers/get_env.js";
import { describe, expect, it, LokaliseApiV1, Stub } from "../../setup.js";

describe("Audit logs", () => {
	const lokaliseApi = new LokaliseApiV1({
		apiKey: getTestApiKey(),
	});

	it("lists audit logs and returns cursor pagination metadata", async () => {
		const params: AuditLogParams = {
			limit: 2,
		};

		const stub = new Stub({
			fixture: "audit_logs/list.json",
			uri: "audit-logs",
			version: "v1",
			query: params,
		});

		await stub.setStub();

		const auditLogs = await lokaliseApi.auditLogs().list(params);

		expect(auditLogs.items).to.have.lengthOf(1);

		const logEntry = getCollectionItem(auditLogs);
		expect(logEntry).to.be.instanceOf(AuditEventV1);
		expect(logEntry.metadata.uid).to.eq("event-1");
		expect(logEntry.metadata.event_code).to.eq("project.deleted");
		expect(logEntry.time).to.eq(1753267304);

		expect(auditLogs.next_cursor).to.eq("cursor-page-2");
		expect(auditLogs.has_more).to.be.true;
	});

	it("lists audit logs using a cursor from the previous response", async () => {
		const params: AuditLogParams = {
			limit: 2,
			cursor: "cursor-page-2",
			event_type: "fake",
		};

		const stub = new Stub({
			fixture: "audit_logs/list_next_cursor.json",
			uri: "audit-logs",
			version: "v1",
			query: params,
		});

		await stub.setStub();

		const auditLogs = await lokaliseApi.auditLogs().list(params);

		expect(auditLogs.items).to.have.lengthOf(1);

		const logEntry = getCollectionItem(auditLogs);
		expect(logEntry.metadata.uid).to.eq("event-2");
		expect(logEntry.metadata.event_code).to.eq("project.created");

		expect(auditLogs.next_cursor).to.be.null;
		expect(auditLogs.has_more).to.be.false;
	});

	it("raises an error when the audit logs response data is malformed", async () => {
		const params: AuditLogParams = {
			limit: 2,
		};

		const stub = new Stub({
			fixture: "audit_logs/list_malformed_data.json",
			uri: "audit-logs",
			version: "v1",
			query: params,
		});

		await stub.setStub();

		let error: Error | null = null;

		try {
			await lokaliseApi.auditLogs().list(params);
		} catch (e) {
			error = e as Error;
		}

		expect(error).not.to.be.null;
		expect(error?.message).to.eq(
			"Expected 'data' to be an array for cursor pagination but received: object",
		);
	});

	it("uses safe defaults when cursor pagination metadata is malformed", async () => {
		const params: AuditLogParams = {
			limit: 2,
		};

		const stub = new Stub({
			fixture: "audit_logs/list_malformed_pagination.json",
			uri: "audit-logs",
			version: "v1",
			query: params,
		});

		await stub.setStub();

		const auditLogs = await lokaliseApi.auditLogs().list(params);

		expect(auditLogs.items).to.have.lengthOf(1);

		const logEntry = getCollectionItem(auditLogs);
		expect(logEntry.metadata.uid).to.eq("event-3");

		expect(auditLogs.next_cursor).to.be.null;
		expect(auditLogs.has_more).to.be.false;
	});

	it("raises error when a cursor-paginated item is malformed", async () => {
		const params: AuditLogParams = {
			limit: 2,
		};

		const stub = new Stub({
			fixture: "audit_logs/list_malformed_item.json",
			uri: "audit-logs",
			version: "v1",
			query: params,
		});

		await stub.setStub();

		try {
			await lokaliseApi.auditLogs().list(params);

			throw new Error("Expected malformed pagination item to be rejected");
		} catch (e) {
			if (!(e instanceof Error)) {
				throw e;
			}

			expect(e.message).toEqual("Expected item at index 1 in 'data' to be an object");
		}
	});

	it("overrides the default API version when explicitly provided", () => {
		const lokaliseApi = new LokaliseApiV1({
			apiKey: "test-api-key",
			version: "v1333",
		});

		expect(lokaliseApi.clientData.version).toEqual("v1333");
	});

	it("preserves the legacy error format for audit logs", async () => {
		const query = { limit: 9999 };

		const stub = new Stub({
			uri: "audit-logs",
			version: "v1",
			query,
			status: 400,
			data: JSON.stringify({
				error: {
					code: 400,
					message: "Invalid params: limit: Too big: expected number to be <=1000",
				},
			}),
		});

		await stub.setStub();

		const request = lokaliseApi.auditLogs().list(query);

		await expect(request).rejects.toBeInstanceOf(ApiError);
		await expect(request).rejects.toMatchObject({
			code: 400,
			message: "Invalid params: limit: Too big: expected number to be <=1000",
		});
	});
});
