export type CursorPaginationParamsV1 = {
	/**
	 * Number of results per page.
	 * Minimum: 1. Maximum: 1000.
	 */
	limit?: number;

	/**
	 * Pagination cursor returned by the previous response.
	 */
	cursor?: string;
};

export type ProjectWithTeam = {
	project_id: string;
	team_id: string | number;
};
