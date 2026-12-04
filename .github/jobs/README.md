# Jobs

One file per job. A job is the plan one conversation thread is carrying out: a numbered list of items, in the order the thread will finish them. Each file is written **only by the thread that owns it**, so threads running in parallel never edit the same file.

The board (`/specs` on `canvas-server.cjs`, or the in-app Scaffold) shows every active job as a card — what each thread is on now, how far along it is, and which spec items it holds. Each thread also ends its replies with its job's status, so you can follow it from the conversation too.

The format and the rules are in [`.github/instructions/jobs.instructions.md`](../instructions/jobs.instructions.md).

```markdown
---
title: Find the cursor, then point by absolute HID
thread: worktree naughty-bhabha
status: active
started: 2026-12-04 09:40
---

1. [x] brain-relocation › 1.1 Locate the pointer in a bridged frame
2. [~] brain-relocation › 1.2 Validate on a disjoint sample
3. [ ] Note the new descriptor in the bridge README
```

These files are per-checkout working state, so this folder's `.gitignore` keeps them out of git. To commit them — say, so a team can see each other's jobs — delete the `*` line in that `.gitignore`.
