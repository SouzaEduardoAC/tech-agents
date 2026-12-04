---
name: tech-agents
description: >-
  Automatic SDLC playbook router and deterministic execution driver for the tech-agents MCP harness.
  Activate BEFORE planning, researching, auditing, reviewing, or writing code whenever a request involves
  product discovery or PRDs, backlog refinement, feature development, component or endpoint scaffolding,
  bug fixes, PR or diff reviews, architecture consultation or trade-off debates, codebase health or tech-debt audits,
  security or compliance audits (GDPR, LGPD, HIPAA, SOC2), event-driven workflow automation, deep tech research,
  executive business synthesis, Logseq documentation sync, or AI instruction file (AGENTS.md, CLAUDE.md, GEMINI.md) alignment.
  Routes prompts across all 15 playbooks, 11 stateless cognitive lenses (lens_prompt), or direct execution using tiered autonomy.
---

# Tech Agents — Automatic Playbook Router & V3 Execution Loop

Use this skill to route software engineering, product, architecture, compliance, research, and documentation tasks through the `tech-agents` MCP server (`@souzaeduardoac/tech-agents`) and drive its deterministic state machine safely.

---

## Step 0: Workspace & Active Session Check

1. **Always pass `cwd`**: Pass the active project workspace root path as `cwd` on every `tech-agents` MCP tool call so `.squad-state-[branch].json` stays isolated per repository and git branch.
2. **Check for active session resumption**:
   - If the user is replying to a paused checkpoint (e.g., *"approved"*, *"proceed"*, *"looks good"*, *"continue playbook"*, *"status"*), call `playbook_status({ cwd })` first instead of starting a new playbook.
   - If an active incomplete playbook already matches the conversation, resume at **Step 3 (Execution Loop)** below.
3. **Lazy MCP loading (Antigravity / MCP clients)**: If `tech-agents` tools are lazy-loaded, invoke them directly via your MCP caller (`ServerName: "tech-agents"`). You do **not** need to call `list_agents` or `playbook_list` first because the full 15-playbook catalog is below.

---

## Step 1: Tiered Autonomy Routing Policy

Classify the user's request into one of three tiers before taking action:

### Tier 0 — Direct or Stateless Lens (No Playbook State Machine)
- **Direct Execution (No MCP call)**:
  - Pure codebase lookups (*"where is X defined?"*, *"explain this function"*), git/CLI operations (*"switch to main and pull"*), or trivial 1-line typo/constant edits with zero architectural or behavioral risk.
- **Stateless Cognitive Lens (`lens_prompt`)**:
  - Small single-file tweaks (< 15 lines), quick ad-hoc code snippet reviews, or focused single-turn questions that benefit from domain guardrails and auto-detected stack standards without creating artifacts or human approval gates.
  - Call `lens_prompt({ lens: "<lens_name>", task: "<user_task>", context: "<optional_diff_or_snippet>", cwd })`.
  - **11 Available Lenses**: `quicky` (fast surgical tweaks), `architect`, `backend`, `frontend`, `mobile`, `po`, `qa`, `compliance`, `researcher`, `automata`, `council`.

### Tier 1 — Auto-Start Playbooks (13 Focused Playbooks — Start Immediately)
- When the prompt clearly maps to one of the **13 Tier-1 playbooks** in Step 2:
  1. State which playbook you are launching in **one brief sentence**.
  2. Immediately call `playbook_start({ playbook: "<id>", goal: "<goal>", cwd })` followed by `playbook_step({ cwd })`.
  3. Do **not** ask permission to start Tier-1 playbooks.

### Tier 2 — Confirm-First Heavy Playbooks (Ask Before Starting)
- Propose the playbook in 1–2 sentences and **wait for user confirmation** before calling `playbook_start` when:
  1. The request maps to **`feature_dev`** (full 7-step SDLC with up to 6 human gates: PRD -> Analysis -> Architecture ADR -> Conditional Compliance -> Implementation -> Acceptance -> PR). Mention `component_scaffold` (2 steps) as a lighter option if the scope could fit a single module.
  2. The request maps to **`council_debate`** (3-step symmetrical Thesis -> Antithesis -> Synthesized ADR debate). Mention `consultation` (1 step, 0 gates) if the user may only want quick advisory input.
  3. Intent is genuinely split between two playbooks (e.g., `product_discovery` vs `technical_refinement`).
- *Exception*: If the user explicitly names the playbook (e.g., *"run `feature_dev` for..."* or *"start a council debate on..."*), auto-start immediately without re-confirming.

---

## Step 2: The 15-Playbook Decision Matrix

### A. Quick Intent Tree
```text
User Request
├── Trivial lookup / CLI op / 1-line typo? ──────────────────────> Tier 0: Direct
├── Small single-turn tweak or snippet check? ───────────────────> Tier 0: lens_prompt (e.g., "quicky")
│
├── Product & Stakeholder Alignment (No code)
│   ├── Interview user & write schema-validated PRD / backlog story? > product_discovery     [Tier 1]
│   └── Translate tech architecture / API specs for executives? ─────> business_synthesis    [Tier 1]
│
├── Architecture, Research & Audits
│   ├── Confront a ticket/PRD with codebase for task breakdown? ─────> technical_refinement  [Tier 1]
│   ├── Quick non-coding architecture brainstorming / trade-offs? ───> consultation          [Tier 1]
│   ├── High-stakes architectural fork needing multi-angle ADR? ─────> council_debate        [Tier 2 - Confirm]
│   ├── Empirical library/vendor benchmarking with citations? ───────> deep_research         [Tier 1]
│   ├── Whole-repo tech debt, test/linter health & remediation plan? > codebase_health_audit [Tier 1]
│   └── Regulatory/privacy/threat audit (GDPR/LGPD/HIPAA/SOC2)? ─────> security_audit        [Tier 1]
│
├── Engineering & Automation
│   ├── Build one isolated endpoint, service, CLI cmd, or UI widget? > component_scaffold    [Tier 1]
│   ├── Reproduce a bug with a failing test & apply minimal patch? ──> bug_fix               [Tier 1]
│   ├── Review a Pull Request, branch diff, or staged changes? ──────> pr_review             [Tier 1]
│   ├── Build webhooks, n8n flows, queues, or resilient event DAGs? ─> workflow_dev          [Tier 1]
│   └── End-to-end net-new feature (PRD -> ADR -> Code -> PR)? ──────> feature_dev           [Tier 2 - Confirm]
│
└── Documentation & AI Context Hygiene
    ├── Audit/reconcile AGENTS.md, CLAUDE.md, GEMINI.md vs codebase? > anchor_sync           [Tier 1]
    └── Synchronize full Logseq knowledge graph & symbol registry? ──> full_sync             [Tier 1]
```

### B. Complete Catalog & Disambiguation Rules (All 15 Playbooks)

| Playbook ID | Tier | When to Trigger | Disambiguation (Choose This Over Alternatives When...) | Steps | Gates |
|---|---|---|---|---|---|
| `product_discovery` | Tier 1 (Auto) | Brainstorm, run 5-phase PO interview, clarify scope, and write a PRD for Jira/Azure Boards/Linear | User needs *requirements & Gherkin stories* shaped, with **zero code** generated | 2 | `prd` |
| `business_synthesis` | Tier 1 (Auto) | Explain technical specs, schemas, or architecture in executive / business value terms | Audience is non-technical stakeholders, PMs, or leadership | 2 | `stakeholder_review` |
| `technical_refinement` | Tier 1 (Auto) | Confront an existing backlog card or PRD with the codebase to produce feasibility & task sizing | Requirements already exist; team needs an *implementation plan* before coding | 2 | `plan` |
| `consultation` | Tier 1 (Auto) | Open-ended architecture Q&A, pattern advice, or design rubber-ducking | Conversational exploration with **no code edits** and **no formal ADR ceremony** | 1 | None |
| `council_debate` | Tier 2 (Confirm) | Resolve major architectural forks via 3-perspective debate (Thesis -> Antithesis -> ADR) | High-stakes irreversible decision requiring security/product counter-arguments | 3 | `council_synthesis` |
| `deep_research` | Tier 1 (Auto) | Empirical benchmarking, library comparison, or vendor evaluation with primary citations | Needs external/documentation evidence and comparative matrix rather than opinion | 2 | `scope` |
| `codebase_health_audit` | Tier 1 (Auto) | Scan technical debt, execute linters/tests, check architecture boundaries, prioritize fixes | Broad repository health & maintainability audit (not purely regulatory) | 3 | `health_report` |
| `security_audit` | Tier 1 (Auto) | GDPR, LGPD, HIPAA, SOC2 compliance audit, threat modeling, and dependency vulnerability scan | Focus is security posture, PII/PHI data flows, auth boundaries, or compliance | 2 | `audit_approval` |
| `component_scaffold` | Tier 1 (Auto) | Build and test-verify a single isolated endpoint, service, module, or UI component | Scope fits 1 well-bounded unit without needing a full PRD + ADR + acceptance cycle | 2 | `execution` |
| `bug_fix` | Tier 1 (Auto) | Diagnose a defect, write/run a failing reproduction test, patch minimally, verify green tests | Fixing broken behavior or regressions (prefer over `quicky` whenever tests apply) | 3 | `fix_verification` |
| `pr_review` | Tier 1 (Auto) | Review a PR URL, branch diff, or local changes against stack guardrails and test standards | Auditing code diffs for bugs, regressions, security issues, and commit hygiene | 2 | `review_signoff` |
| `workflow_dev` | Tier 1 (Auto) | Design and build event-driven workflows (n8n, webhooks, queues, retries, idempotency) | Primary artifact is asynchronous integration / automation orchestration | 3 | `discovery`, `execution` |
| `feature_dev` | Tier 2 (Confirm) | Deliver a cross-cutting or net-new product capability end-to-end from PRD to clean PR | Multi-layer feature needing requirements, architecture ADR, TDD code, and PO validation | 7 | `prd`, `discovery`, `plan`, `compliance`*, `execution`, `acceptance` |
| `anchor_sync` | Tier 1 (Auto) | Audit and reconcile `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.cursorrules`, or copilot instructions | Fixing stale AI context files or confirming `Code -> Docs` vs `Docs -> Code` migrations | 2 | `anchor_direction`, `anchor_approval` |
| `full_sync` | Tier 1 (Auto) | Synchronize repository documentation, Logseq graph pages, and global symbol registry | Exhaustive project-wide documentation sync rather than AI instruction files alone | 2 | `sync_approval` |

*\*Note: In `feature_dev`, the `compliance` step and gate are conditional (`when`) and automatically skipped unless auth, security, PII, payment, or regulatory keywords/files match.*

---

## Step 3: Deterministic V3 State-Machine Execution Loop

Once a playbook is selected (and confirmed if Tier 2), drive the state machine strictly in this order:

1. **Initialize Session**:
   ```json
   playbook_start({
     "playbook": "<playbook_id>",
     "goal": "<concise user goal>",
     "feature": "<optional-kebab-slug>",
     "cwd": "<workspace_root>"
   })
   ```
2. **Fetch Active Step Instructions**:
   ```json
   playbook_step({ "cwd": "<workspace_root>" })
   ```
   - Adopt the injected **Cognitive Lens** (`lens: auto` automatically resolves `mobile`, `frontend`, or `backend` from workspace markers).
   - Respect **Scoped Toolbox** boundaries (e.g., do not modify source code during `fs_read`-only analysis steps).
   - Review any injected **AI Anchor Audit** warnings so stale AI docs do not override living codebase patterns (or vice versa during active migrations).
3. **Perform Step Work & Write Required Artifacts**:
   - If `playbook_step` specifies an `output_artifact` path (e.g., `docs/pages/<feature>-prd.md`), create that exact file before advancing.
   - **Schema Compliance Tip (`soft_checks`)**: When `## Output Artifact Schema Requirements` appears in the step prompt, embed a fenced `json` (or `yaml`) block inside the Markdown artifact containing all required schema keys and types so deterministic `validateSchema` checks pass on the first run.
   - **Interactive Steps**: For interview steps (such as Step 1 of `product_discovery` or `feature_dev`), ask the user your elicitation questions, wait for their answers, and only write the final artifact once answered.
4. **Run Deterministic Local Checks**:
   - Before requesting gate approval or advancing on any step with `hard_checks` (tests, linters, typecheck, `git:clean`) or `soft_checks` (JSON schema), run:
     ```json
     playbook_run_checks({ "cwd": "<workspace_root>" })
     ```
   - If `pass: false`, fix the code, tests, git working tree, or artifact schema violations and re-run `playbook_run_checks` until `pass: true`.
5. **Enforce Human Approval Gates (CRITICAL — NEVER SELF-APPROVE)**:
   - Check if the active step has a `gate` (`gate: "<gate_key>"`):
     - **If `gate` is `null` / absent**: Proceed directly to Step 6 (`playbook_advance`).
     - **If `gate` is present**:
       1. Call `request_approval({ "gate": "<gate_key>", "artifact_path": "<path_if_any>", "summary": "<concise review summary>", "cwd": "<workspace_root>" })`.
       2. **HARD STOP**: Present the artifact/summary to the user and **end your turn immediately**.
       3. **NEVER call `pipeline_approve` in the same turn as `request_approval`** or without explicit human sign-off in chat.
       4. **On the next turn after explicit user approval**:
          - *Standard mode*: Call `pipeline_approve({ "gate": "<gate_key>", "cwd": "<workspace_root>" })`, then proceed to Step 6.
          - *Strict mode (`--strict-human-gates`)*: `pipeline_approve` is disabled over MCP. Ask the user to run `npx @souzaeduardoac/tech-agents approve <gate_key>` (or `tech-agents approve <gate_key>`) in their terminal, then verify with `check_gate({ "gate": "<gate_key>", "cwd": "<workspace_root>" })` before Step 6.
6. **Advance the State Machine**:
   ```json
   playbook_advance({ "cwd": "<workspace_root>" })
   ```
   - If `playbook_advance` reports a next active step, immediately call `playbook_step({ "cwd": "<workspace_root>" })` and repeat Steps 3–6.
   - When `playbook_advance` reports completion (`🎉 Playbook completed successfully!`), summarize the delivered outcomes and artifacts for the user.
