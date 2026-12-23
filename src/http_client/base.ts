import type { ClientData } from "../interfaces/client_data.js";
import { getVersion } from "../lokalise/pkg.js";
import { ApiError } from "../models/api_error.js";
import { StructuredApiError } from "../models/vantage/api_error.js";
import type { HttpMethod } from "../types/http_method.js";
import { isRecord } from "../utils/type_guards.js";

export type ApiResponse = {
	json: Record<string, unknown> | null;
	headers: Headers;
};

/**
 * Represents a single API request to the Lokalise API.
 * Handles URL construction, request initiation, response processing, and error handling.
 */
export class ApiRequest {
	/**
	 * The default base URL for the Lokalise API.
	 */
	protected static readonly urlRoot = "https://api.lokalise.com/";

	/**
	 * The resolved response from the API request.
	 */
	public response?: ApiResponse;

	/**
	 * Query and path parameters used to construct the request URL.
	 * This object is modified during URL construction, removing parameters used in path segments.
	 */
	public params: Record<string, unknown> = {};

	/**
	 * Constructs a new ApiRequest instance.
	 * @param params - Query and/or path parameters.
	 */
	constructor(params: Record<string, unknown>) {
		// Copy params to avoid modifying the original object
		this.params = { ...params };
	}

	/**
	 * Creates an API request and waits for its response.
	 * @param uri - The endpoint URI without the API version.
	 * @param method - The HTTP method.
	 * @param body - The request payload, if applicable.
	 * @param params - Query and path parameters.
	 * @param clientData - Authentication and configuration data.
	 * @returns An API request instance with its response populated.
	 */
	public static async create(
		uri: string,
		method: HttpMethod,
		body: object | object[] | null,
		params: Record<string, unknown>,
		clientData: ClientData,
	): Promise<ApiRequest & { response: ApiResponse }> {
		const apiRequest = new ApiRequest(params);
		const response = await apiRequest.createPromise(uri, method, body, clientData);

		return Object.assign(apiRequest, { response });
	}

	/**
	 * Creates the request promise by composing the URL, building headers, and executing the fetch.
	 * @param uri - The endpoint URI.
	 * @param method - The HTTP method.
	 * @param body - The request payload.
	 * @param clientData - Client configuration and auth data.
	 * @returns A promise resolving to an ApiResponse or rejecting with an ApiError.
	 */
	protected async createPromise(
		uri: string,
		method: HttpMethod,
		body: object | object[] | null,
		clientData: ClientData,
	): Promise<ApiResponse> {
		const url = this.composeURI(`/${clientData.version}/${uri}`);
		const prefixUrl = clientData.host ?? ApiRequest.urlRoot;
		const headers = await this.buildHeaders(clientData, method, body);

		const options: RequestInit = {
			method,
			headers,
			...(method !== "GET" && body ? { body: JSON.stringify(body) } : {}),
		};

		const target = new URL(url, prefixUrl);

		const searchParams = new URLSearchParams();

		for (const [key, value] of Object.entries(this.params)) {
			if (value === undefined || value === null) {
				continue;
			}

			if (clientData.version === "v1" && Array.isArray(value)) {
				for (const item of value) {
					searchParams.append(key, String(item));
				}
			} else {
				searchParams.append(key, String(value));
			}
		}

		target.search = searchParams.toString();

		return this.fetchAndHandleResponse(
			target,
			options,
			clientData.requestTimeout,
			clientData.version,
		);
	}

	/**
	 * Executes the fetch request and handles network-level errors.
	 * Applies a request timeout if specified.
	 * @param target - The fully constructed request URL.
	 * @param options - The fetch request options.
	 * @param requestTimeout - Optional timeout in milliseconds.
	 * @returns A promise resolving to an ApiResponse or rejecting with an ApiError.
	 */
	protected async fetchAndHandleResponse(
		target: URL,
		options: RequestInit,
		requestTimeout = 0,
		version = "api2",
	): Promise<ApiResponse> {
		if (
			!Number.isSafeInteger(requestTimeout) ||
			requestTimeout < 0 ||
			requestTimeout > 2_147_483_647
		) {
			throw new ApiError("requestTimeout must be an integer between 0 and 2147483647", 500);
		}

		const signal = requestTimeout > 0 ? AbortSignal.timeout(requestTimeout) : undefined;

		let response: Response;
		let responseText: string;

		try {
			response = await fetch(target, {
				...options,
				...(signal ? { signal } : {}),
			});

			responseText = await response.text();
		} catch (err) {
			if (signal?.aborted || (err instanceof Error && err.name === "TimeoutError")) {
				throw new ApiError(
					`Request timed out after ${requestTimeout}ms`,
					408,
					{ reason: "timeout" },
					{ cause: err },
				);
			}

			if (err instanceof Error) {
				throw new ApiError(err.message, 500, { reason: "network or fetch error" }, { cause: err });
			}

			throw new ApiError("An unknown error occurred", 500, {
				reason: String(err),
			});
		}

		return this.processResponse(response, responseText, version);
	}

	/**
	 * Parses the response body and handles API-level errors.
	 * @param response - The raw fetch Response object.
	 * @param responseText - The response body as a string.
	 * @param version - API version.
	 * @returns The parsed API response.
	 * @throws An error if the response contains invalid JSON or indicates an API failure.
	 */
	protected processResponse(
		response: Response,
		responseText: string,
		version = "api2",
	): ApiResponse {
		let responseJSON: unknown = null;

		if (responseText.trim().length > 0) {
			try {
				responseJSON = JSON.parse(responseText);
			} catch (error) {
				throw new ApiError(
					(error as SyntaxError).message,
					response.status,
					{
						statusText: response.statusText,
						reason: "JSON parsing error",
					},
					{ cause: error },
				);
			}
		}

		if (response.ok) {
			return {
				json: responseJSON as Record<string, unknown> | null,
				headers: response.headers,
			};
		}

		if (version === "v1" || version.startsWith("vantage/")) {
			const error = this.getStructuredErrorFromResp(responseJSON, response.status);

			if (error) {
				throw error;
			}

			if (version.startsWith("vantage/")) {
				throw new StructuredApiError(
					"An unknown error occurred",
					"unknown_error",
					{
						status: response.status,
						reason: "unexpected response format",
					},
					response.status,
				);
			}
		}

		throw this.getErrorFromResp(responseJSON, response.status);
	}

	/**
	 * Derives an ApiError instance from the response JSON, which may follow various patterns.
	 * @param respJson - The parsed JSON response from the server.
	 * @param fallbackStatus - Fallback status from the response.
	 * @returns An ApiError representing the server error.
	 */
	protected getErrorFromResp(respJson: unknown, fallbackStatus: number): ApiError {
		if (!respJson || typeof respJson !== "object") {
			return new ApiError("An unknown error occurred", fallbackStatus, {
				reason: "unexpected response format",
			});
		}

		const errorObj = respJson as Record<string, unknown>;

		// Top-level error format:
		// { message: string, statusCode: number, error: string }
		if (
			typeof errorObj.message === "string" &&
			typeof errorObj.statusCode === "number" &&
			typeof errorObj.error === "string"
		) {
			return new ApiError(errorObj.message, errorObj.statusCode, {
				reason: errorObj.error,
			});
		}

		// Nested error object:
		// { error: { message, code, details } }
		if (errorObj.error && typeof errorObj.error === "object") {
			const {
				message = "Unknown error",
				code = fallbackStatus,
				details,
			} = errorObj.error as Record<string, unknown>;

			const safeDetails: Record<string, string | number | boolean> =
				typeof details === "object" && details !== null
					? (details as Record<string, string | number | boolean>)
					: { reason: "server error without details" };

			return new ApiError(
				String(message),
				typeof code === "number" ? code : fallbackStatus,
				safeDetails,
			);
		}

		// Alternative top-level fields:
		// { message: string, code?: number, errorCode?: number, details?: any }
		if (
			typeof errorObj.message === "string" &&
			(typeof errorObj.code === "number" || typeof errorObj.errorCode === "number")
		) {
			const statusCode = typeof errorObj.code === "number" ? errorObj.code : errorObj.errorCode;

			const rawDetails = errorObj.details;

			const safeDetails: Record<string, string | number | boolean> =
				typeof rawDetails === "object" && rawDetails !== null
					? (rawDetails as Record<string, string | number | boolean>)
					: { reason: "server error without details" };

			return new ApiError(errorObj.message, statusCode as number, safeDetails);
		}

		// Fallback if no known error format matches
		return new ApiError("An unknown error occurred", fallbackStatus, {
			reason: "unhandled error format",
			data: JSON.stringify(respJson),
		});
	}

	/**
	 * Builds the request headers, including authentication, compression, and JSON headers as needed.
	 * @param clientData - Client configuration and auth data.
	 * @param method - The HTTP method.
	 * @param body - The request payload.
	 * @returns A promise resolving to the constructed Headers.
	 */
	protected async buildHeaders(
		clientData: ClientData,
		method: HttpMethod,
		body: object | object[] | null,
	): Promise<Headers> {
		const userAgent = clientData.userAgent?.trim() || `node-lokalise-api/${await getVersion()}`;
		const headers = new Headers({
			Accept: "application/json",
			"User-Agent": userAgent,
		});

		// Auth header can be either just the token or "<tokenType> <token>"
		headers.append(
			clientData.authHeader,
			clientData.tokenType.length > 0
				? `${clientData.tokenType} ${clientData.token}`
				: clientData.token,
		);

		if (clientData.enableCompression) {
			headers.append("Accept-Encoding", "gzip,deflate");
		}

		if (method !== "GET" && body) {
			headers.append("Content-Type", "application/json");
		}

		return headers;
	}

	/**
	 * Composes the final URI by replacing placeholders of the form `/{!:{paramName}}`
	 * with the corresponding parameter values.
	 * @param rawUri - The raw URI template.
	 * @returns The final composed URI string.
	 * @throws Error if a required parameter is missing.
	 */
	protected composeURI(rawUri: string): string {
		const regexp = /\{(!?):(\w+)\}/g;
		const uri = rawUri.replace(regexp, this.mapUriParams());
		return uri.endsWith("/") ? uri.slice(0, -1) : uri;
	}

	/**
	 * Returns a function that maps URI parameters from placeholders.
	 * @returns A function used as a replacement callback in `composeURI`.
	 * @throws Error if a required parameter is missing.
	 */
	protected mapUriParams(): (substring: string, isMandatory: string, paramName: string) => string {
		return (_substring: string, isMandatory: string, paramName: string): string => {
			if (this.params[paramName] != null) {
				const paramValue = String(this.params[paramName]);
				// Remove the parameter so it doesn't appear as a query parameter
				delete this.params[paramName];
				return paramValue;
			}
			if (isMandatory === "!") {
				throw new Error(`Missing required parameter: ${paramName}`);
			}
			return "";
		};
	}

	protected parseStructuredError(json: unknown, status: number): StructuredApiError | null {
		if (!isRecord(json)) {
			return null;
		}

		if (typeof json.message !== "string" || typeof json.errorCode !== "string") {
			return null;
		}

		const details = isRecord(json.details) ? json.details : undefined;

		return new StructuredApiError(json.message, json.errorCode, details, status);
	}

	protected getStructuredErrorFromResp(
		respJson: unknown,
		status: number,
	): StructuredApiError | AggregateError | null {
		if (!isRecord(respJson)) {
			return null;
		}

		if (Array.isArray(respJson.errors)) {
			const errors = respJson.errors
				.map((error) => this.parseStructuredError(error, status))
				.filter((error): error is StructuredApiError => error !== null);

			if (errors.length > 0) {
				return new AggregateError(errors, `API returned ${errors.length} error(s)`);
			}
		}

		return this.parseStructuredError(respJson, status);
	}
}
