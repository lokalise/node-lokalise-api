import { StructuredApiError } from "../../../src/models/vantage/api_error.js";
import { getTestApiKey } from "../../helpers/get_env.js";
import { describe, expect, it, LokaliseApiVantage, Stub } from "../../setup.js";

describe("StructuredApiError", () => {
	it("creates an error without details", () => {
		const error = new StructuredApiError("Resource not found", "resource_not_found");

		expect(error).toBeInstanceOf(Error);
		expect(error).toBeInstanceOf(StructuredApiError);
		expect(error.name).toBe("StructuredApiError");
		expect(error.message).toBe("Resource not found");
		expect(error.code).toBe("resource_not_found");
		expect(error.details).toBeUndefined();
		expect(error.validationErrors).toBeUndefined();
	});

	it("converts an error without details to a string", () => {
		const error = new StructuredApiError("Resource not found", "resource_not_found");

		expect(error.toString()).toBe(
			"StructuredApiError: Resource not found (Code: resource_not_found)",
		);
	});

	it("converts an error with details to a string", () => {
		const error = new StructuredApiError("Invalid request", "validation_error", {
			field: "name",
			reason: "required",
			count: 2,
		});

		expect(error.details).toEqual({
			field: "name",
			reason: "required",
			count: 2,
		});

		expect(error.toString()).toBe(
			'StructuredApiError: Invalid request (Code: validation_error) | Details: {"field":"name","reason":"required","count":2}',
		);
	});

	it("handles empty details", () => {
		const error = new StructuredApiError("Invalid request", "invalid_request", {});

		expect(error.details).toEqual({});
		expect(error.toString()).toBe(
			"StructuredApiError: Invalid request (Code: invalid_request) | Details: {}",
		);
	});
});

describe("Vantage API errors", () => {
	const project_id = "019d29d9-de47-7a57-ac2d-53194197d213";
	const uri = `projects/${project_id}/items`;
	const lokaliseVantageApi = new LokaliseApiVantage({
		apiKey: getTestApiKey(),
	});

	it("handles a single error without details", async () => {
		const stub = new Stub({
			fixture: "vantage/errors/not_found.json",
			uri,
			version: "vantage/v1",
			status: 404,
		});
		await stub.setStub();

		const request = lokaliseVantageApi.projectItems().list({ project_id });
		await expect(request).rejects.toBeInstanceOf(StructuredApiError);
		await expect(request).rejects.toMatchObject({
			name: "StructuredApiError",
			message: "The requested resource was not found.",
			code: "resource_not_found",
		});
	});

	it("handles a single error with details", async () => {
		const stub = new Stub({
			fixture: "vantage/errors/invalid_request.json",
			uri,
			version: "vantage/v1",
			status: 400,
		});
		await stub.setStub();

		const request = lokaliseVantageApi.projectItems().list({ project_id });
		await expect(request).rejects.toBeInstanceOf(StructuredApiError);
		await expect(request).rejects.toMatchObject({
			message: "The request could not be processed.",
			code: "invalid_request",
			details: { field: "projectId" },
		});
	});

	it("handles multiple validation errors", async () => {
		const stub = new Stub({
			fixture: "vantage/errors/validation_errors.json",
			uri,
			version: "vantage/v1",
			status: 422,
		});
		await stub.setStub();

		const request = lokaliseVantageApi.projectItems().list({ project_id });
		await expect(request).rejects.toBeInstanceOf(AggregateError);
		await expect(request).rejects.toMatchObject({
			errors: [
				{
					name: "StructuredApiError",
					message: "Invalid value.",
					code: "validation_error",
					details: { field: "name" },
				},
				{
					name: "StructuredApiError",
					message: "Invalid value.",
					code: "validation_error",
					details: { field: "language" },
				},
			],
		});
	});

	it("falls back when the error response has an unexpected format", async () => {
		const stub = new Stub({
			fixture: "vantage/errors/unexpected.json",
			uri,
			version: "vantage/v1",
			status: 503,
		});
		await stub.setStub();

		const request = lokaliseVantageApi.projectItems().list({ project_id });
		await expect(request).rejects.toBeInstanceOf(StructuredApiError);
		await expect(request).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: "unknown_error",
			details: {
				status: 503,
				reason: "unexpected response format",
			},
		});
	});

	it("handles an array containing invalid error entries", async () => {
		const stub = new Stub({
			fixture: "vantage/errors/invalid_entries.json",
			uri,
			version: "vantage/v1",
			status: 422,
		});

		await stub.setStub();

		const request = lokaliseVantageApi.projectItems().list({ project_id });

		await expect(request).rejects.toBeInstanceOf(StructuredApiError);
		await expect(request).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: "unknown_error",
			details: {
				status: 422,
				reason: "unexpected response format",
			},
		});
	});

	it("handles an unexpected root-level array", async () => {
		const stub = new Stub({
			fixture: "vantage/errors/root_array.json",
			uri,
			version: "vantage/v1",
			status: 500,
		});

		await stub.setStub();

		const request = lokaliseVantageApi.projectItems().list({ project_id });

		await expect(request).rejects.toBeInstanceOf(StructuredApiError);
		await expect(request).rejects.toMatchObject({
			message: "An unknown error occurred",
			code: "unknown_error",
			details: {
				status: 500,
				reason: "unexpected response format",
			},
		});
	});

	it("extracts validation errors from details", () => {
		const validationErrors = [
			{
				keyword: "invalid_format",
				instancePath: "/importId",
				schemaPath: "#/importId/invalid_format",
				message: "Invalid GUID",
				params: {
					origin: "string",
					format: "guid",
				},
			},
			{
				keyword: "required",
				instancePath: "/",
				schemaPath: "#/required",
				message: "Required property is missing",
				params: {
					missingProperty: "projectId",
				},
			},
		];

		const details = { error: validationErrors };
		const error = new StructuredApiError("Invalid params", "VALIDATION_ERROR", details);

		expect(error.validationErrors).toEqual(validationErrors);
		expect(error.validationErrors).toHaveLength(2);
		expect(error.validationErrors?.[0]?.message).toBe("Invalid GUID");
		expect(error.validationErrors?.[0]?.instancePath).toBe("/importId");

		// The original API response remains available.
		expect(error.details).toEqual(details);
		expect(error.details?.error).toBe(validationErrors);
	});

	it("ignores malformed validation error entries", () => {
		const validError = {
			keyword: "invalid_format",
			instancePath: "/importId",
			schemaPath: "#/importId/invalid_format",
			message: "Invalid GUID",
			params: { format: "guid" },
		};

		const error = new StructuredApiError("Invalid params", "VALIDATION_ERROR", {
			error: [
				validError,
				null,
				"Invalid value",
				{ message: "Missing required properties" },
				{
					keyword: "invalid_format",
					instancePath: "/projectId",
					schemaPath: "#/projectId/invalid_format",
					params: "invalid",
				},
			],
		});

		expect(error.validationErrors).toEqual([validError]);
		expect(error.details?.error).toHaveLength(5);
	});

	it("does not extract validation errors for other error codes", () => {
		const details = {
			error: [
				{
					keyword: "invalid_format",
					instancePath: "/importId",
					schemaPath: "#/importId/invalid_format",
					message: "Invalid GUID",
					params: { format: "guid" },
				},
			],
		};

		const error = new StructuredApiError("Access denied", "ACCESS_DENIED", details);

		expect(error.validationErrors).toBeUndefined();
		expect(error.details).toEqual(details);
	});
});
