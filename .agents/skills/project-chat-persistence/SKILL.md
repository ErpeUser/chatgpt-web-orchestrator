---
name: project-chat-persistence
description: Use when a role-based ChatGPT project needs a durable Space checkpoint, a new chat must resume a role, or a previous send or result is uncertain.
---

# Project chat persistence

Use the authorized project Space as the durable record. The controller maintains assignments and acceptance, each role records its work in its designated Page, and the sender tracks transport separately. Keep conversation history, artifact contents, and credentials out of browser-local metadata.

## Verify the record before acting

1. Read the current role binding, task, and last receipt from the authorized Pages. Match the stable project identifier, role, generation, task ID, and revision exactly. When a record omits the project identifier, establish it from the verified binding of its Page to the project. When binding or sending, check the stable conversation URL and visible membership in the same project.
2. Check dependencies, the existing claim, the last safe action, scope, approvals, and remaining budget. If the role, revision, or claim is disputed or the outcome of an earlier action is unclear, pause and identify the observation needed to proceed. Record `IDLE` when the role has no open assignment. Keep an existing assignment with a missing prerequisite `BLOCKED` and the role paused. Claim at most one current executable task and reuse verified evidence.
3. Use authorized first-party Pages access from the role chat or its authorized controller. Verify any required role-chat capability from that chat itself, even if a connector works elsewhere. For an authorized pilot, read the agreed marker, write the agreed block, and verify it independently. If native access is unavailable, report the exact blocked read or write and its target. Keep the checkpoint pending until verified. A browser-local draft or status proves local state only. Send through the visible bound chat or an expressly authorized first-party follow-up tool targeting that exact chat.

## Checkpoint and reconcile

- After a work segment and before handoff, write a short checkpoint on the designated Page. Include the verified identity, last completed task, current task and state, last safe action and its observed outcome, evidence links, remaining work, concrete blocker, next permitted step, existing approvals and scope, and remaining budget. Reference the artifact or receipt directly. Read the entry back against the same identity before announcing it as saved or considering another send. Use conflict checks where supported. With separate write areas, serialize competing changes and pause on conflicting claims.
- Keep `SENT`, `NOT_SENT`, and `UNKNOWN` as transport observations. On a timeout or ambiguous result, keep the same reservation and pause both resend and rollover. Reconcile transport using the operator's observation of the exact send in the bound chat. Read back the matching Space receipt to reconcile task progress. A missing or stale receipt leaves task progress unverified. Keep an independently observed `SENT` in the transport record. Verify any potentially completed side effect before replaying the next step. A draft reservation consumes budget even when the operator confirms `NOT_SENT`. A retry requires positive evidence that the earlier send did not happen, a still-executable task, existing authorization, and remaining budget.
- Record `DELIVERED` against a reviewable artifact and `BLOCKED` against a concrete missing prerequisite. The authorized reviewer records `ACCEPTED` after checking evidence against the current revision's criteria. Work marked `DELIVERED` proceeds to evidence review. An accepted task and a superseded revision each stay closed. A transport observation cannot establish any of these task states.

## Resume in a new chat

Pause the old route and reconcile its last send and safe action. The controller verifies the Space checkpoint, then approves the next generation and a higher revision of the same task ID for an open task. Record the supersession. Confirm the new chat belongs to the same project and has a stable, unique binding. Before activation, verify the new revision's Space status, scope, approval, and budget. A newly issued revision may have no receipt yet once the previous transport is reconciled. The operator activates the new chat and carries forward approvals and budget as recorded. Resume only the next permitted open step. For a delivered task, take the evidence review path. Keep the old route stopped after rebinding. If interrupted, verify the current generation before activating either chat.

Use this skill only within previously authorized access and actions. Its checkpoint and handoff workflow grants no cloud access, automatic sends, scheduled work, approvals, or authority to run local commands or operate hardware. If a necessary operation exceeds the existing scope, record the missing prerequisite and keep the affected work paused.

## Project-specific procedures

When present, use the project's procedures for exact fields and role decisions. In this repository, consult the [Space protocol](../../../docs/orchestrator/space-protocol.md) for role Pages and record fields, [rollover procedure](../../../docs/orchestrator/rollover.md) for chat rebinding, [role prompts](../../../docs/orchestrator/prompts.md) for briefings, and [permissions](../../../docs/orchestrator/permissions.md) before live access. For another project, use its confirmed roles, Pages, state labels, and approvals with the same verification and readback steps.
