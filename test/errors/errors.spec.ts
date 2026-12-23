import type { ProjectWithPagination } from "../../src/main.js";
import { ApiError } from "../../src/main.js";
import { getTestApiKey } from "../helpers/get_env.js";
import { afterEach, captureError, describe, expect, it, LokaliseApi, Stub, vi } from "../setup.js";

afterEach(() => {
	vi.restoreAllMocks();
});

describe("Errors", () => {
	const lokaliseApi = new LokaliseApi({
		apiKey: getTestApiKey(),
	});
	const project_id = "803826145ba90b42d5d860.46800099";

	it("is expected to reject with when there are too many requests", async () => {
		const stub = new Stub({
			fixture: "errors/error_429.json",
			uri: `projects/${project_id}`,
			status: 429,
		});

		await stub.setStub();

		await expect(lokaliseApi.projects().get(project_id)).rejects.toMatchObject({
			message: "Too many requests",
			code: 429,
			details: { reason: "server error without details" },
		});
	});

	it("throws when a JSON response is expected but the body is empty", async () => {
		const stub = new Stub({
			uri: `projects/${project_id}`,
			status: 200,
			data: "",
		});

		await stub.setStub();

		await expect(lokaliseApi.projects().get(project_id)).rejects.toThrow(
			"Expected JSON response body, but received no content.",
		);
	});

	it("is expected to handle cases when error codes are not numbers", async () => {
		const stub = new Stub({
			uri: `projects/${project_id}`,
			status: 500,
			fixture: "errors/error_with_malformed_code.json",
		});

		await stub.setStub();

		await expect(lokaliseApi.projects().get(project_id)).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: 500,
			details: {
				reason: "unhandled error format",
				data: '{"code":"invalid","message":"Server error"}',
			},
		});
	});

	it("is expected to handle cases when error is nested and error codes are not numbers", async () => {
		const stub = new Stub({
			uri: `projects/${project_id}`,
			status: 404,
			fixture: "errors/nested_error_with_malformed_code.json",
		});

		await stub.setStub();

		await expect(lokaliseApi.projects().get(project_id)).rejects.toMatchObject({
			message: "Server error",
			code: 404,
			details: {
				reason: "server error without details",
			},
		});
	});

	it("handles exceptions", async () => {
		const fakeProjectId = "803";

		const stub = new Stub({
			uri: `projects/${fakeProjectId}/branches`,
			doFail: true,
		});

		await stub.setStub();

		const error = await captureError(
			lokaliseApi.branches().list({
				project_id: fakeProjectId,
			}),
		);

		expect(error).toBeInstanceOf(ApiError);

		if (!(error instanceof ApiError)) {
			throw new Error("Expected an ApiError");
		}

		expect(error.message).toBe("fetch failed");
		expect(error.code).toBe(500);
		expect(error.details).toEqual({
			reason: "network or fetch error",
		});
	});

	it("handles plain errors", async () => {
		const fakeProjectId = "803";

		const stub = new Stub({
			fixture: "errors/error_plain.json",
			uri: `projects/${fakeProjectId}/branches`,
			status: 401,
		});

		await stub.setStub();

		await expect(lokaliseApi.branches().list({ project_id: fakeProjectId })).rejects.toMatchObject({
			message: "Auth error",
			code: 401,
			details: { reason: "server error without details" },
		});
	});

	it("handles non-Error response reading failures", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
			ok: true,
			status: 200,
			statusText: "OK",
			headers: new Headers(),
			text: vi.fn().mockRejectedValueOnce("connection interrupted"),
		} as unknown as Response);

		await expect(lokaliseApi.branches().list({ project_id })).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: 500,
			details: {
				reason: "connection interrupted",
			},
		});
	});

	it("handles a timeout while reading the response body", async () => {
		const client = new LokaliseApi({
			apiKey: getTestApiKey(),
			requestTimeout: 1000,
		});

		vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
			ok: true,
			status: 200,
			statusText: "OK",
			headers: new Headers(),
			text: vi
				.fn()
				.mockRejectedValueOnce(new DOMException("The operation timed out", "TimeoutError")),
		} as unknown as Response);

		await expect(client.branches().list({ project_id })).rejects.toMatchObject({
			message: "Request timed out after 1000ms",
			code: 408,
			details: {
				reason: "timeout",
			},
		});
	});

	it("throws when the response contains invalid JSON", async () => {
		const stub = new Stub({
			uri: `projects/${project_id}`,
			status: 200,
			data: "{",
		});

		await stub.setStub();

		await expect(lokaliseApi.projects().get(project_id)).rejects.toMatchObject({
			code: 200,
			details: {
				statusText: "OK",
				reason: "JSON parsing error",
			},
		});
	});

	it("handles plain errors with errorCode", async () => {
		const stub = new Stub({
			fixture: "errors/error_code.json",
			uri: `projects/${project_id}/branches`,
			status: 401,
		});

		await stub.setStub();

		await expect(lokaliseApi.branches().list({ project_id: project_id })).rejects.toMatchObject({
			message: "Auth error",
			code: 401,
			details: { status: "failed" },
		});
	});

	it("handles empty nested errors", async () => {
		const stub = new Stub({
			fixture: "errors/error_empty.json",
			uri: `projects/${project_id}/branches`,
			status: 401,
		});

		await stub.setStub();

		await expect(lokaliseApi.branches().list({ project_id: project_id })).rejects.toMatchObject({
			message: "Unknown error",
			code: 401,
			details: { reason: "server error without details" },
		});
	});

	it("handles unexpected fetch errors", async () => {
		vi.spyOn(globalThis, "fetch").mockRejectedValueOnce("unexpected fetch error");

		await expect(lokaliseApi.branches().list({ project_id })).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: 500,
			details: { reason: "unexpected fetch error" },
		});
	});

	it("handles errors when the response is unexpected", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
			new Response(JSON.stringify("Very unexpected string in response"), {
				status: 400,
				statusText: "Bad Request",
			}),
		);

		await expect(lokaliseApi.branches().list({ project_id })).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: 400,
			details: { reason: "unexpected response format" },
		});
	});

	it("handles params-related errors", async () => {
		const params = {} as ProjectWithPagination;

		await expect(lokaliseApi.branches().list(params)).rejects.toThrow(
			"Missing required parameter: project_id",
		);
	});

	it("handles error 500", async () => {
		const fakeProjectId = "803";
		const params = {
			name: "hotfix/really-important",
		};

		const stub = new Stub({
			fixture: "errors/error_500.json",
			uri: `projects/${fakeProjectId}/branches`,
			status: 500,
			body: params,
			method: "POST",
		});

		await stub.setStub();

		const error = await captureError(
			lokaliseApi.branches().create(params, { project_id: fakeProjectId }),
		);

		expect(error).toBeInstanceOf(ApiError);

		if (!(error instanceof ApiError)) {
			throw new Error("Expected an ApiError");
		}

		expect(error.message).toEqual("Something very bad has happened");
		expect(error.code).toEqual(500);
		expect(error.details).toEqual({
			status: "failed",
		});
		expect(String(error)).toEqual(
			"LokaliseError: Something very bad has happened (Code: 500) | Details: status: failed",
		);
	});

	it("converts errors without details to string", () => {
		const error = new ApiError("Sample error", 404);
		expect(String(error)).toEqual("LokaliseError: Sample error (Code: 404)");
	});
});
