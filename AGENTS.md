# Working on the dMix MCU–EUCON Bridge

Read [the handoff](docs/HANDOFF.md) before choosing a hardware or architecture task. This standalone checkout is the working source for future changes. Some field guides describe an earlier checkout, an installed kit on a removable drive, or tools already registered on one workstation.

## Continuous project memory

Agents must keep project memory in Git as work happens. Record a meaningful result, decision, failed approach, operator correction or blocker when it changes what the next agent should do. Make the update in the same work session and include it with the related code or evidence. This applies to chat-only hardware confirmations too.

- Keep [docs/HANDOFF.md](docs/HANDOFF.md) current with the active objective, last verified state, unfinished work, next concrete action and how to tell it passed. Flag assumptions and anything that must be rediscovered on the next host.
- Put detailed observations in the relevant journal under `docs/` and link them from the handoff. Record enough context to reproduce a result, including the test command or operator gesture. A failed experiment is worth recording when it rules out a route or explains a recovery step.
- When a finding suggests a reusable skill change, record it in the journal immediately. Apply the [skill update permission rule](#updating-skills-as-we-learn) before editing the skill. Chat history, local agent memory, stashes and ignored build output are insufficient for a handoff.

## Switching machines

**“I’m moving to another machine,” “switching to the Dell/Mac,” or an equivalent development handoff request triggers the following workflow.** It authorizes committing the in-scope work and pushing the handoff branch to the project remote already approved by the operator. Initial GitHub publication still requires the operator’s review.

1. **Finish the outgoing checkpoint.** Inspect the current branch, upstream, staged and unstaged changes, and relevant untracked files. Update the handoff with what works, what is partial, which checks ran, and the first action on the destination. Include any local-only prerequisites or surface ownership steps. Preserve unrelated work separately and identify anything relevant that cannot travel in Git.
2. **Commit the work and its memory.** Review the staged diff, run checks appropriate to the changes, and record failures or unrun hardware checks. Working code and unfinished experiments can both be handed off when clearly labeled. If the existing commit already contains the complete checkpoint, use it.
3. **Push and verify.** Push the handoff branch to its intended branch on the approved remote. Compare local `git rev-parse HEAD` with the first field of `git ls-remote --exit-code <remote> refs/heads/<remote-branch>`. Report the remote branch, matching commit and next action. If there is no approved remote, authentication fails, or a push is rejected, retain the local checkpoint and report the blocker. Preserve other machines’ commits when resolving divergence. A local commit alone is a local-only handoff.
4. **Resume on the destination.** Inspect any existing working tree before switching or pulling. Clone or fetch the approved remote, check out the named branch, and fast-forward a clean existing branch where appropriate. Verify the reported handoff commit is present (`git merge-base --is-ancestor <handoff-sha> HEAD`), then read the handoff and any newer commits. Recheck local endpoints and desk state before live hardware work.

## Conventional Commits

On each new developer checkout, use Node 24 with npm and run `npm ci --include=dev` from the repository root. The prepare step sets this clone’s `core.hooksPath` to `.githooks`. The commit-msg hook checks each proposed message using the pinned local commitlint installation. Run `npm run lint:commits` to check the full history reachable from HEAD. GitHub Actions runs that history check on pushes and pull requests once the repository is published.

All new agent-authored commits must use Conventional Commits. Use a lowercase type, an optional scope in parentheses, an optional `!` for a breaking change, then a colon, a space and a specific summary. Use `feat` for new behavior, `fix` for a correction, and an appropriate type such as `docs`, `test`, `refactor`, `build`, `ci`, `perf` or `chore` for other work. For an incompatible change, explain the impact and migration in a `BREAKING CHANGE:` footer separated from the body or header by a blank line. These messages are the input for future changelog generation. [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) · [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version)

Examples include `fix(midi): refresh the send motor after a Studio edit` and `docs(handoff): record Artist Mix port findings for the Dell`. Use a feature or fix subject only when the commit actually delivers that behavior. A machine switch is a checkpoint. Version bumps and release tags belong to a separately requested release.

## Repo-local skills

Choose the guide that matches the failing part of the signal path. Each guide is also readable directly from a fresh clone.

| When the task is about | Skill |
|---|---|
| Claiming an S3 or Artist Mix, a silent EuControl port, or verifying a Main fader in both directions | [dmix-surface-check](.agents/skills/dmix-surface-check/SKILL.md) |
| Studio and Fader Control selecting different destinations, or a send motor updating only on recall | [dmix-send-follow](.agents/skills/dmix-send-follow/SKILL.md) |
| A regression in the custom bridge, its Studio reader, or its simulated hardware tests | [dmix-bridge-debug](.agents/skills/dmix-bridge-debug/SKILL.md) |

### Updating skills as we learn

Any repo-local skill can evolve as hardware tests, software updates, or operator feedback change what we know. When a finding changes a procedure, tell the operator which skill you would update, what you would change, and why. Get the operator’s permission before editing the skill or its bundled helpers. An explicit request to make that change already grants permission for it.

Once approved, update the affected steps, link the supporting journal entry or test where available, and verify the revised instructions. Keep model-, platform-, and version-specific findings scoped to the setup that was tested.

## Starting without hardware

From the repository root, with Node 24 and Python 3 installed:

```sh
node --test tests/*.test.ts
python3 tests/studio-groups_test.py
(cd windows-views && go test ./...)
```

The Go module declares its minimum Go version in `windows-views/go.mod`. The macOS tests use temporary MIDI substitutes for worker tests. Running the test suite does not require launching a live bridge. On macOS with the Xcode command line tools, build the helpers and diagnostic into the ignored build directory:

```sh
./build-midi-pipe.sh
./build.sh "$PWD/.build/dMix Surface Diagnostic.app"
```

The Windows x64 kit is built by `./build-windows-midi.sh` with Go, Python and MinGW-w64. Build the Studio reader on Windows using the included batch file. A cross-build establishes compilation only. Windows-specific Go tests can be run in the module directory on Windows. The manual bank command and Studio/View flags are documented in [Windows setup](docs/windows.md). The TM30 launcher names refer to installed, site-specific wrappers. A fresh clone needs its own desk, allocation identity and port names. The lab used a split allocation and firmware 2.0.4.

## Keeping project memory useful

- Date each hardware result and identify the surface, host, app version, mode, target, direction and evidence.
- Record what the operator saw separately from desk readback, MIDI output, software simulation and offline code inspection. Capture the desk value before and after a live write. A successful MIDI send alone does not prove motor travel.
- Prefer the vendor’s existing MCU implementation. Keep both macOS and Windows 11 in scope. The operator wants dependable console control at show speed, independent of UI zoom and screen coordinates. Avoid running two programs that can write from the same surface at once.
- For another workstation, rediscover the actual MIDI endpoints and current console state. Keep local sessions, credentials, EuControl backups, device-specific allocation IDs, vendor installers and personal screenshots outside Git. Commit small project-owned diagnostics or narrowly scoped evidence when they explain a result.
