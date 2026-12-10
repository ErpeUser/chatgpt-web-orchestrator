# Independent review of the 76 Studio requirements

Date: 2026-12-09. Target: Universal Visual Workflow Studio 0.3.1 in the isolated `the development worktree` worktree. Requirement source: the user-approved `the visual workflow requirements`.

## Reading the result

This is a source-coverage review, not a release acceptance certificate. **Implemented** means the relevant production path exists and has identifiable source anchors. It does not imply that a real browser, an installed archive, a ChatGPT account, or Space has passed. **Partial** identifies a concrete remaining scope or UI gap. **Unverified** identifies a requirement whose outcome needs evidence unavailable to this review. **Missing** would mean that no relevant implementation was found.

The review compares the current remote worktree with the parent's `studio-mirror` runtime and `visual_ui_work` UI sources. The final remote read confirmed manifest 0.3.1, the manual-policy, checkpoint-binding, honest-observation and automation-control fixes, and the updated 0.3.1 documentation. The final package must be rebuilt from the fully synchronized source. Historical acceptance counts and previous-version evidence have not been treated as current evidence.

Source coverage: **71 implemented, 2 partial, 3 unverified, 0 missing**. The partial items are #71 and #72; the unverified items are #46, #68 and #74. These counts describe the matrix below, not passed release tests. Requirement #8 asks for gradual consolidation; preserving its compatible legacy path does not require an unrequested complete migration.

### Material findings and limits

1. **Do not declare installed or live acceptance.** The visual browser fixture has thirteen targeted checks, but it has not executed successfully in this environment. No current graph screenshots or authenticated native ChatGPT/Space end-to-end proof are available. The parent subsequently verified the final 30-file archive and all428 Node tests. The 172-row gate remains incomplete:92 PASS,60 PARTIAL,20 BLOCKED.
2. **The handoff freshness defect is fixed in the newer runtime.** The former per-agent checkpoint string could be reused for a different task. `browser-runner.js::observe/beginHandoff` now binds cached checkpoints to ticket, step, generation and scope and prefers the current run's checkpoint. The final archive must contain that version.
3. **The false generating state is fixed in the newer adapter.** `browser-page.js::observe` now returns the observed IDLE state when an incomplete answer is present without a generation signal; it no longer invents GENERATING. UI `displayStatus` presents an unconfirmed current state as unknown.
4. **Manual/automatic policy is now a real execution setting.** `pipeline.js::executionFor` resolves step > agent > closest configured group > project > AUTO. UI settings expose inherit/AUTO/MANUAL, group copy retains the setting, and the runner checks the policy before reservation, delivery and final authorization. Explicit single-step execution supplies the manual approval. AI plan edits cannot remove or automate an existing manual requirement.
5. **The requested interface corrections are implemented:** `M::countAgents` counts each configured chat once, with its priority rule documented in the overview tooltip and code; `V::StepEvidence` falls back to the saved workflow reference. The node context menu now reaches the same insertion preview, with a choice among existing outgoing branches. The selected-step inspector edits the assigned chat budget through the existing plan-save validation path.
6. **Keep the access distinction precise.** The manifest grants narrowly scoped ChatGPT host access and the adapter uses native visible controls, with a manual fallback. That proves neither stable provider support for DOM automation nor the account's native Space capabilities. Those require the actual permitted account and live evidence (#68).
7. **Documentation is updated for 0.3.1.** The final remote read confirmed updates to `source-audit.md`, `permissions.md` and `picker-provenance.md`. Historical manual-mode findings remain separate from the new runtime description; they are not current installed/live evidence or a new task-approval requirement.

## Source key

All repository paths below are relative to the isolated worktree.

| Key | File |
|---|---|
| P | `orchestrator/pipeline.js` |
| V | `orchestrator/visual-workflow.jsx` |
| M | `orchestrator/visual-workflow-model.mjs` |
| S | `orchestrator/visual-workflow-sources.jsx` |
| UI | `orchestrator/workflows-ui.js` |
| R | `orchestrator/browser-runner.js` |
| D | `orchestrator/browser-page.js` |
| W | `orchestrator/browser-worker.js` |
| B | `orchestrator/browser-binding.js` |
| Gate | `scripts/verify-orchestrator-release.mjs` |
| Package | `scripts/package-orchestrator.mjs` |
| Research | `docs/orchestrator/source-audit.md`, `docs/orchestrator/picker-provenance.md`, `.studio-work/reuse-research.md` |

## Coverage matrix

### A. Reuse and integration

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 1 | Implemented | Research records targeted current commits/releases/fixes, including newer YOLO forks, Prompt Stacker fixes, Oracle controls and graph packages. This review checks the recorded research and integration, not a second independent internet survey. |
| 2 | Implemented | Research explicitly covers YOLO, Evolution404, Handoff, Prompt Stacker, AI Auto Continue, chatgpt.js, Carry On and other candidates. Non-OSS Carry On was not copied. |
| 3 | Implemented | D uses `YOLOPlatforms` composer/visibility/send-button helpers; P uses `Lifecycle`; `picker.js` contains attributed native-control code. Existing conservative draft and receipt checks remain around those helpers. |
| 4 | Implemented | Package includes selected YOLO helpers, the small picker/adapter integration and the existing graph dependencies, rather than installing several competing extension runtimes. |
| 5 | Implemented | Research pins source/license/maintenance findings; `Package::buildVisualAssets` generates notices for bundled graph dependencies. Candidate checks and reasons for declining unsuitable send loops are recorded. |
| 6 | Implemented | `core.js`, P, `store.js`, D and W reuse suitable YOLO identity/storage/lifecycle/composer behavior. Its blind queue-send and generic rollover routing are deliberately not imported; Research explains the incompatibilities. |
| 7 | Implemented | `picker.js` uses the actual local Tampermonkey model/effort controls, with source hash and MIT attribution in `picker-provenance.md`; it is in `Package::extensionFiles`. |
| 8 | Implemented | Generic pipelines are consolidated behind P and the existing store; graph and browser execution use that same path. Compatible legacy roles/UI remain in `core.js`, `ui.js` and `index.html`. This satisfies gradual consolidation without claiming a complete legacy migration. |
| 9 | Implemented | `Package::extensionFiles/upstreamFiles/buildVisualAssets` ships the helpers used by `launch.js`, W and D. Current manifest/injection imports can be traced to real package entries, not only fixtures. |

### B. Flexible pipeline

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 10 | Implemented | P's normalized agents/steps/groups and `apply` dispatcher form the common generic execution path; all graph saves and runtime actions use it. |
| 11 | Implemented | `P::normalize/dependencyStates/inspect` support dependency graphs, concurrency, conditions, events and resource constraints together. |
| 12 | Implemented | `P::dependencyStates/inspect` wait only for selected prerequisites. `workflow-studio-pipeline.test.js` includes an ANY/parallel-result case that leaves unrelated work running. |
| 13 | Implemented | P implements ALL/ANY and SUCCESS/FAILURE/DONE/RESULT conditions; output route values select explicit successors. `V::EdgeInspector` edits those conditions. |
| 14 | Implemented | `P::ancestry/normalize` support nested group semantics; `M::copyGroup` and `V::ReuseGroup` reuse subtrees with destination-agent mapping. External unresolved references are rejected explicitly. |
| 15 | Implemented | `P::advanceCycles` supports successful step/group repetitions separately from bounded technical attempts; archived receipts preserve cycle history. |
| 16 | Implemented | `P::advanceCycles` uses confirmed output routes, repeat conditions, remaining authorized budgets and bounded repeat counts. ChatGPT supplies the semantic judgment about remaining work. |
| 17 | Implemented | `P::scope/restoreCycles/currentInputs` bind events, results and reservations to iteration/group cycle; old scope output cannot release a later iteration. |
| 18 | Implemented | `P::normalize` accepts arbitrary configured agent/step arrays and project bindings. example project is a template, not the generic schema. Per-chat uniqueness still applies. |
| 19 | Implemented | `P::edits/revise` permit live plan changes, prioritization and changed grouping/concurrency. `V::save` previews affected active work through the same API. |
| 20 | Implemented | `P::edits/revise` retain unaffected receipts and defer affected work to a safe transition. Deferred edits survive handoff and restore in the added invariant tests. |
| 21 | Implemented | `P::normalize/routeAvailable/inspect` validate combined prompt/dependency cycles, repeat barriers, duplicate chat ownership, resources, budget and concurrency. |

### C. Prompt and result sources

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 22 | Implemented | `P::promptInputs` composes static text, templates, references and successful results. `S::PromptSources` also creates an ordinary generator step; Space instructions travel as references. |
| 23 | Implemented | `S::PromptSources` can select an existing agent as a generator; multiple RESULT edges can use that ordinary step's output. No dedicated generator runtime is introduced. |
| 24 | Implemented | RESULT inputs are separate from `needs`; `M::changeConnection` keeps prompt and execution links distinct. Cross-group inputs are allowed subject to cycle/freshness checks. |
| 25 | Implemented | `P::promptInputs` combines base instructions, ordered sources and scoped structured variables; `S::PromptVariables` edits the variables without raw IDs. |
| 26 | Implemented | Multiple RESULT sources compose into one input after each required source is confirmed. Pipeline and browser-runner tests cover a result-fed parallel join. |
| 27 | Implemented | `M::withTemplateSource` distinguishes copied templates from cross-project links; `P::templateFor/currentInputs` invalidates an obsolete linked reserved draft. |
| 28 | Implemented | `P::promptInputs` prefers output references over inline text, bounds individual/composed content, and selects configured sources. The extension does not mirror entire chat transcripts. |
| 29 | Implemented | Static/template/reference sources are composed locally. Only an explicitly configured generator step creates a model turn through normal accounting. |
| 30 | Implemented | `P::promptInputs/currentInputs` check source success, ticket freshness, optional target restrictions, template version, required variables and permissions before delivery. |
| 31 | Implemented | Missing/stale/unusable sources block readiness; `P::edits` rejects AI expansion of budgets, permissions, fallback policy, concurrency or an existing manual execution requirement. |

### D. Graph editor

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 32 | Implemented | `V::GraphStudio` is the primary workflow surface. React Flow 13.0.3 and Dagre 3.1.4 are pinned and the current-library choice is documented in Research. |
| 33 | Implemented | React Flow supplies canvas, connections, selection, movement and controls; `M::placeSteps` delegates layout to Dagre. Custom code only maps the application model. |
| 34 | Implemented | `V::ChatFields` uses `UI::visualActions.chats` and the existing-chat palette supports drag/drop and click addition. Manual URL entry remains a fallback. Browser interaction is unexecuted here. |
| 35 | Implemented | `V::GraphStudio/StepInspector/EdgeInspector` and M expose movement, agent replacement, links/removal, insertion, selected-step copying and grouping. |
| 36 | Implemented | `V::previewInsertion` and edge-hover preview show the precise route before applying `M::insertOnConnection`; prior branch conditions are retained. The geometry/drag fixture still needs an actual browser. |
| 37 | Implemented | React Flow multiselect plus `M::applyNodeMoves/moveToGroup/copyGroup` support combined movement, nested parents and subtree reuse. Group execution settings survive copying. |
| 38 | Implemented | `M::placeSteps` supports TB/LR; `V::GraphStudio/toggleGroup` supports automatic layout and collapse; React Flow Controls supply zoom/pan. |
| 39 | Implemented | Layout is stored separately from P; `M::applyNodeMoves` changes positions only. Dependency edits use explicit connection/configuration operations. |
| 40 | Implemented | `V::visualGraph` builds visually distinct dependency and prompt edges with visibility filters; `EdgeInspector` shows the selected edge kind and condition. |
| 41 | Implemented | V's node menu has prompt edit, agent swap, result/connection actions, insertion, copy, pause and chat opening. The insertion action calls existing `previewInsertion`; multiple outgoing branches are selectable in the same preview dialog. |
| 42 | Implemented | `UI::openPlan` imports ChatGPT-produced normalized plans; `R::observe` applies `feedback.plan` only from explicitly selected supervisors through `P::edits/revise` with AI restrictions and deferred conflicts. No separate execution engine is created. |
| 43 | Implemented | `V::remember/historyStep` handle configuration/layout history only; layout-only undo preserves newer configuration. Sending and budget consumption are never replayed or reversed by history. |
| 44 | Implemented | `V::save` displays affected active/invalidated steps from `P::edits`; layout storage has no structural confirmation. Unrelated running work remains intact. |

### E. Interface

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 45 | Implemented | Manifest `options_ui.open_in_tab`, `launch.js` and `index.html` open the full Studio tab; the graph is not squeezed into a popup. |
| 46 | Unverified | V/CSS reuse existing tokens and React Flow controls, with compact cards and panels. No successful current screenshot/browser inspection exists to establish visual quality, overflow or real responsive behavior. |
| 47 | Implemented | `V::StepCard` shows agent, short task, state and the main blocker; detailed prompt/evidence stays outside the card. |
| 48 | Implemented | `V::StepInspector/StepEvidence` expose prompt, Thinking, the selected chat's editable budget and used count, sources, conditions and evidence in the side panel. Budget changes use `GraphStudio::remember/save` and the existing P validation; advanced JSON remains available for diagnostics. |
| 49 | Implemented | `index.html` keeps diagnostic/JSON actions in advanced details; the default graph labels use human task/agent names. Technical IDs remain available for import/debugging. |
| 50 | Implemented | `S::PromptSources` filters task/chat/group names and lists templates/results/known references. Unknown external Space pages still need a user-supplied reference; there is no native Space search. |
| 51 | Implemented | `P::normalize/expected`, `preferences.js::resolve` and template linking provide defaults and inherited project/group/agent/step preferences; V fields support inherited values. |
| 52 | Implemented | Existing theme tokens and V CSS support light/dark; React Flow keyboard behavior and V menu/history handlers cover selection, actions and undo/redo. Actual visual/accessibility exercise remains outstanding. |

### F. Live graph

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 53 | Implemented | `V::visualGraph` overlays runtime rows on the same saved/draft plan used by the editor. There is no separate duplicate status graph. |
| 54 | Implemented | `M::displayStatus` separates fresh observed THINKING/GENERATING from waiting/reserved/delivered/paused/blocked/unknown states. D supplies technical observations; real native selector compatibility remains unverified. |
| 55 | Implemented | `V::visualGraph` maps dependency MATCH/WAITING/SKIPPED and actual active sources to edges; cards display named unmet prerequisites and missing events. |
| 56 | Implemented | `V::StepEvidence` uses the saved task and runtime cycle, timestamps, proof and selected model/effort. A selected effort is labeled last verified rather than asserted to be a perpetual live value. |
| 57 | Implemented | `M::countAgents` counts each configured chat once: fresh observed activity > blocker/error/uncertain delivery > unknown/stale > open > all success/skipped. Unassigned chats are open. `V::Stats` documents this rule and uses saved approved budgets. |
| 58 | Implemented | `V::localChatLink/StepEvidence` open chat, step/output references and URL checkpoints; non-URL checkpoints are readable. The saved `plan.reference` is inherited when the step has no own reference; a browser assertion covers that case. |
| 59 | Implemented | `M::displayStatus` rejects stale/future/missing observation freshness and invents no percent complete. Latest `D::observe` no longer labels idle answer text as generation; final sync must retain this fix. |
| 60 | Implemented | `V::retainUnchanged` and memoized cards retain unchanged node/edge objects; freshness uses expiration timers. D uses debounced MutationObserver events with a bounded heartbeat rather than aggressive polling. |

### G. Planning, Thinking and recovery

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 61 | Implemented | `P::executionFor`, V's `ExecutionField`, `M::copyGroup`, and R's dispatch/authorization checks implement inherited manual/automatic choices. Mixed choices plus optional authorized supervisor feedback provide hybrid operation; reviewer/Space are optional. |
| 62 | Implemented | R delivers configured instructions/references and accepts bounded structured result/plan feedback; P stores execution configuration, receipts and necessary output metadata. Semantic planning stays with the chat. Actual Space read/write capability is unverified. |
| 63 | Implemented | `P::expected`, preference layers, `D::prepare/send` and `picker.js` resolve and re-read actual model/effort immediately before managed sends. Mismatch blocks. Real current picker compatibility remains unverified. |
| 64 | Implemented | `Lifecycle`, YOLO platform helpers and attributed selector/picker integrations are reused. Research explains why generic upstream rollover, blind send and absolute Thinking timeouts are unsuitable; the required ticket-bound adapter remains custom. |
| 65 | Implemented | `D::status/observe` distinguish active generation from confirmed quiet; `R::observe` permits bounded quiet recovery, reloads before handoff, and never reloads a reported long Thinking run. Native observations need live validation. |
| 66 | Implemented | `P::handoffSource/handoff`, `R::beginHandoff/advanceHandoff`, and `B::accepts` retain logical task/scope/budget/preferences and preserve project/standalone routing. Bootstrap and continuation are charged separately; no stale checkpoint relabeling in the latest runtime. |
| 67 | Implemented | R persists intent/ARMED phases, reconciles exact tickets and does not resend unknown delivery; W reattaches after startup/tab changes; P restores consumption/scope and distinguishes automatic technical pauses from manual pauses. Actual crash/browser recovery remains unverified. |
| 68 | Unverified | Native-control automation has scoped host permission and guard/fallback paths, but authenticated access, provider-supported behavior and native Space read/write rights have not been demonstrated for the final package/account. OSS existence or a manifest grant is insufficient evidence. |

### H. Defects and verification

| # | Status | Concrete coverage / remaining limit |
|---|---|---|
| 69 | Implemented | `Gate::validateAcceptance` enforces level floors for every result and exact allowed observed test references; `verifyLiveReceipts` checks a trusted Ed25519 attestation bound to case/version/archive/native readback. Gate regressions include false synthetic-to-live promotion. |
| 70 | Implemented | `P::restoreConsumption/readTicket/restoreCycles/restoreBootstraps` reconcile sequence, per-agent consumption and retained receipt ownership. Contradictory budget reset and prior-cycle result imports have regression coverage. |
| 71 | Partial | The 172-case policy remains enforced and historical limitations are retained. The current-version registry, exact archive binding and all previously open required evidence are not closed by this source review. |
| 72 | Partial | Targeted model, pipeline, runner and worker regressions cover source composition, joins, repeats, live edits, movement/insertion/copy and race cases. Thirteen actual-extension visual fixture checks exist but have not run successfully. |
| 73 | Implemented | Existing Node/public-action tests, upstream helper tests and the existing browser-fixture harness are extended. No second general test framework or exhaustive retest of unmodified graph-library internals was added. |
| 74 | Unverified | Packaging code enumerates required runtime/UI modules and the gate binds exact bytes. This review has no final synchronized archive installed-browser result or productive native end-to-end evidence; no release-complete claim is justified yet. |
| 75 | Implemented | This work used source tools, Node, PowerShell, existing Chromium/Playwright CLIs and Git. No Computer Use was used for programming or test automation. |
| 76 | Implemented | Independent implementation/audit work continued without additional user questions. Remaining environmental verification limits are explicit rather than repeatedly bypassed or represented as successful tests. |

## Evidence boundary

The final UI model suite was run and reported 10/10 successful tests. The group-execution copy/cleanup assertions and the distinct-agent aggregation test first failed and passed after their fixes. The visual fixture passes JavaScript syntax checking, scoped `git diff --check` passes, and the visual assets build through the existing esbuild pipeline. The UI report records the unsuccessful browser launches and the normal Playwright download blocked by HTTP 403; these are environment results, not browser feature passes.

The pipeline owner's current report records 93 successful Node/public-interface tests; the gate owner's report records 9 successful focused tests. Those reports are evidence of their stated local scopes, not substitutes for the parent's current full-suite and final-archive run. A signed live receipt attests the trusted observer's statement and byte integrity; it does not manufacture an observation that never occurred.

The audit itself is read-only. The parent separately requested the #61 execution-policy UI, #57/#58 overview/reference corrections and #41/#48 context-menu/inspector additions; those changes remained within the already-owned visual sources/tests and are documented above.
