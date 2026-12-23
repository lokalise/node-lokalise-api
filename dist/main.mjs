import { readFile } from "node:fs/promises";

// src/models/base_model.ts
var BaseModel = class {
	constructor(params) {
		Object.assign(this, params);
	}
};

// src/models/branch.ts
var Branch = class extends BaseModel {};

// src/lokalise/pkg.ts
/**
* Attempts to read and parse the local package.json file to retrieve the version.
* If the file cannot be read or parsed, returns "unknown".
*
* @returns {Promise<string>} The package version string or "unknown" if unavailable.
*/
async function getVersion() {
	try {
		const data = await readFile(new URL("../../package.json", import.meta.url));
		const pkg = JSON.parse(data.toString());
		return typeof pkg.version === "string" ? pkg.version : "unknown";
	} catch {
		return "unknown";
	}
}

// src/models/api_error.ts
/**
* Represents an API error with a specific code and optional details.
*/
var ApiError = class extends Error {
	/**
	* The error code representing the type of API error.
	*/
	code;
	/**
	* Additional details about the error (optional).
	*/
	details;
	/**
	* Creates an instance of ApiError.
	*
	* @param {string} message - The error message.
	* @param {number} code - The error code.
	* @param {Record<string, string | number | boolean>} [details] - Additional details about the error.
	*/
	constructor(message, code, details, options) {
		super(message, options);
		this.name = "ApiError";
		this.code = code;
		if (details) this.details = details;
	}
	/**
	* Returns a string representation of the error, including code and details.
	*
	* @returns The formatted error message.
	*/
	toString() {
		let baseMessage = `LokaliseError: ${this.message}`;
		baseMessage += ` (Code: ${this.code})`;
		if (this.details) {
			const formattedDetails = Object.entries(this.details).map(([key, value]) => `${key}: ${value}`).join(", ");
			baseMessage += ` | Details: ${formattedDetails}`;
		}
		return baseMessage;
	}
};

// src/utils/type_guards.ts
function isRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

// src/models/vantage/api_error.ts
/**
* Checks whether a value matches the Vantage API validation error structure.
*
* Validation errors are received as untrusted JSON, so their properties
* must be checked before exposing them as typed objects.
*/
function isValidationError(value) {
	if (!isRecord(value)) return false;
	return typeof value.keyword === "string" && typeof value.instancePath === "string" && typeof value.schemaPath === "string" && (value.message === void 0 || typeof value.message === "string") && isRecord(value.params);
}
/**
* Represents an error returned by the Lokalise Vantage API.
*
* Preserves the original API error details and provides convenient access
* to individual validation issues when the error code is VALIDATION_ERROR.
*/
var StructuredApiError = class extends Error {
	/** Machine-readable API error code. */
	code;
	/** Original error details returned by the API. */
	details;
	/**
	* Individual validation issues returned by the API.
	*
	* Populated only for VALIDATION_ERROR responses containing an array
	* of recognized validation issues in details.error.
	*
	* The original validation data remains available in details.
	*/
	validationErrors;
	/** HTTP status code returned by the API. */
	status;
	constructor(message, code, details, status) {
		super(message);
		this.name = "StructuredApiError";
		this.code = code;
		if (status !== void 0) this.status = status;
		if (details !== void 0) this.details = details;
		if (code === "VALIDATION_ERROR" && Array.isArray(details?.error)) this.validationErrors = details.error.filter(isValidationError);
	}
	/**
	* Returns a readable error description, including the error code
	* and original details when available.
	*/
	toString() {
		let result = `${this.name}: ${this.message} (Code: ${this.code})`;
		if (this.details) result += ` | Details: ${JSON.stringify(this.details)}`;
		return result;
	}
};

// src/http_client/base.ts
/**
* Represents a single API request to the Lokalise API.
* Handles URL construction, request initiation, response processing, and error handling.
*/
var ApiRequest = class ApiRequest {
	/**
	* The default base URL for the Lokalise API.
	*/
	static urlRoot = "https://api.lokalise.com/";
	/**
	* The resolved response from the API request.
	*/
	response;
	/**
	* Query and path parameters used to construct the request URL.
	* This object is modified during URL construction, removing parameters used in path segments.
	*/
	params = {};
	/**
	* Constructs a new ApiRequest instance.
	* @param params - Query and/or path parameters.
	*/
	constructor(params) {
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
	static async create(uri, method, body, params, clientData) {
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
	async createPromise(uri, method, body, clientData) {
		const url = this.composeURI(`/${clientData.version}/${uri}`);
		const prefixUrl = clientData.host ?? ApiRequest.urlRoot;
		const options = {
			method,
			headers: await this.buildHeaders(clientData, method, body),
			...method !== "GET" && body ? { body: JSON.stringify(body) } : {}
		};
		const target = new URL(url, prefixUrl);
		const searchParams = new URLSearchParams();
		for (const [key, value] of Object.entries(this.params)) {
			if (value === void 0 || value === null) continue;
			if (clientData.version === "v1" && Array.isArray(value)) for (const item of value) searchParams.append(key, String(item));
			else searchParams.append(key, String(value));
		}
		target.search = searchParams.toString();
		return this.fetchAndHandleResponse(target, options, clientData.requestTimeout, clientData.version);
	}
	/**
	* Executes the fetch request and handles network-level errors.
	* Applies a request timeout if specified.
	* @param target - The fully constructed request URL.
	* @param options - The fetch request options.
	* @param requestTimeout - Optional timeout in milliseconds.
	* @returns A promise resolving to an ApiResponse or rejecting with an ApiError.
	*/
	async fetchAndHandleResponse(target, options, requestTimeout = 0, version = "api2") {
		if (!Number.isSafeInteger(requestTimeout) || requestTimeout < 0 || requestTimeout > 0x7fffffff) throw new ApiError("requestTimeout must be an integer between 0 and 2147483647", 500);
		const signal = requestTimeout > 0 ? AbortSignal.timeout(requestTimeout) : void 0;
		let response;
		let responseText;
		try {
			response = await fetch(target, {
				...options,
				...signal ? { signal } : {}
			});
			responseText = await response.text();
		} catch (err) {
			if (signal?.aborted || err instanceof Error && err.name === "TimeoutError") throw new ApiError(`Request timed out after ${requestTimeout}ms`, 408, { reason: "timeout" }, { cause: err });
			if (err instanceof Error) throw new ApiError(err.message, 500, { reason: "network or fetch error" }, { cause: err });
			throw new ApiError("An unknown error occurred", 500, { reason: String(err) });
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
	processResponse(response, responseText, version = "api2") {
		let responseJSON = null;
		if (responseText.trim().length > 0) try {
			responseJSON = JSON.parse(responseText);
		} catch (error) {
			throw new ApiError(error.message, response.status, {
				statusText: response.statusText,
				reason: "JSON parsing error"
			}, { cause: error });
		}
		if (response.ok) return {
			json: responseJSON,
			headers: response.headers
		};
		if (version === "v1" || version.startsWith("vantage/")) {
			const error = this.getStructuredErrorFromResp(responseJSON, response.status);
			if (error) throw error;
			if (version.startsWith("vantage/")) throw new StructuredApiError("An unknown error occurred", "unknown_error", {
				status: response.status,
				reason: "unexpected response format"
			}, response.status);
		}
		throw this.getErrorFromResp(responseJSON, response.status);
	}
	/**
	* Derives an ApiError instance from the response JSON, which may follow various patterns.
	* @param respJson - The parsed JSON response from the server.
	* @param fallbackStatus - Fallback status from the response.
	* @returns An ApiError representing the server error.
	*/
	getErrorFromResp(respJson, fallbackStatus) {
		if (!respJson || typeof respJson !== "object") return new ApiError("An unknown error occurred", fallbackStatus, { reason: "unexpected response format" });
		const errorObj = respJson;
		if (typeof errorObj.message === "string" && typeof errorObj.statusCode === "number" && typeof errorObj.error === "string") return new ApiError(errorObj.message, errorObj.statusCode, { reason: errorObj.error });
		if (errorObj.error && typeof errorObj.error === "object") {
			const { message = "Unknown error", code = fallbackStatus, details } = errorObj.error;
			return new ApiError(String(message), typeof code === "number" ? code : fallbackStatus, typeof details === "object" && details !== null ? details : { reason: "server error without details" });
		}
		if (typeof errorObj.message === "string" && (typeof errorObj.code === "number" || typeof errorObj.errorCode === "number")) {
			const statusCode = typeof errorObj.code === "number" ? errorObj.code : errorObj.errorCode;
			const rawDetails = errorObj.details;
			const safeDetails = typeof rawDetails === "object" && rawDetails !== null ? rawDetails : { reason: "server error without details" };
			return new ApiError(errorObj.message, statusCode, safeDetails);
		}
		return new ApiError("An unknown error occurred", fallbackStatus, {
			reason: "unhandled error format",
			data: JSON.stringify(respJson)
		});
	}
	/**
	* Builds the request headers, including authentication, compression, and JSON headers as needed.
	* @param clientData - Client configuration and auth data.
	* @param method - The HTTP method.
	* @param body - The request payload.
	* @returns A promise resolving to the constructed Headers.
	*/
	async buildHeaders(clientData, method, body) {
		const userAgent = clientData.userAgent?.trim() || `node-lokalise-api/${await getVersion()}`;
		const headers = new Headers({
			Accept: "application/json",
			"User-Agent": userAgent
		});
		headers.append(clientData.authHeader, clientData.tokenType.length > 0 ? `${clientData.tokenType} ${clientData.token}` : clientData.token);
		if (clientData.enableCompression) headers.append("Accept-Encoding", "gzip,deflate");
		if (method !== "GET" && body) headers.append("Content-Type", "application/json");
		return headers;
	}
	/**
	* Composes the final URI by replacing placeholders of the form `/{!:{paramName}}`
	* with the corresponding parameter values.
	* @param rawUri - The raw URI template.
	* @returns The final composed URI string.
	* @throws Error if a required parameter is missing.
	*/
	composeURI(rawUri) {
		const uri = rawUri.replace(/\{(!?):(\w+)\}/g, this.mapUriParams());
		return uri.endsWith("/") ? uri.slice(0, -1) : uri;
	}
	/**
	* Returns a function that maps URI parameters from placeholders.
	* @returns A function used as a replacement callback in `composeURI`.
	* @throws Error if a required parameter is missing.
	*/
	mapUriParams() {
		return (_substring, isMandatory, paramName) => {
			if (this.params[paramName] != null) {
				const paramValue = String(this.params[paramName]);
				delete this.params[paramName];
				return paramValue;
			}
			if (isMandatory === "!") throw new Error(`Missing required parameter: ${paramName}`);
			return "";
		};
	}
	parseStructuredError(json, status) {
		if (!isRecord(json)) return null;
		if (typeof json.message !== "string" || typeof json.errorCode !== "string") return null;
		const details = isRecord(json.details) ? json.details : void 0;
		return new StructuredApiError(json.message, json.errorCode, details, status);
	}
	getStructuredErrorFromResp(respJson, status) {
		if (!isRecord(respJson)) return null;
		if (Array.isArray(respJson.errors)) {
			const errors = respJson.errors.map((error) => this.parseStructuredError(error, status)).filter((error) => error !== null);
			if (errors.length > 0) return new AggregateError(errors, `API returned ${errors.length} error(s)`);
		}
		return this.parseStructuredError(respJson, status);
	}
};

// src/models/paginated_result.ts
var PaginatedResult = class {
	totalResults;
	totalPages;
	resultsPerPage;
	currentPage;
	responseTooBig;
	items;
	constructor(items, headers) {
		this.totalResults = this.safeParseInt(headers.get("x-pagination-total-count"));
		this.totalPages = this.safeParseInt(headers.get("x-pagination-page-count"));
		this.resultsPerPage = this.safeParseInt(headers.get("x-pagination-limit"));
		this.currentPage = this.safeParseInt(headers.get("x-pagination-page"));
		this.responseTooBig = headers.has("x-response-too-big");
		this.items = items;
	}
	hasNextPage() {
		return this.currentPage > 0 && this.currentPage < this.totalPages;
	}
	hasPrevPage() {
		return this.currentPage > 1;
	}
	isLastPage() {
		return !this.hasNextPage();
	}
	isFirstPage() {
		return !this.hasPrevPage();
	}
	nextPage() {
		if (this.isLastPage()) return this.currentPage;
		return this.currentPage + 1;
	}
	prevPage() {
		if (this.isFirstPage()) return this.currentPage;
		return this.currentPage - 1;
	}
	safeParseInt(str) {
		if (!str || Number.isNaN(Number(str))) return 0;
		return Number.parseInt(str, 10);
	}
};

// src/models/cursor_paginated_result.ts
var CursorPaginatedResult = class extends PaginatedResult {
	nextCursor;
	constructor(items, headers) {
		super(items, headers);
		this.nextCursor = headers.get("x-pagination-next-cursor");
	}
	hasNextCursor() {
		return this.nextCursor !== null;
	}
};

// src/collections/base_collection.ts
/**
* An abstract base class that provides generic CRUD (Create, Read, Update, Delete) operations
* and handling for pagination, cursor pagination, and bulk operations. Other "collection" classes
* should extend this class and provide specific implementations for resource endpoints.
*
* Expected usage:
* - Subclasses define `rootElementName` and/or `rootElementNameSingular` to indicate the JSON fields
*   that contain the desired data.
* - `elementClass` and optionally `secondaryElementClass` should be overridden to map raw JSON
*   objects to strongly typed model instances.
* - `endpoint` and `prefixURI` should be set as static properties in subclasses to specify resource paths.
*/
var BaseCollection = class {
	/**
	* Client data containing authentication and configuration details.
	* Provided by a `BaseClient` or similar client instance.
	*/
	clientData;
	/**
	* Static endpoint property that subclasses can define to indicate the API endpoint
	* for this collection. If not set, ensure `prefixURI` or `uri` parameters are passed.
	*/
	static endpoint;
	/**
	* Static prefixURI property that subclasses can define to indicate a base path.
	* If `uri` is not passed explicitly, this prefix is used to construct the request URL.
	*/
	static prefixURI;
	/**
	* Constructs a new BaseCollection instance.
	* @param clientData - Client data for making authenticated requests.
	*/
	constructor(clientData) {
		this.clientData = clientData;
	}
	/**
	* Getter that must be overridden by subclasses to return the root element name
	* for array-based JSON responses.
	* @throws Error if not defined by the subclass.
	*/
	get rootElementName() {
		throw new Error("rootElementName is not defined. Subclasses must override `rootElementName`.");
	}
	/**
	* Getter that may be overridden by subclasses to return the root element name
	* for single-item JSON responses.
	* @throws Error if not defined by the subclass.
	*/
	get rootElementNameSingular() {
		throw new Error("rootElementNameSingular is not defined. Subclasses must override `rootElementNameSingular`.");
	}
	/**
	* Getter that may be overridden by subclasses if a secondary model type is returned.
	* By default, this throws an error. If needed, override it in the subclass.
	*/
	get secondaryElementClass() {
		throw new Error("Secondary elements are not supported by this collection. Override `secondaryElementClass` if needed.");
	}
	/**
	* Getter that must be overridden if `secondaryElementClass` is used.
	* Returns the JSON property name for the secondary element.
	* @throws Error if not defined by the subclass that uses secondary elements.
	*/
	get secondaryElementNameSingular() {
		throw new Error("secondaryElementNameSingular is not defined. Subclasses must override this if secondary elements are used.");
	}
	/**
	* Perform a GET request that expects a list of items.
	* @param params Optional query or request parameters.
	* @returns A promise resolving to either a paginated result or an array of ElementType.
	*/
	doList(params) {
		return this.createPromise("GET", params, this.populateArrayFromJson, null);
	}
	/**
	* Perform a GET request that expects a cursor-paginated list of items.
	* @param params Optional query or request parameters.
	* @returns A promise resolving to a CursorPaginatedResult of ElementType.
	*/
	doListCursor(params) {
		return this.createPromise("GET", params, this.populateArrayFromJsonCursor, null);
	}
	/**
	* Perform a GET request to retrieve a single item by its ID.
	* @param id The ID of the item to retrieve.
	* @param params Optional query or request parameters.
	* @returns A promise resolving to a single ElementType instance.
	*/
	doGet(id, params = {}) {
		return this.createPromise("GET", {
			...params,
			id
		}, this.populateObjectFromJsonRoot, null);
	}
	/**
	* Perform a DELETE request to remove a single item by its ID.
	* @param id The ID of the item to delete.
	* @param params Optional query or request parameters.
	* @returns A promise resolving to JSON representing the deletion result.
	*/
	doDelete(id, params = {}) {
		return this.createPromise("DELETE", {
			...params,
			id
		}, this.returnBareJSON, null);
	}
	/**
	* Perform a POST request to create a new resource.
	* @param body The object or array of objects to send in the request body.
	* @param params Optional query or request parameters.
	* @param resolveFn Optional custom resolve handler to parse the response.
	* @returns A promise resolving to an ElementType or SecondaryType instance.
	*/
	doCreate(body, params = {}, resolveFn = this.populateObjectFromJson) {
		return this.createPromise("POST", params, resolveFn, body);
	}
	/**
	* Perform a POST request to create multiple resources at once.
	* @param body The object or array of objects to send in the request body.
	* @param params Optional query or request parameters.
	* @param resolveFn Optional custom resolve handler to parse the response array.
	* @returns A promise resolving to an array of ElementType.
	*/
	doCreateArray(body, params, resolveFn = this.populateArray) {
		return this.createPromise("POST", params, resolveFn, body);
	}
	/**
	* Perform an UPDATE (PUT/PATCH) request to modify an existing resource by its ID.
	* @param id The ID of the item to update.
	* @param body The updated fields to send in the request body.
	* @param params Optional query or request parameters.
	* @param resolveFn Optional custom resolve handler to parse the response object.
	* @param method The HTTP method to use, typically PUT or PATCH.
	* @returns A promise resolving to the updated ElementType instance.
	*/
	doUpdate(id, body, params, resolveFn = this.populateObjectFromJsonRoot, method = "PUT") {
		return this.createPromise(method, {
			...params,
			id
		}, resolveFn, body);
	}
	/**
	* Parse a JSON response that contains a single item under a known root element name.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	* @returns The parsed ElementType instance.
	* @throws Error if the expected root element name is missing.
	*/
	populateObjectFromJsonRoot(json, headers) {
		let jsonData = json;
		const rootElementName = this.rootElementNameSingular;
		if (rootElementName) {
			const picked = jsonData[rootElementName];
			if (!isRecord(picked)) throw new Error(`Missing property '${rootElementName}' in JSON object`);
			jsonData = picked;
		}
		return this.populateObjectFromJson(jsonData, headers);
	}
	/**
	* Parse a JSON response that contains a secondary item under a known secondary root element name.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	* @returns The parsed SecondaryType instance.
	* @throws Error if the expected secondary element name is missing.
	*/
	populateSecondaryObjectFromJsonRoot(json, headers) {
		const root = this.secondaryElementNameSingular;
		const itemJson = json[root];
		if (!isRecord(itemJson)) throw new Error(`Missing expected secondary property '${root}' in JSON response.`);
		return this.populateObjectFromJson(itemJson, headers, true);
	}
	/**
	* Parse a JSON response that contains a secondary item.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	* @returns The parsed SecondaryType instance.
	*/
	populateSecondaryObjectFromJson(json, headers) {
		return this.populateObjectFromJson(json, headers, true);
	}
	/**
	* Parse a JSON response that contains an array of items along with bulk result details.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	* @returns A BulkResult object containing items and potential errors.
	* @throws Error if the expected root element is missing or not an array.
	*/
	populateArrayFromJsonBulk(json, headers) {
		const root = this.rootElementName;
		const jsonArray = json[root];
		if (!Array.isArray(jsonArray)) throw new Error(`Expected an array under '${root}' but received: ${typeof jsonArray}`);
		const items = jsonArray.map((obj, index) => {
			if (!isRecord(obj)) throw new Error(`Expected item at index ${index} in '${root}' to be an object`);
			return this.populateObjectFromJson(obj, headers);
		});
		return {
			errors: Array.isArray(json.errors) ? json.errors : [],
			items
		};
	}
	/**
	* Parse a JSON response that contains an array of items.
	* If pagination headers are detected, returns a PaginatedResult.
	* Otherwise, returns a plain array of ElementType.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	*/
	populateArrayFromJson(json, headers) {
		const array = this.populateArray(json, headers);
		return this.isPaginated(headers) ? new PaginatedResult(array, headers) : array;
	}
	/**
	* Parse a JSON response that contains an array of items.
	* This method returns a plain array and does not consider pagination.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	*/
	populateArray(json, headers) {
		const root = this.rootElementName;
		const jsonArray = json[root];
		if (!Array.isArray(jsonArray)) throw new Error(`Expected an array under '${root}' but received: ${typeof jsonArray}`);
		return jsonArray.map((obj, index) => {
			if (!isRecord(obj)) throw new Error(`Expected item at index ${index} in '${root}' to be an object`);
			return this.populateObjectFromJson(obj, headers);
		});
	}
	/**
	* Parse a JSON response that contains a cursor-paginated array of items.
	* @param json The raw JSON object returned by the API.
	* @param headers The response headers.
	*/
	populateArrayFromJsonCursor(json, headers) {
		const root = this.rootElementName;
		const jsonArray = json[root];
		if (!Array.isArray(jsonArray)) throw new Error(`Expected an array under '${root}' for cursor pagination but received: ${typeof jsonArray}`);
		const items = jsonArray.map((obj, index) => {
			if (!isRecord(obj)) throw new Error(`Expected item at index ${index} in '${root}' to be an object`);
			return this.populateObjectFromJson(obj, headers);
		});
		return new CursorPaginatedResult(items, headers);
	}
	/**
	* Parse a JSON object into either an ElementType or a SecondaryType instance.
	* @param json The raw JSON object returned by the API.
	* @param _headers The response headers (if needed).
	* @param secondary If true, use the secondaryElementClass instead of elementClass.
	*/
	populateObjectFromJson(json, _headers = new Headers(), secondary = false) {
		return new (secondary ? this.secondaryElementClass : this.elementClass)(json);
	}
	/**
	* Return the raw JSON as-is.
	* @param json The raw JSON object or array returned by the API.
	* @param _headers The response headers (if needed).
	*/
	returnBareJSON(json, _headers) {
		return json;
	}
	/**
	* Convert a single object into an array if it's not already an array.
	* @param raw_body The raw request body.
	*/
	objToArray(raw_body) {
		return Array.isArray(raw_body) ? raw_body : [raw_body];
	}
	/**
	* Create a Promise that sends an HTTP request and resolves with a parsed response.
	* @param method The HTTP method (GET, POST, PUT, DELETE, etc.).
	* @param params Query or request parameters.
	* @param resolveFn A function to resolve and parse the JSON response.
	* @param body The request body, if applicable.
	* @param uri An explicit URI to use for the request. If not provided, prefixURI is used.
	*/
	async createPromise(method, params, resolveFn, body, uri = null) {
		const request = await this.prepareRequest(method, body, params, uri);
		if (request.response.json === null) throw new Error("Expected JSON response body, but received no content.");
		return resolveFn.call(this, request.response.json, request.response.headers);
	}
	async createNoContentPromise(method, params, body, uri = null) {
		await this.prepareRequest(method, body, params, uri);
	}
	/**
	* Prepare the API request by creating a new ApiRequest instance using the static async factory method.
	* @param method The HTTP method.
	* @param body The request body.
	* @param params The request parameters.
	* @param uri An explicit URI for the request or null.
	*/
	async prepareRequest(method, body, params, uri) {
		return await ApiRequest.create(this.getUri(uri), method, body, params, this.clientData);
	}
	/**
	* Determine the URI for the request. If uri is not provided, use prefixURI.
	* @param uri An explicit URI or null.
	* @throws Error if no URI or prefixURI is provided.
	*/
	getUri(uri) {
		const childClass = this.constructor;
		const resolvedUri = uri ?? childClass.prefixURI;
		if (!resolvedUri) throw new Error("No URI or prefixURI provided. Ensure the subclass defines a static prefixURI or pass a URI explicitly.");
		return resolvedUri;
	}
	isResponseTooBig(headers) {
		return headers.has("x-response-too-big");
	}
	/**
	* Determine if the response headers indicate pagination.
	* @param headers The response headers.
	*/
	isPaginated(headers) {
		return headers.has("x-pagination-total-count") && headers.has("x-pagination-page");
	}
};

// src/collections/branches.ts
var Branches = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/branches/{:id}";
	get elementClass() {
		return Branch;
	}
	get rootElementName() {
		return "branches";
	}
	get rootElementNameSingular() {
		return "branch";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(branch_params, request_params) {
		return this.doCreate(branch_params, request_params, this.populateObjectFromJsonRoot);
	}
	get(branch_id, request_params) {
		return this.doGet(branch_id, request_params);
	}
	update(branch_id, branch_params, request_params) {
		return this.doUpdate(branch_id, branch_params, request_params);
	}
	delete(branch_id, request_params) {
		return this.doDelete(branch_id, request_params);
	}
	merge(branch_id, request_params, body = {}) {
		const params = {
			...request_params,
			id: branch_id
		};
		return this.createPromise("POST", params, this.returnBareJSON, body, "projects/{!:project_id}/branches/{:id}/merge");
	}
};

// src/models/comment.ts
var Comment = class extends BaseModel {};

// src/collections/comments.ts
var Comments = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/keys/{!:key_id}/comments/{:id}";
	get elementClass() {
		return Comment;
	}
	get rootElementName() {
		return "comments";
	}
	get rootElementNameSingular() {
		return "comment";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(comment_params, request_params) {
		const body = { comments: this.objToArray(comment_params) };
		return this.doCreateArray(body, request_params);
	}
	get(comment_id, request_params) {
		return this.doGet(comment_id, request_params);
	}
	delete(comment_id, request_params) {
		return this.doDelete(comment_id, request_params);
	}
	list_project_comments(params) {
		return this.createPromise("GET", params, this.populateArrayFromJson, null, "projects/{!:project_id}/comments");
	}
};

// src/models/contributor.ts
var Contributor = class extends BaseModel {};

// src/collections/contributors.ts
var Contributors = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/contributors/{:id}";
	get elementClass() {
		return Contributor;
	}
	get rootElementName() {
		return "contributors";
	}
	get rootElementNameSingular() {
		return "contributor";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(contributor_params, request_params) {
		const body = { contributors: this.objToArray(contributor_params) };
		return this.doCreateArray(body, request_params);
	}
	get(contributor_id, request_params) {
		return this.doGet(contributor_id, request_params);
	}
	me(request_params) {
		return this.doGet("me", request_params);
	}
	update(contributor_id, contributor_params, request_params) {
		return this.doUpdate(contributor_id, contributor_params, request_params);
	}
	delete(contributor_id, request_params) {
		return this.doDelete(contributor_id, request_params);
	}
};

// src/models/file.ts
var File = class extends BaseModel {};

// src/models/queued_process.ts
var QueuedProcess = class extends BaseModel {};

// src/utils/logger.ts
/**
* Emits a warning to the console unless `silent` is true.
*
* @param silent - If true, suppresses the log output.
* @param args - The items to log, passed to `console.warn`.
*/
function warn(silent, ...args) {
	if (silent) return;
	console.warn(...args);
}

// src/collections/files.ts
var Files = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/files/{:id}";
	get elementClass() {
		return File;
	}
	get rootElementName() {
		return "files";
	}
	get secondaryElementClass() {
		return QueuedProcess;
	}
	get secondaryElementNameSingular() {
		return "process";
	}
	returnBareJSON(json, headers) {
		if (this.isResponseTooBig(headers)) warn(this.clientData.silent, "\x1B[33m\x1B[1mWarning:\x1B[0m Project too big for sync export. Please use our async export lokaliseApi.files().async_download() method.");
		return {
			...super.returnBareJSON(json, headers),
			responseTooBig: this.isResponseTooBig(headers)
		};
	}
	list(request_params) {
		return this.doList(request_params);
	}
	upload(project_id, upload) {
		return this.createPromise("POST", { project_id }, this.populateSecondaryObjectFromJsonRoot, upload, "projects/{!:project_id}/files/upload");
	}
	uploadFromFss(project_id, upload) {
		return this.createPromise("POST", { project_id }, this.populateSecondaryObjectFromJsonRoot, upload, "projects/{!:project_id}/files/upload-from-fss");
	}
	download(project_id, download) {
		return this.createPromise("POST", { project_id }, this.returnBareJSON, download, "projects/{!:project_id}/files/download");
	}
	async_download(project_id, download) {
		return this.createPromise("POST", { project_id }, this.populateSecondaryObjectFromJson, download, "projects/{!:project_id}/files/async-download");
	}
	delete(file_id, request_params) {
		return this.doDelete(file_id, request_params);
	}
};

// src/models/glossary_term.ts
var GlossaryTerm = class extends BaseModel {};

// src/collections/glossary_terms.ts
var GlossaryTerms = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/glossary-terms/{:id}";
	get elementClass() {
		return GlossaryTerm;
	}
	get rootElementName() {
		return "data";
	}
	get rootElementNameSingular() {
		return "data";
	}
	get(term_id, request_params) {
		return this.doGet(term_id, request_params);
	}
	list(request_params) {
		return this.doListCursor(request_params);
	}
	create(term_params, request_params) {
		return this.createPromise("POST", request_params, this.populateArrayFromJsonBulk, term_params);
	}
	update(term_params, request_params) {
		return this.createPromise("PUT", request_params, this.populateArrayFromJsonBulk, term_params, "projects/{!:project_id}/glossary-terms");
	}
	delete(term_ids, request_params) {
		const keys = { terms: term_ids };
		return this.createPromise("DELETE", request_params, this.populateFromBulkDelete, keys, "projects/{!:project_id}/glossary-terms");
	}
	populateFromBulkDelete(json, _headers) {
		return json.data;
	}
};

// src/models/jwt.ts
var Jwt$1 = class extends BaseModel {};

// src/collections/jwt.ts
var Jwt = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/tokens";
	get elementClass() {
		return Jwt$1;
	}
	create(project_id, body = { service: "ota" }) {
		const request_params = { project_id };
		return this.doCreate(body, request_params, this.populateObjectFromJson);
	}
};

// src/models/key.ts
var Key = class extends BaseModel {};

// src/collections/keys.ts
var Keys = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/keys/{:id}";
	get elementClass() {
		return Key;
	}
	get rootElementName() {
		return "keys";
	}
	get rootElementNameSingular() {
		return "key";
	}
	list(request_params) {
		return this.doListCursor(request_params);
	}
	create(key_params, request_params) {
		return this.createPromise("POST", request_params, this.populateArrayFromJsonBulk, key_params);
	}
	get(key_id, request_params) {
		return this.doGet(key_id, request_params);
	}
	update(key_id, key_params, request_params) {
		return this.doUpdate(key_id, key_params, request_params);
	}
	delete(key_id, request_params) {
		return this.doDelete(key_id, request_params);
	}
	bulk_update(key_params, request_params) {
		return this.createPromise("PUT", request_params, this.populateArrayFromJsonBulk, key_params, "projects/{!:project_id}/keys");
	}
	bulk_delete(key_ids, request_params) {
		const keys = { keys: key_ids };
		return this.createPromise("DELETE", request_params, this.returnBareJSON, keys, "projects/{!:project_id}/keys");
	}
};

// src/models/language.ts
var Language = class extends BaseModel {};

// src/collections/languages.ts
var Languages = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/languages/{:id}";
	get elementClass() {
		return Language;
	}
	get rootElementName() {
		return "languages";
	}
	get rootElementNameSingular() {
		return "language";
	}
	system_languages(params = {}) {
		return this.createPromise("GET", params, this.populateArrayFromJson, null, "system/languages");
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(raw_body, request_params) {
		const body = { languages: this.objToArray(raw_body) };
		return this.createPromise("POST", request_params, this.populateArrayFromJsonBulk, body);
	}
	get(lang_id, request_params) {
		return this.doGet(lang_id, request_params);
	}
	update(lang_id, lang_params, request_params) {
		return this.doUpdate(lang_id, lang_params, request_params);
	}
	delete(lang_id, request_params) {
		return super.doDelete(lang_id, request_params);
	}
};

// src/models/order.ts
var Order = class extends BaseModel {};

// src/collections/orders.ts
var Orders = class extends BaseCollection {
	static prefixURI = "teams/{!:team_id}/orders/{:id}";
	get elementClass() {
		return Order;
	}
	get rootElementName() {
		return "orders";
	}
	get rootElementNameSingular() {
		return null;
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(order_params, request_params) {
		return this.doCreate(order_params, request_params, this.populateObjectFromJsonRoot);
	}
	get(order_id, request_params) {
		return this.doGet(order_id, request_params);
	}
};

// src/models/payment_card.ts
var PaymentCard = class extends BaseModel {};

// src/collections/payment_cards.ts
var PaymentCards = class extends BaseCollection {
	static prefixURI = "payment_cards/{:id}";
	get elementClass() {
		return PaymentCard;
	}
	get rootElementName() {
		return "payment_cards";
	}
	get rootElementNameSingular() {
		return "payment_card";
	}
	list(request_params = {}) {
		return this.doList(request_params);
	}
	create(card_params) {
		return this.doCreate(card_params);
	}
	get(card_id) {
		return this.doGet(card_id);
	}
	delete(card_id) {
		return this.doDelete(card_id);
	}
};

// src/models/permission_template.ts
var PermissionTemplate = class extends BaseModel {};

// src/collections/permission_templates.ts
var PermissionTemplates = class extends BaseCollection {
	static prefixURI = "teams/{!:team_id}/roles";
	get elementClass() {
		return PermissionTemplate;
	}
	get rootElementName() {
		return "roles";
	}
	list(request_params) {
		return this.doList(request_params);
	}
};

// src/models/project.ts
var Project = class extends BaseModel {};

// src/collections/projects.ts
var Projects = class extends BaseCollection {
	static prefixURI = "projects/{:id}";
	get elementClass() {
		return Project;
	}
	get rootElementName() {
		return "projects";
	}
	get rootElementNameSingular() {
		return null;
	}
	list(request_params = {}) {
		return this.doList(request_params);
	}
	create(project_params) {
		return this.doCreate(project_params);
	}
	get(project_id) {
		return this.doGet(project_id);
	}
	update(project_id, project_params) {
		return this.doUpdate(project_id, project_params, {}, this.populateObjectFromJson);
	}
	delete(project_id) {
		return this.doDelete(project_id);
	}
	empty(project_id) {
		return this.createPromise("PUT", { project_id }, this.returnBareJSON, null, "projects/{!:project_id}/empty");
	}
};

// src/collections/queued_processes.ts
var QueuedProcesses = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/processes/{:id}";
	get elementClass() {
		return QueuedProcess;
	}
	get rootElementName() {
		return "processes";
	}
	get rootElementNameSingular() {
		return "process";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	get(process_id, request_params) {
		return this.doGet(process_id, request_params);
	}
};

// src/models/screenshot.ts
var Screenshot = class extends BaseModel {};

// src/collections/screenshots.ts
var Screenshots = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/screenshots/{:id}";
	get elementClass() {
		return Screenshot;
	}
	get rootElementName() {
		return "screenshots";
	}
	get rootElementNameSingular() {
		return "screenshot";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(raw_body, request_params) {
		const body = { screenshots: this.objToArray(raw_body) };
		return this.createPromise("POST", request_params, this.populateArrayFromJsonBulk, body);
	}
	get(screnshot_id, request_params) {
		return this.doGet(screnshot_id, request_params);
	}
	update(screenshot_id, screenshot_params, request_params) {
		return this.doUpdate(screenshot_id, screenshot_params, request_params);
	}
	delete(screenshot_id, request_params) {
		return this.doDelete(screenshot_id, request_params);
	}
};

// src/models/segment.ts
var Segment = class extends BaseModel {};

// src/collections/segments.ts
var Segments = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/keys/{!:key_id}/segments/{!:language_iso}/{:id}";
	get elementClass() {
		return Segment;
	}
	get rootElementName() {
		return "segments";
	}
	get rootElementNameSingular() {
		return "segment";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	get(segment_number, request_params) {
		return this.doGet(segment_number, request_params);
	}
	update(segment_number, segment_params, request_params) {
		return this.doUpdate(segment_number, segment_params, request_params);
	}
};

// src/models/snapshot.ts
var Snapshot = class extends BaseModel {};

// src/collections/snapshots.ts
var Snapshots = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/snapshots/{:id}";
	get elementClass() {
		return Snapshot;
	}
	get rootElementName() {
		return "snapshots";
	}
	get rootElementNameSingular() {
		return "snapshot";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(snapshot_params, request_params) {
		return this.doCreate(snapshot_params, request_params, this.populateObjectFromJsonRoot);
	}
	restore(snapshot_id, request_params) {
		const params = {
			...request_params,
			id: snapshot_id
		};
		return this.createPromise("POST", params, this.returnBareJSON, {});
	}
	delete(snapshot_id, request_params) {
		return this.doDelete(snapshot_id, request_params);
	}
};

// src/models/task.ts
var Task = class extends BaseModel {};

// src/collections/tasks.ts
var Tasks = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/tasks/{:id}";
	get elementClass() {
		return Task;
	}
	get rootElementName() {
		return "tasks";
	}
	get rootElementNameSingular() {
		return "task";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(task_params, request_params) {
		return this.doCreate(task_params, request_params, this.populateObjectFromJsonRoot);
	}
	get(task_id, request_params) {
		return this.doGet(task_id, request_params);
	}
	update(task_id, task_params, request_params) {
		return this.doUpdate(task_id, task_params, request_params);
	}
	delete(task_id, request_params) {
		return this.doDelete(task_id, request_params);
	}
};

// src/models/team_user_billing_details.ts
var TeamUserBillingDetails$1 = class extends BaseModel {};

// src/collections/team_user_billing_details.ts
var TeamUserBillingDetails = class extends BaseCollection {
	static prefixURI = "teams/{!:team_id}/billing_details";
	get elementClass() {
		return TeamUserBillingDetails$1;
	}
	get(team_id) {
		const params = { team_id };
		return this.createPromise("GET", params, this.populateObjectFromJson, null);
	}
	create(billing_details_params, request_params) {
		return this.doCreate(billing_details_params, request_params);
	}
	update(team_id, billing_details_params) {
		const params = { team_id };
		return this.createPromise("PUT", params, this.populateObjectFromJson, billing_details_params);
	}
};

// src/models/team_user.ts
var TeamUser = class extends BaseModel {};

// src/collections/team_users.ts
var TeamUsers = class extends BaseCollection {
	static prefixURI = "teams/{!:team_id}/users/{:id}";
	get elementClass() {
		return TeamUser;
	}
	get rootElementName() {
		return "team_users";
	}
	get rootElementNameSingular() {
		return "team_user";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	get(team_user_id, request_params) {
		return this.doGet(team_user_id, request_params);
	}
	update(team_user_id, team_user_params, request_params) {
		return this.doUpdate(team_user_id, team_user_params, request_params);
	}
	delete(team_user_id, request_params) {
		return this.doDelete(team_user_id, request_params);
	}
};

// src/models/team.ts
var Team = class extends BaseModel {};

// src/collections/teams.ts
var Teams = class extends BaseCollection {
	static prefixURI = "teams/{:id}";
	get elementClass() {
		return Team;
	}
	get rootElementName() {
		return "teams";
	}
	get rootElementNameSingular() {
		return "team";
	}
	list(request_params = {}) {
		return this.doList(request_params);
	}
	get(id) {
		return this.doGet(id);
	}
};

// src/models/translation_memory.ts
var TranslationMemory = class extends BaseModel {};

// src/collections/translation_memories.ts
var TranslationMemories = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/translation-memories";
	get elementClass() {
		return TranslationMemory;
	}
	get rootElementName() {
		return "translation_memories";
	}
	list(request_params) {
		return this.doList(request_params);
	}
};

// src/models/translation_provider.ts
var TranslationProvider = class extends BaseModel {};

// src/collections/translation_providers.ts
var TranslationProviders = class extends BaseCollection {
	static prefixURI = "teams/{!:team_id}/translation_providers/{:id}";
	get elementClass() {
		return TranslationProvider;
	}
	get rootElementName() {
		return "translation_providers";
	}
	get rootElementNameSingular() {
		return null;
	}
	list(request_params) {
		return this.doList(request_params);
	}
	get(provider_id, request_params) {
		return this.doGet(provider_id, request_params);
	}
};

// src/models/translation_status.ts
var TranslationStatus = class extends BaseModel {};

// src/collections/translation_statuses.ts
var TranslationStatuses = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/custom_translation_statuses/{:id}";
	get elementClass() {
		return TranslationStatus;
	}
	get rootElementName() {
		return "custom_translation_statuses";
	}
	get rootElementNameSingular() {
		return "custom_translation_status";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(translation_status_params, request_params) {
		return this.doCreate(translation_status_params, request_params, this.populateObjectFromJsonRoot);
	}
	get(translation_status_id, request_params) {
		return this.doGet(translation_status_id, request_params);
	}
	update(translation_status_id, translation_status_params, request_params) {
		return this.doUpdate(translation_status_id, translation_status_params, request_params);
	}
	delete(translation_status_id, request_params) {
		return this.doDelete(translation_status_id, request_params);
	}
	available_colors(request_params) {
		return this.createPromise("GET", request_params, this.returnBareJSON, {}, "projects/{!:project_id}/custom_translation_statuses/colors");
	}
};

// src/models/translation.ts
var Translation = class extends BaseModel {};

// src/collections/translations.ts
var Translations = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/translations/{:id}";
	get elementClass() {
		return Translation;
	}
	get rootElementName() {
		return "translations";
	}
	get rootElementNameSingular() {
		return "translation";
	}
	list(request_params) {
		return this.doListCursor(request_params);
	}
	get(translation_id, request_params) {
		return this.doGet(translation_id, request_params);
	}
	update(translation_id, translation_params, request_params) {
		return this.doUpdate(translation_id, translation_params, request_params);
	}
};

// src/models/user_group.ts
var UserGroup = class extends BaseModel {};

// src/collections/user_groups.ts
var UserGroups = class extends BaseCollection {
	static prefixURI = "teams/{!:team_id}/groups/{:id}";
	get elementClass() {
		return UserGroup;
	}
	get rootElementName() {
		return "user_groups";
	}
	get rootElementNameSingular() {
		return null;
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(user_group_params, request_params) {
		return this.doCreate(user_group_params, request_params, this.populateGroupFromJsonRoot);
	}
	get(user_group_id, request_params) {
		return this.doGet(user_group_id, request_params);
	}
	update(user_group_id, user_group_params, request_params) {
		return this.doUpdate(user_group_id, user_group_params, request_params, this.populateGroupFromJsonRoot);
	}
	delete(user_group_id, request_params) {
		return this.doDelete(user_group_id, request_params);
	}
	add_members_to_group(team_id, group_id, user_ids) {
		const params = {
			team_id,
			group_id
		};
		const body = { users: user_ids };
		return this.createPromise("PUT", params, this.populateGroupFromJsonRoot, body, "teams/{!:team_id}/groups/{!:group_id}/members/add");
	}
	remove_members_from_group(team_id, group_id, user_ids) {
		const params = {
			team_id,
			group_id
		};
		const body = { users: user_ids };
		return this.createPromise("PUT", params, this.populateGroupFromJsonRoot, body, "teams/{!:team_id}/groups/{!:group_id}/members/remove");
	}
	add_projects_to_group(team_id, group_id, project_ids) {
		const params = {
			team_id,
			group_id
		};
		const body = { projects: project_ids };
		return this.createPromise("PUT", params, this.populateGroupFromJsonRoot, body, "teams/{!:team_id}/groups/{!:group_id}/projects/add");
	}
	remove_projects_from_group(team_id, group_id, project_ids) {
		const params = {
			team_id,
			group_id
		};
		const body = { projects: project_ids };
		return this.createPromise("PUT", params, this.populateGroupFromJsonRoot, body, "teams/{!:team_id}/groups/{!:group_id}/projects/remove");
	}
	populateGroupFromJsonRoot(json, headers) {
		const formatted_json = json.group;
		return this.populateObjectFromJson(formatted_json, headers);
	}
};

// src/models/v1/audit_event.ts
var AuditEventV1 = class {
	class_uid;
	class_name;
	category_uid;
	category_name;
	activity_id;
	activity_name;
	type_uid;
	type_name;
	severity_id;
	severity;
	status_id;
	status;
	time;
	metadata;
	actor;
	src_endpoint;
	http_request;
	enrichments;
	unmapped;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/models/v1/cursor_paginated_result.ts
var CursorPaginatedResultV1 = class {
	next_cursor;
	has_more;
	items;
	constructor(response) {
		this.items = response.data;
		this.next_cursor = response.next_cursor;
		this.has_more = response.has_more;
	}
};

// src/collections/base_collection_v1.ts
var BaseCollectionV1 = class extends BaseCollection {
	doListCursorV1(params) {
		return this.createPromise("GET", params, this.populateArrayFromJsonCursorV1, null);
	}
	populateArrayFromJsonCursorV1(json, headers) {
		const data = json.data;
		if (!Array.isArray(data)) throw new Error(`Expected 'data' to be an array for cursor pagination but received: ${typeof data}`);
		const nextCursor = typeof json.next_cursor === "string" ? json.next_cursor : null;
		const hasMore = typeof json.has_more === "boolean" ? json.has_more : false;
		const items = data.map((obj, index) => {
			if (!isRecord(obj)) throw new Error(`Expected item at index ${index} in 'data' to be an object`);
			return this.populateObjectFromJson(obj, headers);
		});
		return new CursorPaginatedResultV1({
			data: items,
			next_cursor: nextCursor,
			has_more: hasMore
		});
	}
};

// src/collections/v1/audit_logs.ts
var AuditLogs = class extends BaseCollectionV1 {
	static prefixURI = "audit-logs";
	get elementClass() {
		return AuditEventV1;
	}
	list(request_params = {}) {
		return this.doListCursorV1(request_params);
	}
};

// src/models/v1/workflow_run.ts
var WorkflowRun = class extends BaseModel {};

// src/models/v1/workflow_run_details.ts
var WorkflowRunDetails = class extends WorkflowRun {};

// src/models/v1/workflow_run_started.ts
var WorkflowRunStarted = class extends BaseModel {};

// src/models/vantage/cursor_paginated_result.ts
var CursorPaginatedResultVantage = class {
	count;
	cursor;
	hasMore;
	items;
	constructor(response) {
		this.items = response.data;
		this.count = response.meta.count;
		this.cursor = response.meta.cursor;
		this.hasMore = response.meta.hasMore;
	}
};

// src/collections/base_collection_vantage.ts
var BaseCollectionVantage = class extends BaseCollection {
	get rootElementName() {
		return "data";
	}
	get rootElementNameSingular() {
		return "data";
	}
	doListCursorVantage(params) {
		return this.createPromise("GET", params, this.populateArrayFromJsonCursorVantage, null);
	}
	populateArrayFromJsonCursorVantage(json, headers) {
		const data = json.data;
		if (!Array.isArray(data)) throw new Error(`Expected 'data' to be an array for cursor pagination but received: ${typeof data}`);
		const meta = json.meta;
		if (!isRecord(meta)) throw new Error(`Expected 'meta' to be an object for Vantage cursor pagination but received: ${typeof meta}`);
		const count = typeof meta.count === "number" ? meta.count : 0;
		const cursor = typeof meta.cursor === "string" ? meta.cursor : null;
		const hasMore = typeof meta.hasMore === "boolean" ? meta.hasMore : false;
		const items = data.map((obj, index) => {
			if (!isRecord(obj)) throw new Error(`Expected item at index ${index} in 'data' to be an object`);
			return this.populateObjectFromJson(obj, headers);
		});
		return new CursorPaginatedResultVantage({
			data: items,
			meta: {
				count,
				cursor,
				hasMore
			}
		});
	}
	doGetVantage(params, uri = null) {
		return this.createPromise("GET", params, this.populateObjectFromJsonRoot, null, uri);
	}
	doListArrayVantage(params) {
		return this.createPromise("GET", params, this.populateArray, null);
	}
};

// src/collections/v1/workflow_runs.ts
var WorkflowRuns = class extends BaseCollectionVantage {
	static prefixURI = "teams/{!:team_id}/projects/{!:project_id}/workflow-runs/{:id}";
	get elementClass() {
		return WorkflowRun;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
	get(run_id, request_params) {
		return this.createPromise("GET", {
			...request_params,
			id: run_id
		}, (json) => this.populateWithMeta(json, WorkflowRunDetails), null);
	}
	start(workflow_id, request_params, body = {}) {
		return this.createPromise("POST", {
			...request_params,
			workflow_id
		}, (json) => this.populateWithMeta(json, WorkflowRunStarted), body, "teams/{!:team_id}/projects/{!:project_id}/workflows/{!:workflow_id}/actions/run");
	}
	populateWithMeta(json, model) {
		const { data, meta } = json;
		if (!isRecord(data)) throw new Error(`Expected 'data' to be an object for a workflow run but received: ${typeof data}`);
		if (!isRecord(meta)) throw new Error(`Expected 'meta' to be an object for a workflow run but received: ${typeof meta}`);
		return new model({
			...data,
			meta
		});
	}
};

// src/models/v1/workflow.ts
var Workflow = class extends BaseModel {};

// src/collections/v1/workflows.ts
var Workflows = class extends BaseCollectionVantage {
	static prefixURI = "teams/{!:team_id}/projects/{!:project_id}/workflows/{:id}";
	get elementClass() {
		return Workflow;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
	get(workflow_id, request_params) {
		return this.doGet(workflow_id, request_params);
	}
};

// src/models/vantage/content_unit.ts
var ContentUnitVantage = class {
	id;
	projectId;
	type;
	key;
	position;
	sourceSegmentsCount;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/content_units.ts
var ContentUnitsVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/items/{!:item_id}/content-units";
	get elementClass() {
		return ContentUnitVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
};

// src/models/vantage/export.ts
var ExportVantage = class {
	exportId;
	status;
	createdAt;
	totalItemsCount;
	processedItemsCount;
	failReason;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/models/vantage/export_download_url.ts
var ExportDownloadUrlVantage = class {
	downloadUrl;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/exports.ts
var ExportsVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/exports/{:export_id}";
	get elementClass() {
		return ExportVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
	get(request_params) {
		return this.doGetVantage(request_params);
	}
	create(request_params, body) {
		return this.createPromise("POST", request_params, this.populateObjectFromJsonRoot, body);
	}
	getDownloadUrl(request_params) {
		return this.createPromise("GET", request_params, (json) => new ExportDownloadUrlVantage(json.data), null, "projects/{!:project_id}/exports/{!:export_id}/download-url");
	}
};

// src/models/vantage/import.ts
var ImportVantage = class {
	importId;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/imports.ts
var ImportsVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/imports";
	get elementClass() {
		return ImportVantage;
	}
	create(request_params, body) {
		return this.createPromise("POST", request_params, this.populateObjectFromJsonRoot, body);
	}
};

// src/models/vantage/project_item.ts
var ProjectItemVantage = class {
	id;
	projectId;
	name;
	createdAt;
	updatedAt;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/project_items.ts
var ProjectItemsVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/items";
	get elementClass() {
		return ProjectItemVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
};

// src/models/vantage/project_language.ts
var ProjectLanguageVantage = class {
	languageId;
	locale;
	languageName;
	isRtl;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/project_languages.ts
var ProjectLanguagesVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/languages";
	get elementClass() {
		return ProjectLanguageVantage;
	}
	list(request_params) {
		return this.doListArrayVantage(request_params);
	}
};

// src/models/vantage/project.ts
var ProjectVantage = class {
	projectId;
	teamId;
	name;
	description;
	baseLanguage;
	targetLanguages;
	translationSettings;
	contentSourceType;
	contentSourceName;
	projectType;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/projects.ts
var ProjectsVantage = class extends BaseCollectionVantage {
	static prefixURI = "teams/{!:team_id}/projects";
	get elementClass() {
		return ProjectVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
	get(request_params) {
		return this.doGetVantage(request_params, "projects/{!:project_id}");
	}
};

// src/models/vantage/segment.ts
var SegmentVantage = class {
	id;
	number;
	value;
	status;
	lastChangeSource;
	contentLanguageId;
	contentUnitId;
	projectId;
	metadata;
	createdAt;
	updatedAt;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/segments.ts
var SegmentsVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/content-units/{!:content_unit_id}/segments/{:segment_id}";
	get elementClass() {
		return SegmentVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
	update(request_params, body) {
		return this.createPromise("PATCH", request_params, (json, headers) => {
			const data = json.data;
			if (!isRecord(data)) throw new Error("Expected 'data' to be an object");
			const warnings = json.warnings;
			if (warnings !== void 0 && (!Array.isArray(warnings) || !warnings.every((warning) => isRecord(warning) && typeof warning.code === "string" && (warning.details === void 0 || isRecord(warning.details))))) throw new Error("Expected 'warnings' to be an array of warning objects");
			return {
				data: this.populateObjectFromJson(data, headers),
				...warnings !== void 0 ? { warnings } : {}
			};
		}, body, "projects/{!:project_id}/segments/{!:segment_id}");
	}
};

// src/models/vantage/task.ts
var TaskVantage = class {
	id;
	publicId;
	title;
	type;
	status;
	description;
	taskAssignments;
	dueDate;
	createdAt;
	requestedBy;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/tasks.ts
var TasksVantage = class extends BaseCollectionVantage {
	static prefixURI = "teams/{!:team_id}/projects/{!:project_id}/tasks";
	get elementClass() {
		return TaskVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
};

// src/models/vantage/translation_status.ts
var TranslationStatusVantage = class {
	projectId;
	importId;
	status;
	languages;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/translation_statuses.ts
var TranslationStatusesVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/translation-statuses";
	get elementClass() {
		return TranslationStatusVantage;
	}
	get(request_params) {
		return this.doGetVantage(request_params, "projects/{!:project_id}/translation-statuses/{!:import_id}");
	}
};

// src/models/vantage/upload.ts
var UploadVantage = class {
	uploadId;
	batchId;
	fileName;
	size;
	createdAt;
	status;
	wordCount;
	locale;
	itemId;
	error;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/models/vantage/upload_stage.ts
var UploadStageVantage = class {
	batchId;
	uploads;
	constructor(json) {
		Object.assign(this, json);
	}
};

// src/collections/vantage/uploads.ts
var UploadsVantage = class extends BaseCollectionVantage {
	static prefixURI = "projects/{!:project_id}/uploads";
	get elementClass() {
		return UploadVantage;
	}
	list(request_params) {
		return this.doListCursorVantage(request_params);
	}
	create(request_params, body) {
		return this.createPromise("POST", request_params, (json) => new UploadStageVantage(json.data), body);
	}
	complete(request_params, body) {
		return this.createNoContentPromise("POST", request_params, body, "projects/{!:project_id}/uploads/actions/complete");
	}
};

// src/models/webhook.ts
var Webhook = class extends BaseModel {};

// src/collections/webhooks.ts
var Webhooks = class extends BaseCollection {
	static prefixURI = "projects/{!:project_id}/webhooks/{:id}";
	get elementClass() {
		return Webhook;
	}
	get rootElementName() {
		return "webhooks";
	}
	get rootElementNameSingular() {
		return "webhook";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(webhook_params, request_params) {
		return this.doCreate(webhook_params, request_params, this.populateObjectFromJsonRoot);
	}
	get(webhook_id, request_params) {
		return this.doGet(webhook_id, request_params);
	}
	update(webhook_id, webhook_params, request_params) {
		return this.doUpdate(webhook_id, webhook_params, request_params);
	}
	delete(webhook_id, request_params) {
		return this.doDelete(webhook_id, request_params);
	}
	regenerate_secret(webhook_id, request_params) {
		const params = {
			...request_params,
			id: webhook_id
		};
		return this.createPromise("PATCH", params, this.returnBareJSON, null, "projects/{!:project_id}/webhooks/{:id}/secret/regenerate");
	}
};

// src/lokalise/base_client.ts
/**
* A foundational client class that establishes authentication and configuration data.
* Other specialized clients can inherit from this class to leverage the configured
* authentication, compression, host, and timeout settings.
*/
var BaseClient = class {
	/**
	* Internal client data including token, token type, host, compression, and timeouts.
	*/
	clientData = {
		token: "",
		tokenType: "",
		authHeader: "x-api-token",
		enableCompression: false,
		requestTimeout: 0,
		silent: false
	};
	/**
	* Constructs a new BaseClient instance.
	* @param params - Configuration parameters including API key and optional features.
	* @throws Error if the API key is not provided or is empty.
	*/
	constructor({ apiKey, enableCompression = false, silent = false, tokenType = "", host, requestTimeout, userAgent }) {
		if (typeof apiKey !== "string" || apiKey.trim().length === 0) throw new Error("Instantiation failed: A non-empty API key or JWT must be provided.");
		this.clientData = {
			token: apiKey,
			tokenType: tokenType.trim(),
			authHeader: "x-api-token",
			enableCompression,
			host,
			requestTimeout: requestTimeout ?? 0,
			silent,
			userAgent
		};
	}
};

// src/lokalise/lokalise_api.ts
/**
* A main entry point for interacting with the Lokalise API.
* Provides easy access to various resource collections (Branches, Comments, Projects, etc.)
* through dedicated methods.
*/
var LokaliseApi = class extends BaseClient {
	/**
	* Creates a new instance of the LokaliseApi client.
	* @param params - Configuration parameters including `apiKey` and optional `version`, `host`, etc.
	*/
	constructor(params) {
		super(params);
		this.clientData.version = params.version ?? "api2";
		this.clientData.authHeader = params.header ?? this.clientData.authHeader;
	}
	/**
	* Access Branch-related endpoints.
	*/
	branches() {
		return new Branches(this.clientData);
	}
	/**
	* Access Comment-related endpoints.
	*/
	comments() {
		return new Comments(this.clientData);
	}
	/**
	* Access Contributor-related endpoints.
	*/
	contributors() {
		return new Contributors(this.clientData);
	}
	/**
	* Access File-related endpoints.
	*/
	files() {
		return new Files(this.clientData);
	}
	/**
	* Access Glossary-related endpoints.
	*/
	glossaryTerms() {
		return new GlossaryTerms(this.clientData);
	}
	/**
	* Access JWT-related endpoints.
	*/
	jwt() {
		return new Jwt(this.clientData);
	}
	/**
	* Access Key-related endpoints.
	*/
	keys() {
		return new Keys(this.clientData);
	}
	/**
	* Access Language-related endpoints.
	*/
	languages() {
		return new Languages(this.clientData);
	}
	/**
	* Access Order-related endpoints.
	*/
	orders() {
		return new Orders(this.clientData);
	}
	/**
	* Access Payment Card-related endpoints.
	*/
	paymentCards() {
		return new PaymentCards(this.clientData);
	}
	/**
	* Access Permission Template-related endpoints.
	*/
	permissionTemplates() {
		return new PermissionTemplates(this.clientData);
	}
	/**
	* Access Project-related endpoints.
	*/
	projects() {
		return new Projects(this.clientData);
	}
	/**
	* Access Queued Process-related endpoints.
	*/
	queuedProcesses() {
		return new QueuedProcesses(this.clientData);
	}
	/**
	* Access Screenshot-related endpoints.
	*/
	screenshots() {
		return new Screenshots(this.clientData);
	}
	/**
	* Access Segment-related endpoints.
	*/
	segments() {
		return new Segments(this.clientData);
	}
	/**
	* Access Snapshot-related endpoints.
	*/
	snapshots() {
		return new Snapshots(this.clientData);
	}
	/**
	* Access Task-related endpoints.
	*/
	tasks() {
		return new Tasks(this.clientData);
	}
	/**
	* Access Team-related endpoints.
	*/
	teams() {
		return new Teams(this.clientData);
	}
	/**
	* Access Team User-related endpoints.
	*/
	teamUsers() {
		return new TeamUsers(this.clientData);
	}
	/**
	* Access Team User Billing Detail-related endpoints.
	*/
	teamUserBillingDetails() {
		return new TeamUserBillingDetails(this.clientData);
	}
	/**
	* Access Translation-related endpoints.
	*/
	translations() {
		return new Translations(this.clientData);
	}
	/**
	* Access Translation memories-related endpoints.
	*/
	translationMemories() {
		return new TranslationMemories(this.clientData);
	}
	/**
	* Access Translation Provider-related endpoints.
	*/
	translationProviders() {
		return new TranslationProviders(this.clientData);
	}
	/**
	* Access Translation Status-related endpoints.
	*/
	translationStatuses() {
		return new TranslationStatuses(this.clientData);
	}
	/**
	* Access User Group-related endpoints.
	*/
	userGroups() {
		return new UserGroups(this.clientData);
	}
	/**
	* Access Webhook-related endpoints.
	*/
	webhooks() {
		return new Webhooks(this.clientData);
	}
};

// src/lokalise/lokalise_api_oauth.ts
/**
* A specialized client for interacting with the Lokalise API using OAuth authentication.
* Extends `LokaliseApi` and configures the token type and authorization header to use Bearer tokens.
*/
var LokaliseApiOAuth = class extends LokaliseApi {
	/**
	* Constructs a new LokaliseApiOAuth client instance.
	* @param params - Configuration parameters including `apiKey` (OAuth token)
	*                 and optionally `tokenType` (defaults to "Bearer").
	* @throws Error If `apiKey` is missing or empty.
	*/
	constructor(params) {
		super(params);
		this.clientData.tokenType = (params.tokenType ?? "Bearer").trim();
		this.clientData.authHeader = "Authorization";
	}
};

// src/models/ota/ota_bundle.ts
var OtaBundle = class extends BaseModel {};

// src/ota_collections/ota_collection.ts
var OtaCollection = class extends BaseCollection {
	doDelete(id, req_params) {
		const params = {
			...req_params,
			id
		};
		return this.createPromise("DELETE", params, this.returnJSONFromData, null);
	}
	returnJSONFromData(json) {
		const data = json.data;
		if (data && typeof data === "object" && (!Array.isArray(data) || data.every((item) => typeof item === "object" && item !== null))) return data;
		throw new Error("Invalid response format: expected object or array of objects in `data`");
	}
	async createVoidPromise(method, params, body, uri = null) {
		await this.createNoContentPromise(method, params, body, uri);
		return null;
	}
};

// src/ota_collections/ota_bundle_management.ts
var OtaBundleManagement = class extends OtaCollection {
	static prefixURI = "teams/{!:teamId}/projects/{!:lokaliseProjectId}/bundles/{:id}";
	get elementClass() {
		return OtaBundle;
	}
	get rootElementName() {
		return "data";
	}
	get rootElementNameSingular() {
		return "data";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	get(bundleId, requestParams) {
		return this.doGet(bundleId, requestParams);
	}
	update(bundleId, bundleParams, requestParams) {
		return this.doUpdate(bundleId, bundleParams, requestParams, this.populateObjectFromJsonRoot, "PATCH");
	}
	delete(bundleId, requestParams) {
		return this.doDelete(bundleId, requestParams);
	}
};

// src/ota_collections/ota_bundle_publishing.ts
var OtaBundlePublishing = class extends OtaCollection {
	static prefixURI = "teams/{!:teamId}/projects/{!:lokaliseProjectId}/frameworks/{!:framework}/{!:action}";
	/* v8 ignore next 5 */
	get elementClass() {
		return Branch;
	}
	publish(bundleId, request_params) {
		const params = {
			...request_params,
			action: "publish"
		};
		return this.createVoidPromise("POST", params, { bundleId });
	}
	stage(bundleId, request_params) {
		const params = {
			...request_params,
			action: "stage"
		};
		return this.createVoidPromise("POST", params, { bundleId });
	}
};

// src/models/ota/ota_bundle_archive.ts
var OtaBundleArchive = class extends BaseModel {};

// src/ota_collections/ota_bundles.ts
var OtaBundles = class extends OtaCollection {
	static rootElementNameSingular = "data";
	static prefixURI = "lokalise/projects/{!:lokaliseProjectId}/frameworks/{!:framework}";
	static elementClass = OtaBundleArchive;
	get elementClass() {
		return OtaBundleArchive;
	}
	get rootElementNameSingular() {
		return "data";
	}
	get(bundle_params, request_params) {
		const params = {
			...request_params,
			...bundle_params
		};
		return this.createPromise("GET", params, this.populateObjectFromJsonRoot, null);
	}
};

// src/models/ota/ota_freeze_period.ts
var OtaFreezePeriod = class extends BaseModel {};

// src/ota_collections/ota_freeze_periods.ts
var OtaFreezePeriods = class extends OtaCollection {
	static prefixURI = "teams/{!:teamId}/projects/{!:lokaliseProjectId}/bundle-freezes/{:id}";
	get elementClass() {
		return OtaFreezePeriod;
	}
	get rootElementName() {
		return "data";
	}
	get rootElementNameSingular() {
		return "data";
	}
	list(requestParams) {
		return this.doList(requestParams);
	}
	create(freezeParams, requestParams) {
		return this.doCreate(freezeParams, requestParams, this.populateObjectFromJsonRoot);
	}
	update(freezeId, freezeParams, requestParams) {
		return this.doUpdate(freezeId, freezeParams, requestParams);
	}
	delete(freezeId, requestParams) {
		return this.doDelete(freezeId, requestParams);
	}
};

// src/models/ota/ota_sdk_token.ts
var OtaSdkToken = class extends BaseModel {};

// src/ota_collections/ota_sdk_tokens.ts
var OtaSdkTokens = class extends OtaCollection {
	static prefixURI = "teams/{!:teamId}/projects/{!:lokaliseProjectId}/tokens/{:id}";
	get elementClass() {
		return OtaSdkToken;
	}
	get rootElementName() {
		return "data";
	}
	get rootElementNameSingular() {
		return "data";
	}
	list(request_params) {
		return this.doList(request_params);
	}
	create(request_params) {
		return this.doCreate(null, request_params, this.populateObjectFromJsonRoot);
	}
	delete(tokenId, request_params) {
		return this.doDelete(tokenId, request_params);
	}
};

// src/models/ota/ota_statistics.ts
var OtaStatistics = class extends BaseModel {};

// src/ota_collections/ota_usage_statistics.ts
var OtaUsageStatistics = class extends OtaCollection {
	static prefixURI = "teams/{!:teamId}/projects/{!:lokaliseProjectId}/stats";
	static elementClass = OtaStatistics;
	get elementClass() {
		return OtaStatistics;
	}
	get(bundle_params, request_params) {
		const params = {
			...request_params,
			...bundle_params
		};
		return this.createPromise("GET", params, this.populateObjectFromJson, null);
	}
};

// src/lokalise/lokalise_api_ota.ts
/**
* A specialized client configured for interacting with Lokalise OTA endpoints.
* Extends `BaseClient` and sets defaults suitable for OTA requests:
* - `tokenType` defaults to "Bearer"
* - `authHeader` set to "Authorization"
* - `host` defaults to "https://ota.lokalise.com"
* - `version` defaults to "v3"
*/
var LokaliseApiOta = class extends BaseClient {
	/**
	* Creates a new LokaliseApiOta client instance.
	* @param params - Configuration parameters including `apiKey` and optional overrides for tokenType, host, version, etc.
	* @throws Error If `apiKey` is missing or empty.
	*/
	constructor(params) {
		super(params);
		this.clientData.tokenType = (params.tokenType ?? "Bearer").trim();
		this.clientData.authHeader = "Authorization";
		this.clientData.host = this.clientData.host ?? "https://ota.lokalise.com";
		this.clientData.version = params.version ?? "v3";
	}
	/**
	* Provides access to the OtaBundleManagement collection.
	*/
	otaBundleManagement() {
		return new OtaBundleManagement(this.clientData);
	}
	/**
	* Provides access to the OtaBundlePublishing collection.
	*/
	otaBundlePublishing() {
		return new OtaBundlePublishing(this.clientData);
	}
	/**
	* Provides access to the OtaUsageStatistics collection.
	*/
	otaUsageStatistics() {
		return new OtaUsageStatistics(this.clientData);
	}
	/**
	* Provides access to the OtaFreezePeriods collection.
	*/
	otaFreezePeriods() {
		return new OtaFreezePeriods(this.clientData);
	}
	/**
	* Provides access to the OtaSdkTokens collection.
	*/
	otaSdkTokens() {
		return new OtaSdkTokens(this.clientData);
	}
};

// src/lokalise/lokalise_api_v1.ts
/**
* A main entry point for interacting with Lokalise API v1.
* Provides access to resource collections available through API version v1.
*/
var LokaliseApiV1 = class extends BaseClient {
	/**
	* Creates a new instance of the LokaliseApiV1 client.
	* @param params - Configuration parameters including `apiKey` and optional `version`, `host`, etc.
	*/
	constructor(params) {
		super(params);
		this.clientData.version = params.version ?? "v1";
		this.clientData.authHeader = params.header ?? this.clientData.authHeader;
	}
	/**
	* Access Audit Logs endpoints.
	*/
	auditLogs() {
		return new AuditLogs(this.clientData);
	}
	/**
	* Access Workflow-related endpoints.
	*/
	workflows() {
		return new Workflows(this.clientData);
	}
	/**
	* Access Workflow runs-related endpoints.
	*/
	workflowRuns() {
		return new WorkflowRuns(this.clientData);
	}
};

// src/lokalise/lokalise_api_vantage.ts
var LokaliseApiVantage = class extends BaseClient {
	constructor(params) {
		super(params);
		this.clientData.version = params.version ?? "vantage/v1";
		this.clientData.authHeader = params.header ?? this.clientData.authHeader;
	}
	contentUnits() {
		return new ContentUnitsVantage(this.clientData);
	}
	exports() {
		return new ExportsVantage(this.clientData);
	}
	imports() {
		return new ImportsVantage(this.clientData);
	}
	projects() {
		return new ProjectsVantage(this.clientData);
	}
	projectItems() {
		return new ProjectItemsVantage(this.clientData);
	}
	projectLanguages() {
		return new ProjectLanguagesVantage(this.clientData);
	}
	segments() {
		return new SegmentsVantage(this.clientData);
	}
	tasks() {
		return new TasksVantage(this.clientData);
	}
	translationStatuses() {
		return new TranslationStatusesVantage(this.clientData);
	}
	uploads() {
		return new UploadsVantage(this.clientData);
	}
};

// src/lokalise/lokalise_ota_bundles.ts
/**
* A specialized client for interacting with Lokalise OTA (Over-The-Air) bundle resources.
* Extends the BaseClient to configure authentication and endpoint specifics for OTA bundles.
*/
var LokaliseOtaBundles = class extends BaseClient {
	/**
	* Constructs a new LokaliseOtaBundles client instance.
	* @param params - Configuration parameters, including the required `apiKey`.
	*                 Optional parameters include `version`, `host`, etc.
	*                 Defaults: `host` = "https://ota.lokalise.com", `version` = "v3".
	* @throws Error If no valid API key is provided.
	*/
	constructor(params) {
		super(params);
		this.clientData.authHeader = "x-ota-api-token";
		this.clientData.host = this.clientData.host ?? "https://ota.lokalise.com";
		this.clientData.version = params.version ?? "v3";
	}
	/**
	* Provides access to the OtaBundles collection.
	* @returns An OtaBundles instance.
	*/
	otaBundles() {
		return new OtaBundles(this.clientData);
	}
};

// src/models/auth_error.ts
var AuthError = class extends BaseModel {};

// src/oauth2/auth_request.ts
/**
* Builds and returns headers for the request.
*/
async function buildHeaders() {
	return new Headers({
		Accept: "application/json",
		"User-Agent": `node-lokalise-api/${await getVersion()}`,
		"Content-type": "application/json"
	});
}
/**
* Fetches the response from the API and handles response validation.
*/
async function fetchAndHandleResponse(target, options) {
	try {
		const response = await fetch(target, options);
		const responseJSON = await response.json();
		if (response.ok) return {
			json: responseJSON,
			headers: response.headers
		};
		const error = {
			code: response.status,
			...responseJSON
		};
		return Promise.reject(error);
	} catch (err) {
		const error = {
			error: err.message,
			code: 500,
			error_description: ""
		};
		return Promise.reject(error);
	}
}
/**
* Creates and sends an HTTP request, returning the parsed response.
*/
async function createPromise(uri, method, body, { host, version }) {
	const fullUri = `/${version}/${uri}`;
	return fetchAndHandleResponse(new URL(fullUri, host), {
		method,
		headers: await buildHeaders(),
		body: JSON.stringify(body)
	});
}

// src/oauth2/lokalise_auth.ts
var LokaliseAuth = class {
	authData;
	/**
	* Instantiate LokaliseAuth to work with OAuth 2 tokens
	*
	* @param clientId - The client ID (mandatory)
	* @param clientSecret - The client secret (mandatory)
	* @param host - Optional host, defaults to "https://app.lokalise.com"
	* @param version - Optional API version, defaults to "oauth2"
	*/
	constructor(clientId, clientSecret, host = "https://app.lokalise.com", version = "oauth2") {
		if (!clientId || !clientSecret) throw new Error("Error: Instantiation failed: Please pass client ID and client secret");
		this.authData = {
			client_id: clientId,
			client_secret: clientSecret,
			host,
			version
		};
	}
	/**
	* Generate the authorization URL
	*
	* @param scope - The scope(s) for the authorization
	* @param redirectUri - Optional redirect URI
	* @param state - Optional state parameter
	* @returns The authorization URL as a string
	*/
	auth(scope, redirectUri, state) {
		const scopeString = Array.isArray(scope) ? scope.join(" ") : scope;
		const params = {
			client_id: this.authData.client_id,
			scope: scopeString,
			...state && { state },
			...redirectUri && { redirect_uri: redirectUri }
		};
		return this.buildUrl(params);
	}
	/**
	* Exchange an authorization code for an access token
	*
	* @param code - The authorization code
	* @returns A promise resolving to the token response
	*/
	token(code) {
		const params = {
			...this.baseParams(),
			code,
			grant_type: "authorization_code"
		};
		return this.doRequest(params);
	}
	/**
	* Refresh an access token using a refresh token
	*
	* @param refreshToken - The refresh token
	* @returns A promise resolving to the token response
	*/
	refresh(refreshToken) {
		const params = {
			...this.baseParams(),
			refresh_token: refreshToken,
			grant_type: "refresh_token"
		};
		return this.doRequest(params);
	}
	/**
	* Internal method to perform the API request
	*
	* @param params - Request parameters
	* @returns A promise resolving to the API response
	*/
	async doRequest(params) {
		try {
			return (await createPromise("token", "POST", params, this.authData)).json;
		} catch (err) {
			throw this.handleReject(err);
		}
	}
	/**
	* Build the authorization URL
	*
	* @param params - URL parameters
	* @returns The complete URL as a string
	*/
	buildUrl(params) {
		const url = new URL("auth", this.authData.host);
		url.search = new URLSearchParams(params).toString();
		return url.toString();
	}
	/**
	* Get the base parameters for authentication requests
	*
	* @returns A record containing the client ID and client secret
	*/
	baseParams() {
		return {
			client_id: this.authData.client_id,
			client_secret: this.authData.client_secret
		};
	}
	/**
	* Handle API request errors and transform them into an `AuthError`
	*
	* @param error - The error object
	* @returns An `AuthError` instance
	*/
	handleReject(error) {
		return error;
	}
};

export { ApiError, AuthError, LokaliseApi, LokaliseApiOAuth, LokaliseApiOta, LokaliseApiV1, LokaliseApiVantage, LokaliseAuth, LokaliseOtaBundles, StructuredApiError };
//# sourceMappingURL=main.mjs.map