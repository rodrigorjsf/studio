---
name: post-merge
description: Land a merged pull request — verify the merge, close the issues it delivered, sync the default branch, and remove the merged branches (local, remote) and worktrees. Use when the user says a PR is merged ("mergeado", "merged", "fiz o merge"), asks for "sync e cleanup", or right after you merge a PR yourself.
---

# Post-merge

Bring the repository and its tracker to a clean **landed** state after a pull request is merged. In that state:

- every issue the PR delivered is closed;
- the local default branch equals the remote default branch;
- no branch or worktree of the merged work is left, locally or on the remote.

Invoking this skill authorizes deleting **merged** work only. Anything unmerged, dirty or ambiguous is reported and left alone.

In a cloud session (`CLAUDE_CODE_REMOTE` is `true`), or when `gh` answers `GitHub GraphQL is not available`, read [In a cloud session](#in-a-cloud-session) before step 1: it replaces the commands that are refused there and says when steps 5 and 6 are done. Every other rule stays.

Use `gh … --json` for every read: RTK-condensed and Projects-classic GraphQL outputs break parsing (`gh pr edit` and `gh issue view --comments` fail; use `gh api -X PATCH` and `--json` instead).

## Steps

1. **Find the PRs.**
   - Use the PR numbers the user named.
   - Else use the current branch's PR (`gh pr view --json number`).
   - Else use the PRs this session opened.

   For each one, read `gh pr view N --json state,mergeCommit,headRefName,headRefOid,body,commits`. `gh pr view` has no closing-issues field; get them with `gh api graphql -f query='query{repository(owner:"O",name:"R"){pullRequest(number:N){closingIssuesReferences(first:50){nodes{number state}}}}}'`.
   *Done when:* every PR is `MERGED` with a merge commit. A PR that is not merged stops the skill for that PR: report it and do nothing else with it.

2. **Close the delivered issues.**
   - **Candidates:** the PR's closing references (GitHub already closed them on merge; confirm), plus issues its body, its commits or its ticket name as implemented but did not link with a closing keyword.
   - **Close** each still-open issue that the merged code fully delivers, with a comment naming the PR (`gh issue close N --reason completed --comment "Delivered by #PR."`).
   - **Partial delivery:** comment what landed and what remains, and leave the issue open.
   - **Parent spec:** close it only when `gh api repos/{owner}/{repo}/issues/N/sub_issues` shows every sub-issue closed.
   - **Milestone:** report how many of its issues are still open.

   *Done when:* every candidate is closed, or is listed in the report with the reason it stays open.

3. **Sync the default branch.**
   - Find the default branch with `gh repo view --json defaultBranchRef`.
   - `git status` failing with `must be run in a work tree` means the checkout's `core.bare` is `true`: stop and report it. A fetch into the default branch in that state moves the ref without the files.
   - Uncommitted changes stop this step: report them and ask. Never stash or discard them.
   - Otherwise run `git switch <default>` and then `git pull --ff-only --prune`.

   *Done when:* `git status -sb` shows `<default>...origin/<default>` with nothing ahead, nothing behind and a clean tree, and `HEAD` contains every merge commit from step 1 (`git merge-base --is-ancestor <sha> HEAD`).

4. **Remove merged worktrees.**
   - For each `git worktree list --porcelain` entry on a head branch from step 1, or on any branch whose PR is merged, run `git worktree remove <path>`.
   - A worktree with uncommitted changes stays; report it.
   - Finish with `git worktree prune`.

   *Done when:* no remaining worktree sits on a merged branch, except the dirty ones you reported.

5. **Delete merged branches.**
   - A branch is **merged** when `gh pr list --state merged --head <branch> --json headRefOid` returns a PR whose `headRefOid` equals the branch tip. Squash and rebase merges hide from `git branch --merged`, so this PR check is the test.
   - **Local:** delete each merged branch with `git branch -D`. Also delete branches whose upstream is `[gone]` after the prune, when the same check passes.
   - **Remote:** list the heads with `git ls-remote --heads origin`. Delete each merged head that still exists with `git push origin --delete <branch>`, one ref per command so a missing ref cannot fail the others.
   - **Keep:** the default branch; any branch with an open PR; any branch with commits after its merged PR's head; branches the project documents as permanent (for example `prototype/*`, found in `CLAUDE.md` or memory).

   *Done when:* `git branch` and `git ls-remote --heads origin` list no merged branch outside the keep set.

6. **Refresh derived state.**
   - If `.codegraph/` exists, run `codegraph sync` and judge it by its exit code. A lock error whose holder is this repo's live `codegraph serve --mcp` process means that server's watcher keeps the index current: report it, never unlock or kill it.
   - A merged PR is a memory-consolidation trigger: spawn the `dreamer` per the `memory-consolidation` skill, and include the new default-branch SHA in its session notes. The global rule allows one pass per session: when a pass already ran, do not spawn; report that an end-of-session pass is owed and list the triggers that landed since the last one.

   *Done when:* `codegraph sync` exits 0 or its lock is held by the repo's live MCP server, and the dreamer is launched or the owed end-of-session pass is reported.

## In a cloud session

GitHub's GraphQL is refused there, and with it `gh pr`, `gh issue` and `gh repo view`. The built-in GitHub tools and REST through `gh api` work. Write the repository out as `O/R`, so no call depends on how the remote is set. Every rule above still holds; only the "Done when" of steps 5 and 6 changes, as the bullets below say.

| Step | Instead of | Use |
|---|---|---|
| 1 | `gh pr view` with no number | `gh api "repos/O/R/pulls?state=all&head=O:<branch>"` |
| 1 | `gh pr view N --json …` | `gh api repos/O/R/pulls/N --jq '{merged, merge_commit_sha, head: .head.ref, sha: .head.sha, body}'` and `gh api --paginate repos/O/R/pulls/N/commits --jq '.[].commit.message'`. The PR is merged when `merged` is `true` |
| 1 | `closingIssuesReferences` | the closing keywords (`Closes #N`, `Fixes #N`, `Resolves #N`) in the body and the commits, plus the issues linked by hand (the first command under the table). Then, for each, `gh api repos/O/R/issues/<issue> --jq '{state, state_reason, milestone: .milestone.title, open: .milestone.open_issues}'`, which also answers step 2's milestone |
| 2 | `gh issue close` | `gh api repos/O/R/issues/N/comments -f body="Delivered by #PR."`, then `gh api -X PATCH repos/O/R/issues/N -f state=closed -f state_reason=completed` |
| 2 | the parent spec's sub-issues | `gh api --paginate repos/O/R/issues/N/sub_issues --jq '{total: length, open: map(select(.state == "open").number)}'`: the spec can close only when it has at least one sub-issue and no page lists an open one. A total of 0 proves nothing: leave the issue open and report it |
| 3 | `gh repo view --json defaultBranchRef` | `gh api repos/O/R --jq .default_branch` |
| 5 | `gh pr list --state merged --head <branch>` | `gh api "repos/O/R/pulls?state=closed&head=O:<branch>" --jq 'map(select(.merged_at != null).head.sha)'`: the branch tip is in the list |
| 5 | an open PR of the branch | `gh api "repos/O/R/pulls?state=open&head=O:<branch>" --jq length` |

Issues linked to PR N by hand, in its sidebar; one counts when its last event is `connected`:

```sh
gh api --paginate repos/O/R/issues/N/timeline --jq '.[] | select(.event == "connected" or .event == "disconnected") | {event, issue: .subject.number}'
```

- **Remote branches (step 5).** The session's proxy refuses branch deletions. Try `git push origin --delete <branch>` once for each merged branch. When it is refused, look for no other route: list the branch in the report as **pending**, never as removed, with the head SHA of its merged PR and the link `https://github.com/O/R/branches`. Say that it may be deleted only while its tip is still that SHA, because new commits can land on it after this run; `/post-merge` on the user's computer checks that before it deletes. The step is done when each merged head is gone or listed as pending.
- **Derived state (step 6).** `codegraph`, the `dreamer` and the `memory-consolidation` skill live on the user's computer. When they are absent, skip them, and save what a later session would otherwise ask again to the project's memory, when the session has one. The step is done when the report says what was skipped and what was saved.
- **Reach.** The checkout belongs to this session alone. Report that clones and worktrees on the user's computer were not touched.

## Report

A few lines, including counts that are zero, so the user can check that each step ran:

- PRs landed, with their merge SHAs.
- Issues closed, and issues left open with their reasons.
- Spec and milestone status.
- Default branch and its SHA, in sync with origin.
- Worktrees and branches removed (local and remote), and anything kept with its reason.
