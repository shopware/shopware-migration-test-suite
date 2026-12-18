# Issue tracker: plans directory

Specs and tickets live as markdown in `~/.claude/projects/<project>/plans/`, outside the repo. Nothing is published to GitHub, and no issue or comment is created.

## Conventions

- One feature per directory: `plans/<YYYY-MM-DD>-<feature-slug>/`
- The spec is `spec.md` in that directory
- Tickets are one file each: `issues/<NN>-<slug>.md`, numbered from `01`
- A `Blocked by: NN, NN` line near the top lists blocking tickets
- A `Status:` line records `open`, `claimed` or `done`
- Notes append under a `## Comments` heading

## When a skill says "publish to the issue tracker"

Write the file under the feature directory, creating it if needed.

## When a skill says "fetch the relevant ticket"

Read the file at the path or number the user gives.
