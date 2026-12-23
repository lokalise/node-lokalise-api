---
---
# Workflows

This endpoint belongs to the new API version `v1`. Use the `LokaliseApiV1` client for Audit Logs and other endpoints introduced under this API version.

## List workflows

[API doc](https://developers.lokalise.com/reference/get_v1-teams-teamid-projects-projectid-workflows)

```js
const lokaliseApi = new LokaliseApiV1({
  apiKey: process.env.API_KEY,
});

const params = {
  team_id: teamId,
  project_id: projectId,
  limit: 1,
  "filter-statuses": ["draft"],
};

const workflows = await lokaliseApi.workflows().list(params);

workflows.cursor; // => "325ecf9d-793c-43bc-8d5f-54f792112d82"

workflows.items[0].status; // => "draft"
```

## Fetch a single workflow

[API doc](https://developers.lokalise.com/reference/get_v1-teams-teamid-projects-projectid-workflows-workflowid)

```js
const lokaliseApi = new LokaliseApiV1({
  apiKey: process.env.API_KEY,
});

const params = {
  team_id: teamId,
  project_id: projectId,
};

const workflow = await lokaliseApi.workflows().get(workflowId, params);

workflow.id; // => "123-abc-def"
```