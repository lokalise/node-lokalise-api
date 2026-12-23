---
---
# Workflow runs

This endpoint belongs to the new API version `v1`. Use the `LokaliseApiV1` client for Workflow Runs and other endpoints introduced under this API version.

## List workflow runs

[API doc](https://developers.lokalise.com/reference/get_v1-teams-teamid-projects-projectid-workflow-runs)

```js
const lokaliseApi = new LokaliseApiV1({
  apiKey: process.env.API_KEY,
});

const params = {
  team_id: teamId,
  project_id: projectId,
  limit: 1,
  "filter-statuses": ["skipped"],
  "filter-workflow-ids": [workflowId],
  "filter-target-language-ids": ["666", "673"],
  "filter-created-after": "2026-12-01T00:00:00.000Z",
  "filter-created-before": "2026-12-23T00:00:00.000Z",
};

const runs = await lokaliseApi.workflowRuns().list(params);

runs.cursor; // => "edec6024-6267-4133-92e5-b86e9c923591"
runs.count; // => 1
runs.hasMore; // => true

runs.items[0].status; // => "skipped"
runs.items[0].workflowName; // => "Custom workflow"
runs.items[0].targetLanguageIds; // => ["666", "673"]
runs.items[0].keysAffectedCount; // => 0
```

The `list()` method returns workflow runs without their steps. To access individual steps and the tasks they created, fetch a single workflow run.

## Fetch a single workflow run

[API doc](https://developers.lokalise.com/reference/get_v1-teams-teamid-projects-projectid-workflow-runs-runid)

```js
const lokaliseApi = new LokaliseApiV1({
  apiKey: process.env.API_KEY,
});

const params = {
  team_id: teamId,
  project_id: projectId,
};

const run = await lokaliseApi.workflowRuns().get(runId, params);

run.id; // => "edec6024-6267-4133-92e5-b86e9c923591"
run.status; // => "skipped"
run.type; // => "scheduled"
run.source; // => "schedule"
run.currentStep; // => null
run.error; // => null

run.steps[0].title; // => "Trigger and scope"
run.steps[0].status; // => "completed"
run.steps[0].tasks; // => []
```

The `steps` array contains all the steps the run has entered so far, in execution order. Each step includes a `tasks` array containing the IDs of any tasks it created.

If a workflow run fails, you can access the error details through the `error` property, when available:

```js
if (run.error) {
  console.log(run.error.type);
  console.log(run.error.message);
}
```

### Response metadata

The `get()` method also exposes the response metadata through the `meta` property. It contains a link to the project's tasks endpoint in API v2:

```js
run.meta.links.tasks;
// => "https://api.lokalise.com/api2/projects/7565202469c53c30428ce0.33693563/tasks"
```

You can use the task IDs returned in `run.steps` to fetch individual tasks through the API v2 client.

## Start a workflow run

[API doc](https://developers.lokalise.com/reference/post_v1-teams-teamid-projects-projectid-workflows-workflowid-actions-run)

Start a live workflow manually, just as you would by clicking **Run now** in the workflow editor.

```js
const lokaliseApi = new LokaliseApiV1({
  apiKey: process.env.API_KEY,
});

const params = {
  team_id: teamId,
  project_id: projectId,
};

const run = await lokaliseApi.workflowRuns().start(workflowId, params);

run.id; // => "2bd28477-2115-416d-9c8b-5cb6acf5d627"
run.status; // => "in_progress"
run.type; // => "manual"
run.source; // => "api"
```

By default, the workflow processes keys that have changed since its previous run.

Automated workflows can only be triggered by events. Attempting to start one manually returns a `409` error with the `WORKFLOW_RUNS_ON_EVENT` error code.

### Run a workflow on selected keys

You can optionally pass an array of up to 50,000 unique key IDs as the third argument:

```js
const run = await lokaliseApi.workflowRuns().start(workflowId, params, {
  keyIds: [123, 456, 789],
});
```

When you specify `keyIds`, the workflow's filters are ignored. Keys outside the project or branch, keys hidden from contributors, locked keys, and keys in active tasks are excluded.

### Check the run status

Workflow runs execute asynchronously. The `start()` method returns a `WorkflowRunStarted` instance with a link to the newly created run in its response metadata:

```js
run.meta.statusUrl;
// => "https://api.lokalise.com/v1/teams/176692/projects/7565202469c53c30428ce0.33693563/workflow-runs/2bd28477-2115-416d-9c8b-5cb6acf5d627"
```

You can also use the `get()` method to check the run's progress directly through the SDK:

```js
const details = await lokaliseApi.workflowRuns().get(run.id, params);

console.log(details.status);
console.log(details.currentStep);
console.log(details.steps);
```

Poll the run every 30 to 60 seconds until its status changes to `completed`, `skipped`, or `failed`.