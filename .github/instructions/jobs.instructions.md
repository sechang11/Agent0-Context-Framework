---
applyTo: "**"
---

# Jobs and the task board

Every spec's `tasks.md` is a board: `- [ ]` backlog, `- [~]` in progress, `- [x]` done. The board view (`/specs` on `canvas-server.cjs`, or the in-app Scaffold) reads it live. A **job** is the plan one conversation thread is carrying out — a numbered list of **items**, in the order the thread will finish them.

Together they let the person you work with follow every thread at once from the board, and follow *this* thread from the end of each of your replies. They're only worth that if you keep them current as you go, not in a batch at the end.

## Where things live

- **Job files:** `.github/jobs/<job-id>.md`, one per job, written **only by the thread that owns it**. Never edit another thread's job file.
- **Main checkout, always.** Job files and `tasks.md` are knowledge artifacts: write them in the main checkout even when you're running in a worktree, or no other thread can see them. Find it with `git rev-parse --path-format=absolute --git-common-dir` and take the parent directory.

## A job file

```markdown
---
title: Find the cursor, then point by absolute HID
thread: worktree naughty-bhabha
status: active
started: 2026-12-04 09:40
---

1. [x] brain-relocation › 1.1 Locate the pointer in a bridged frame
2. [~] brain-relocation › 1.2 Validate on a disjoint sample
3. [ ] brain-relocation › 2.1 boot.py absolute-pointer descriptor
4. [ ] Note the new descriptor in the bridge README
```

- **Numbered in completion order.** The list is the plan; the numbers are the sequence.
- **`spec › item`** links the item to that spec's `tasks.md`. Copy the item's text from there; a leading number such as `1.2` is enough when only one item in the spec starts with it. An item without `spec ›` is job-only work.
- **`thread:`** is how a person recognises this conversation: the worktree's folder name when you're in one, otherwise `main checkout` — plus anything that helps tell two threads apart.
- **`status:`** is `active`, `paused`, `done` or `dropped`.
- **The id** is the filename: kebab-case from the title, unique in the folder.

## The rules

1. **Work that changes code or specs gets a job.** Pure conversation — questions, explanations, reviews — doesn't.
2. **Plan first.** Write the job file, items numbered, before starting item 1.
3. **Check before you claim.** Before starting an item, read the other `active` job files. If one already holds that spec item, don't start it: say so and ask.
4. **One item in progress at a time.** Starting an item: mark it `[~]` in the job file *and* in the spec's `tasks.md`. Parallel work belongs in another thread, not a second `[~]`.
5. **Done means it works.** Mark `[x]` in both places when the item works and its checks pass — not when the code is merely written.
6. **Scope grew?** Put the new item where it belongs in the order and renumber the queued items behind it — finished and in-progress items never change number, so the list stays the true sequence. If it belongs to a spec, also add it as a `- [ ]` line in the right section of that spec's `tasks.md`.
7. **One active job per thread.** A new request that serves the current job's goal is a new item. One that doesn't is a new job: finish or pause the current one first.
8. **Edit only the box.** Ticking a `tasks.md` line changes the one character between the brackets. Never reword, renumber or move the line; the board finds items by their text.
9. **Stopping mid-job:** leave the job `active` with its `[~]` item and say what's left; whoever resumes it picks up there. **Pausing or dropping:** set the status, and return its `[~]` items in `tasks.md` to `[ ]` so nothing sits "in progress" with no one on it.
10. **Finished:** when every item is `[x]`, set `status: done` and keep the file. It's the record of what this thread did.

## End every reply with the job status

The last thing in every reply is this block, in Markdown (not a code block), the same shape every time:

> ---
> **Job · Find the cursor, then point by absolute HID — 2 of 4**
> ✓ Item 2 complete — 1.2 Validate on a disjoint sample
> ＋ Item 4 added — Note the new descriptor in the bridge README
>
> 1. ✓ 1.1 Locate the pointer in a bridged frame
> 2. ✓ 1.2 Validate on a disjoint sample
> 3. ◐ 2.1 boot.py absolute-pointer descriptor ← now
> 4. ○ Note the new descriptor in the bridge README
>
> *Also running: Firmware safety gate — 0 of 2 · wizardly-payne · 12m ago*

- **Header:** the job's title, then `done of total`.
- **What changed this turn**, one line each, in this order, skipping any that didn't happen: `＋ Job added — {title} ({n} items)` · `＋ Item {n} added — {text}` · `✓ Item {n} complete — {text}` · `✓ Job complete — {title}` · `⏸ Job paused — {why}` · `✕ Job dropped — {why}`. Several items finished in one turn share a line (`✓ Items 2–4 complete`). No line at all means progress on the current item without finishing it.
- **The plan:** every item with its number and state — `✓` done, `◐` in progress (marked `← now`), `○` queued. Past 8 items, compress: one line for the finished run (`✓ 1–6 done`), the in-progress item, the next two queued, then `○ …and {n} more`.
- **Also running:** one line naming the other `active` jobs in `.github/jobs/` — title, `done of total`, thread, last update. Leave it out when there are none.

**No job** (conversation only) gets one line instead:

> ---
> *No job — conversation only.*

Use `✓ ◐ ○ ＋ ⏸ ✕` exactly as shown; they're what the person scans for. Only the main conversation prints the block — never a subagent. It replaces any separate "Working on:" line: link the artifact you're editing in the in-progress item's text instead.
