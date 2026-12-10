# Contributing

1. [Fork the repository.][fork]
2. [Create a topic branch.][branch]
3. Implement your feature or bug fix.
4. Don't forget to add tests and make sure they pass (`npm test`)
5. Run linter `npm run lint` or `npm run lint:fix` to automatically fix linting issues whenever possible.
6. If necessary, add documentation for your feature or bug fix.
7. Commit and push your changes.
8. [Submit a pull request.][pr]

[fork]: http://help.github.com/fork-a-repo/
[branch]: https://help.github.com/en/github/collaborating-with-issues-and-pull-requests/about-branches
[pr]: https://help.github.com/en/github/collaborating-with-issues-and-pull-requests/about-pull-requests

## Releasing

New versions are published to npm through GitHub Actions using trusted publishing (OIDC). Only package maintainers can complete the release process.

1. Update the package version using `npm version <version> --no-git-tag-version`.
2. Update the changelog and submit a pull request.
3. Once the pull request is merged and all CI checks pass, create a GitHub release with a tag matching the package version (for example, `v17.0.0`).
4. Publish the GitHub release. This automatically triggers the publishing workflow, which tests, builds, and stages the package on npm.
5. Once the workflow completes successfully, review and approve the staged package on npmjs.com using two-factor authentication.
6. Verify that the new version is available by running `npm view @lokalise/node-api version`.

Do not mark the GitHub release as a pre-release, as the publishing workflow skips pre-releases.

> GitHub releases are immutable. Make sure the release tag points to the correct commit and all changes are finalized before publishing the release. If the publishing workflow fails due to a transient error, you can rerun it from the Actions tab. Changes to the package itself require a new version.

There is no need to run `npm publish` locally or configure npm access tokens in GitHub Secrets.
