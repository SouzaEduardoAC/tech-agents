# Agentic AI Framework (Universal Agent Hub)
**Standardized orchestration for specialized AI Agents across Gemini, Claude, AntiGravity, and Codex.**

[![PR Validation](https://github.com/SouzaEduardoAC/tech-agents/actions/workflows/pr-validation.yml/badge.svg)](https://github.com/SouzaEduardoAC/tech-agents/actions/workflows/pr-validation.yml)
[![Release Please](https://github.com/SouzaEduardoAC/tech-agents/actions/workflows/release-please.yml/badge.svg)](https://github.com/SouzaEduardoAC/tech-agents/actions/workflows/release-please.yml)

## 🧠 Cognitive Anchors (AI Optimized)
The primary entry points for AI agents are the **[[AGENTS.md]]** (Universal), **[[GEMINI.md]]** (Gemini CLI), and **[[CLAUDE.md]]** (Claude Code) files.
- **Efficiency**: Optimized for AI consumption to minimize token overhead.
- **Standardization**: `AGENTS.md` follows the open standard for cross-tool compatibility (AntiGravity, Cursor, Claude).
- **Graph-First**: Direct links to the Logseq-powered knowledge graph in `docs/pages/`.

---

## 🧠 Graph-First Documentation (AI Optimized)
This project utilizes a **Logseq-powered Knowledge Graph** for its documentation. 
- **Efficiency**: Optimized for AI consumption to minimize token overhead while maximizing signal precision.
- **Traceability**: Every technical claim is linked to an AST citation `(ref: symbol)`.
- **Navigation**: Start at the **[[tech-agents-graph]]** node for a full architectural deep-dive.

---

## 🚀 Installation & Updates (MCP First)

The Universal Agent Hub is designed to run primarily as a **Model Context Protocol (MCP) Server**. This configuration allows any AI assistant to dynamically call our specialized agents without needing a cloned codebase inside the target project workspace.

### 1. Register the MCP Server

Add the Agent Hub to your preferred AI environment.

#### A. Claude Code (CLI)
Run the standard MCP command:
```bash
mcp add tech-agents -- npx -y github:SouzaEduardoAC/tech-agents serve
```

#### B. Claude Desktop
Add this to your configuration file (see locations in [CLAUDE.md](file:///home/ecoza/Projects/tech-agents/CLAUDE.md)):
```json
{
  "mcpServers": {
    "tech-agents": {
      "command": "npx",
      "args": ["-y", "github:SouzaEduardoAC/tech-agents", "serve"]
    }
  }
}
```

#### C. Gemini CLI & AntiGravity
Add this to `~/.gemini/settings.json`:
```json
{
  "mcpServers": {
    "tech-agents": {
      "command": "npx",
      "args": ["-y", "github:SouzaEduardoAC/tech-agents", "serve"]
    }
  }
}
```

### 2. Install the Automatic Playbook Router Skill (Recommended)
By default, MCP servers expose tools passively — the host LLM knows the tools *exist*, but may jump straight into ad-hoc coding unless explicitly told which playbook to run. Installing the **Automatic Playbook Router Skill** (`skills/tech-agents/SKILL.md`) gives **OpenAI Codex**, **AntiGravity (AGY)**, **Claude Code**, **Cursor**, and **Windsurf** built-in SDLC routing intelligence so they automatically know **when** and **how** to call each playbook.

```bash
# 1. Install globally (recommended one-time setup for Codex, AntiGravity, and Claude Code)
npx -y github:SouzaEduardoAC/tech-agents install-skill --global

# 2. Install into a specific project workspace (adds .agents/skills, .claude/skills, Cursor .mdc, and Windsurf rules)
npx -y github:SouzaEduardoAC/tech-agents install-skill --workspace

# 3. Target specific environments (codex, agy, claude, cursor, windsurf, or all)
npx -y github:SouzaEduardoAC/tech-agents install-skill --target codex,agy --global
npx -y github:SouzaEduardoAC/tech-agents install-skill --target cursor,windsurf --workspace

# 4. Local repo symlink mode or clean uninstallation
npx -y github:SouzaEduardoAC/tech-agents install-skill --global --symlink
npx -y github:SouzaEduardoAC/tech-agents install-skill --global --workspace --remove
```

#### Target Installation Matrix
| Environment | `--global` Destination | `--workspace` Destination | Format |
|---|---|---|---|
| **OpenAI Codex** (`codex`) | `~/.codex/skills/tech-agents/SKILL.md` | `.agents/skills/tech-agents/SKILL.md` | Agent Skill (`SKILL.md`) |
| **AntiGravity / Gemini** (`agy`) | `~/.gemini/config/skills/tech-agents/SKILL.md` | `.agents/skills/tech-agents/SKILL.md` | Agent Skill (`SKILL.md`) |
| **Claude Code** (`claude`) | `~/.claude/skills/tech-agents/SKILL.md` | `.claude/skills/tech-agents/SKILL.md` | Agent Skill (`SKILL.md`) |
| **Cursor** (`cursor`) | *(Workspace-scoped)* | `.cursor/rules/tech-agents.mdc` | MDC Rule (`alwaysApply: true`) |
| **Windsurf** (`windsurf`) | *(Workspace-scoped)* | `.windsurf/rules/tech-agents.md` | Windsurf Rule (`trigger: always_on`) |

### 3. IDE Static Integration (Single-Lens / Legacy Rules)
If your IDE does not support dynamic MCP servers or Agent Skills, you can statically link an agent's core lens or skill file into your workspace:
```bash
npx github:SouzaEduardoAC/tech-agents link [agent-name|skill|mcp] [target-file]
```
*(Example: `npx github:SouzaEduardoAC/tech-agents link architect .cursorrules` or `link skill .clauderules`)*

You can also link the complete MCP Usage Guide to configure the client LLM with the proper tools usage protocol:
```bash
npx github:SouzaEduardoAC/tech-agents link mcp .clauderules # (or .cursorrules, .windsurfrules)
```

### 🔄 Keeping it Current (Automatic Updates)
When registered via `npx`, updates are fetched dynamically on launch. To force-update the server to the latest version, run the server with the `--prefer-online` flag:
```bash
npx --prefer-online github:SouzaEduardoAC/tech-agents serve
```
If you are developing locally with a cloned repository, a simple pull updates the server:
```bash
git pull && npm install
```

---

## 🏗️ V3 Pure Architecture: Agentic Engineering Harness

`@souzaeduardoac/tech-agents` v3 transitions from a prompt-compiler / persona-cosplay model into a deterministic, production-grade **Agentic Engineering Harness** designed for Gemini CLI, AntiGravity, Codex, and Claude Code.

### The 4 Primitives

```
┌────────────────────────────────────────────────────────┐
│             PLAYBOOK (State Machine DAG)               │
│               playbooks/feature_dev.yaml               │
│                                                        │
│  ┌──────────────┐     ┌──────────────┐                 │
│  │ Step 1 (PO)  │ ──> │Step 2 (Arch) │ ──> ...         │
│  └──────┬───────┘     └──────┬───────┘                 │
└─────────┼────────────────────┼─────────────────────────┘
          │                    │
          ▼                    ▼
┌──────────────────┐ ┌──────────────────┐
│  COGNITIVE LENS  │ │     TOOLBOX      │
│  (≤4 sentences)  │ │ (Scoped Perms)   │
│  lenses/po.md    │ │ [fs_read, write] │
└──────────────────┘ └──────────────────┘
          │
          ▼
┌────────────────────────────────────────────────────────┐
│               DETERMINISTIC CHECKS & GATES             │
│                                                        │
│  • Hard Checks: Local CLI commands (tests, linters)   │
│  • Soft Checks: JSON Schema artifact validation        │
│  • Human Gates: .squad-state-[branch].json approval    │
│    (Physically blocks progression if locked/failed)    │
└────────────────────────────────────────────────────────┘
```

1. **Declarative Playbooks (`playbooks/*.yaml`)**:
   Finite State Machine definitions that enforce exact SDLC steps, input/output artifacts, applicable standards, scoped toolboxes, conditional `when` step triggers, and human approval gates.
   * `feature_dev`: Full cycle engineering from PRD discovery to clean pull request (7 steps, with conditional `when` compliance step and `lens: auto` implementation).
   * `product_discovery`: Interactive requirements elicitation and formal PRD formulation for Product Managers without code generation (2 steps).
   * `technical_refinement`: Technical feasibility analysis and granular implementation planning for Tech Leads in refinement meetings (2 steps).
   * `component_scaffold`: Rapid specification and test-verified implementation of isolated components or API endpoints (2 steps, using `lens: auto`).
   * `bug_fix`: Targeted reproduction, patch application, and regression test verification (3 steps).
   * `workflow_dev`: Event-driven automation workflow design, payload mapping, and failure recovery (3 steps).
   * `deep_research`: Problem space framing, comparative empirical benchmarking, and executive research synthesis (2 steps).
   * `business_synthesis`: Technical architecture, API spec, and data schema translation into stakeholder requirements under the PO lens (2 steps).
   * `council_debate`: Symmetrical dialectical debate between architectural design and security constraints into a synthesized ADR (3 steps).
   * `codebase_health_audit`: Multi-layer diagnostic health scan (static analysis, linters, security boundary checks, and remediation plan) (3 steps).
   * `security_audit`: Threat modeling and regulatory compliance audit (2 steps).
   * `pr_review`: Diff-based static code review and automated SonarQube evaluation (2 steps).
   * `consultation`: Conversational, non-coding architecture debate and tension synthesis (1 step).
   * `full_sync`: Exhaustive Logseq graph and documentation synchronization (2 steps).
   * `anchor_sync`: Audit and reconcile present AI instruction files (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.cursorrules`, `copilot-instructions.md`) against codebase reality while safeguarding active migrations (2 steps).

2. **Cognitive Lenses (`lenses/*.md`)**:
   Hyper-concise professional stances ($\le 4$ sentences, $\le 80$ words) replacing verbose persona roleplay and eliminating up to 70% of LLM prompt bloat while sharpening domain focus. Implementation steps can set `lens: auto` (`detectPrimaryLens`) to resolve `lenses/mobile.md`, `lenses/frontend.md`, or `lenses/backend.md` from workspace files and goal context.
   * `architect.md`, `backend.md`, `frontend.md`, `mobile.md`, `compliance.md`, `po.md`, `qa.md`, `quicky.md`, `council.md`, `automata.md`, `researcher.md`.

3. **Scoped Toolboxes (`engine/toolboxes.js`)**:
   Enforces the principle of least privilege per step:
   * `fs_read`: Read-only inspection (`view_file`, `list_dir`, `find_by_name`, `grep_search`).
   * `fs_write`: Targeted modification (`write_to_file`, `replace_file_content`).
   * `git`: Branching, staging, Conventional Commits, diff inspection, PR creation.
   * `verification`: Local test runner and linter execution (`npm test`, `pytest`, `cargo test`, etc.).
   * `analysis`: AST inspection and static code analysis.
   * `search_web`: External API and documentation retrieval.
   * `context7` *(Peer MCP)*: Live dependency documentation and API contracts (`resolve-library-id`, `query-docs`).
   * `stitch` *(Peer MCP)*: UI design tokens, screen extraction, and component specs (`get_screen`, `list_screens`, `get_project`).
   * `playwright` *(Peer MCP)*: Automated browser interaction and visual regression testing (`browser_navigate`, `browser_snapshot`).
   * `sonarqube` *(Peer MCP)*: Code quality metrics, security hotspots, and quality gates (`quality_gate`, `issues`, `measures_component`).

4. **Deterministic Hard & Soft Checks (`checks/`)**:
   * **Hard Checks**: Local terminal command execution with timeout protection (`child_process.exec`). Supports explicit `cmd`, `script`, `auto_detect`, and string directives (`detect:test`, `detect:lint`, `detect:typecheck`, `git:clean`). Step advancement is **physically refused** if any test runner, linter, or git cleanliness check fails with a non-zero exit code.
   * **Soft Checks**: Recursive JSON Schema validation (`engine/check_runner.js` `validateSchema`) for generated artifacts (PRD, ADR, Audit report, Acceptance report), with schemas injected directly into `playbook_step` prompts.
   * **Approval Gates**: Structural MCP-enforced gates (`prd`, `plan`, `compliance`, `execution`, `acceptance`) in `.squad-state-[branch].json` that prevent LLMs from self-approving milestone transitions. Approve via `tech-agents approve <gate>` in the terminal (mandatory when running `tech-agents serve --strict-human-gates`, which disables MCP `pipeline_approve`) or via `pipeline_approve` in standard mode.

---

## 📖 How to Use: Automatic Playbook Routing & Workflow Guide

### How the Automatic Router Skill Works

Once both the `tech-agents` MCP server and the Router Skill are installed, you can simply describe your task in natural language — no slash commands or playbook names required:

1. **Zero-Overhead Progressive Disclosure**:
   In Codex, AntiGravity, and Claude Code, only the skill's compact YAML frontmatter is kept in context until an SDLC prompt (feature, bug, PRD, refinement, PR review, audit, research, automation, or docs sync) triggers full activation. In Cursor and Windsurf, the installer renders native `alwaysApply` / `always_on` rule headers automatically.
2. **Active Session Detection (`Step 0`)**:
   Before starting a new workflow, the LLM checks whether you are resuming or approving a paused gate (e.g., *"looks good, proceed"*) via `playbook_status({ cwd })`, keeping state isolated per repository and git branch in `.squad-state-[branch].json`.
3. **3-Tier Autonomy Classification (`Step 1`)**:
   Every prompt is classified into one of three autonomy tiers so small tasks stay fast while complex engineering gets full guardrails:
   * **Tier 0 — Direct or Stateless Lens (`lens_prompt`)**: Pure codebase questions, git/CLI ops, and 1-line typo edits run directly with zero state ceremony. Small single-file tweaks (< 15 lines) or snippet reviews call `lens_prompt` (e.g., `quicky`, `architect`, `backend`, `frontend`, `mobile`, `po`, `qa`, `compliance`, `researcher`, `automata`, `council`) to inject stack-specific guardrails in a single stateless turn.
   * **Tier 1 — Auto-Start Playbooks (13 Focused Playbooks)**: Clear single-workflow prompts announce the matched playbook in one sentence and immediately call `playbook_start` + `playbook_step` without asking permission.
   * **Tier 2 — Confirm-First Heavy Playbooks (`feature_dev`, `council_debate`, or Ambiguous Scope)**: High-ceremony multi-gate pipelines propose the playbook (and lighter alternatives such as `component_scaffold` or `consultation`) in 1–2 sentences and wait for your confirmation before starting — unless you explicitly named the playbook in your prompt.
4. **Deterministic State-Machine Execution Loop (`Step 3`)**:
   * Calls `playbook_start({ playbook, goal, cwd })` $\to$ `playbook_step({ cwd })` to load the active Cognitive Lens (`lens: auto` resolves `mobile`/`frontend`/`backend` dynamically), Scoped Toolbox, schema requirements, and AI Anchor drift checks.
   * Generates required artifacts (embedding schema-compliant JSON/YAML blocks when `soft_checks` apply) and executes local test/linter suites via `playbook_run_checks({ cwd })`.
   * **Hard Stop at Human Gates**: Whenever a step defines a `gate`, the LLM calls `request_approval`, summarizes what to review, and **ends its turn immediately** (never self-approving). Once you approve in chat (or via `tech-agents approve <gate>` in `--strict-human-gates` mode), it advances via `playbook_advance({ cwd })` until completion.

### Explicit / Manual Interaction Modes

You can also invoke any playbook or MCP tool explicitly at any time:
* **Conversational Override**: *"Run `feature_dev` for multi-tenant OAuth2 login"*, *"Run `technical_refinement` on this Azure Boards card"*, or *"Run `bug_fix` on the token expiration timeout issue"*.
* **Direct MCP Tool Driver**: Any MCP client can drive `playbook_list` $\to$ `playbook_start` $\to$ `playbook_step` $\to$ `playbook_run_checks` $\to$ `playbook_advance` programmatically.

---

### Which Playbook Will Be Called? (The Decision Matrix)

#### A. Decision Flowchart

```text
User Prompt / Goal Ingestion
│
├── ⚡ Trivial & Single-Turn Tasks (No State Machine)
│   ├── Codebase lookup, git/CLI op, or 1-line typo?                ──> [Tier 0] Direct Execution
│   └── Small single-file tweak (<15 lines) or snippet check?       ──> [Tier 0] lens_prompt ("quicky" / domain lens)
│
├── 📋 Product Management & Requirements (No code)
│   ├── Interactive interview to write a PRD for Jira/Azure Boards? ──> [Tier 1] product_discovery
│   └── Translate complex tech/API specs for business executives?   ──> [Tier 1] business_synthesis
│
├── 🏛️ Architecture, Research & Audits
│   ├── Confronting a backlog card with the codebase for task sizing?──> [Tier 1] technical_refinement
│   ├── Single-topic architectural consultation or advisory?        ──> [Tier 1] consultation
│   ├── High-stakes debate over competing architecture options?     ──> [Tier 2] council_debate (Confirm first)
│   ├── Deep empirical research into a library or vendor trade-off? ──> [Tier 1] deep_research
│   ├── Auditing code quality, test suites, and technical debt?     ──> [Tier 1] codebase_health_audit
│   └── Regulatory compliance (GDPR/LGPD/HIPAA/SOC2) & threat scan? ──> [Tier 1] security_audit
│
├── 💻 Development & Automation
│   ├── Scaffolding a single isolated module, endpoint, or UI?      ──> [Tier 1] component_scaffold
│   ├── Reproducing and fixing a bug with automated test checks?    ──> [Tier 1] bug_fix
│   ├── Reviewing a Pull Request or git diff for quality/security?  ──> [Tier 1] pr_review
│   ├── Designing an automation workflow (webhooks, n8n, DAGs)?     ──> [Tier 1] workflow_dev
│   └── End-to-end net-new feature from PRD to Pull Request?        ──> [Tier 2] feature_dev (Confirm first)
│
└── 🚀 Documentation & AI Context Hygiene
    ├── Auditing/syncing outdated AGENTS.md / AI instruction files? ──> [Tier 1] anchor_sync
    └── Synchronizing Logseq knowledge graph and documentation?     ──> [Tier 1] full_sync
```

#### B. Complete 15-Playbook Routing & Disambiguation Matrix

| Playbook ID | Autonomy Tier | When It Is Called (Prompt Signals) | Disambiguation (Selected Over Alternatives When...) | Steps | Human Gates |
|---|---|---|---|---|---|
| `product_discovery` | **Tier 1** *(Auto-Start)* | *"Interview me for a PRD"*, *"Write user stories / Gherkin for Jira or Azure Boards"* | Needs product scope, prioritization, and acceptance criteria with **zero code** written | 2 | `prd` |
| `business_synthesis` | **Tier 1** *(Auto-Start)* | *"Explain this API/architecture for executives or stakeholders"* | Translating technical designs or schemas into non-technical business impact | 2 | `stakeholder_review` |
| `technical_refinement` | **Tier 1** *(Auto-Start)* | *"Refine this ticket against our codebase"*, *"Break down implementation tasks"* | Requirements already exist; team needs feasibility analysis and task sizing before coding | 2 | `plan` |
| `consultation` | **Tier 1** *(Auto-Start)* | *"What trade-offs should I consider for...?"*, *"Advise on this pattern"* | Open-ended non-coding architectural advice without formal multi-step ADR ceremony | 1 | None |
| `council_debate` | **Tier 2** *(Confirm First)* | *"Debate monolith vs microservices for..."*, *"Resolve this architecture fork"* | High-stakes decision requiring Thesis (Architect) vs Antithesis (Compliance) $\to$ ADR synthesis | 3 | `council_synthesis` |
| `deep_research` | **Tier 1** *(Auto-Start)* | *"Benchmark X vs Y"*, *"Evaluate vendor/library trade-offs with citations"* | Requires empirical evidence, primary documentation citations, and comparative matrices | 2 | `scope` |
| `codebase_health_audit` | **Tier 1** *(Auto-Start)* | *"Audit tech debt"*, *"Check repo test/linter health and remediation priorities"* | Whole-repository maintainability, test/lint execution, and prioritized tech-debt roadmap | 3 | `health_report` |
| `security_audit` | **Tier 1** *(Auto-Start)* | *"Run a GDPR / LGPD / HIPAA / SOC2 audit"*, *"Threat-model auth & PII flows"* | Focus is regulatory compliance, privacy, auth boundaries, or vulnerability scanning | 2 | `audit_approval` |
| `component_scaffold` | **Tier 1** *(Auto-Start)* | *"Build a `/health` endpoint"*, *"Create a reusable modal widget with tests"* | Scope fits a single isolated endpoint, module, CLI command, or UI component | 2 | `execution` |
| `bug_fix` | **Tier 1** *(Auto-Start)* | *"Fix this stack trace / failing test"*, *"Users hit a 500 when..."* | Defect or regression needing failing-test reproduction and a surgical minimal-diff patch | 3 | `fix_verification` |
| `pr_review` | **Tier 1** *(Auto-Start)* | *"Review PR #42"*, *"Review my branch diff before merging"* | Auditing a git diff or PR against stack guardrails, test coverage, and commit standards | 2 | `review_signoff` |
| `workflow_dev` | **Tier 1** *(Auto-Start)* | *"Create an n8n workflow / webhook pipeline with retries & idempotency"* | Primary deliverable is an event-driven automation DAG, queue consumer, or webhook integration | 3 | `discovery`, `execution` |
| `feature_dev` | **Tier 2** *(Confirm First)* | *"Build multi-tenant OAuth2 SSO end-to-end"*, *"Implement billing system"* | Net-new cross-cutting capability needing PRD $\to$ Analysis $\to$ ADR $\to$ Compliance* $\to$ Code $\to$ PO Acceptance $\to$ PR | 7 | `prd`, `discovery`, `plan`, `compliance`*, `execution`, `acceptance` |
| `anchor_sync` | **Tier 1** *(Auto-Start)* | *"Check if `AGENTS.md` / `CLAUDE.md` is outdated"*, *"Sync AI rules with code"* | Reconciling present AI instruction files (`Code -> Docs` stale sync vs `Docs -> Code` active migration) | 2 | `anchor_direction`, `anchor_approval` |
| `full_sync` | **Tier 1** *(Auto-Start)* | *"Sync all Logseq documentation pages and symbol registry"* | Exhaustive repository-wide documentation and Logseq knowledge graph synchronization | 2 | `sync_approval` |

*\*In `feature_dev`, the `compliance` step and gate are conditional (`when`) and run automatically only when auth, security, PII, payment, or regulatory keywords/files are detected.*

#### C. Sprint Rituals & Team Mapping

| Sprint Ritual / Trigger | Playbook Called | Execution Behavior |
|---|---|---|
| **Backlog Grooming** | `product_discovery` | PM is interviewed under the PO lens (5-phase protocol); outputs schema-validated PRD ready for Azure Boards/Jira/Linear. |
| **Technical Refinement** | `technical_refinement` | Tech Lead confronts backlog card with existing code, audits AI anchors, and outputs an implementation plan & task breakdown. |
| **AI Context Hygiene** | `anchor_sync` | Audits present AI files (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.cursorrules`) against manifests/code and reconciles after direction sign-off. |
| **Architectural Fork** | `council_debate` | Dialectical debate: Architect (Thesis) vs Compliance (Antithesis) $\to$ PO synthesizes balanced ADR. |
| **Sprint Feature Work** | `component_scaffold` or `feature_dev` | Auto-starts `component_scaffold` for isolated units, or proposes 7-step `feature_dev` for full-stack capabilities. |
| **Defect Triage** | `bug_fix` | Reproduces bug with a failing test, applies minimal patch, verifies tests pass, and enforces clean git state. |
| **PR Review / CI** | `pr_review` | Inspects git diff against stack guardrails, verifies test coverage, and flags regressions or anti-patterns. |
| **Security / Debt Sprint** | `security_audit` or `codebase_health_audit` | Runs regulatory/threat audits (`security_audit`) or whole-repo linter/test/tech-debt diagnostics (`codebase_health_audit`). |

---

## 🎮 How to Call Agents (Usage per LLM Environment)

### Native V3 Playbook MCP Tools
The harness exposes 6 native MCP tools for state-machine driven SDLC orchestration:

| V3 Tool | Description | Input Arguments |
|---------|-------------|-----------------|
| `playbook_list` | Lists all available SDLC playbooks. | `{}` |
| `playbook_start` | Initializes a playbook session, locks gates, and sets active step. | `{ playbook: string, goal: string, cwd?: string }` |
| `playbook_step` | Fetches active step context, compiled prompt, lens, and scoped tools. | `{ cwd?: string }` |
| `playbook_run_checks` | Executes active step hard checks locally (test suites, linters, git status). | `{ cwd?: string }` |
| `playbook_advance` | Validates hard checks and gates, advancing to the next step. | `{ cwd?: string }` |
| `playbook_status` | Inspects current session state, active step, history, and gate states. | `{ cwd?: string }` |

#### V3 Quickstart Flow
```javascript
// 1. Start a feature development playbook
playbook_start({ playbook: "feature_dev", goal: "Implement multi-tenant OAuth2 login" });

// 2. Inspect active step instructions & cognitive lens
playbook_step();

// 3. Complete step work, then request human sign-off on the gate
request_approval({ gate: "prd", summary: "PRD completed with 3 Gherkin scenarios" });

// 4. Human approves the gate in terminal (`tech-agents approve prd`) or via tool in standard mode
pipeline_approve({ gate: "prd" });

// 5. Advance to next step (checks & gates verified automatically)
playbook_advance();

// 6. Check overall session progress
playbook_status();
```

---

### Pure V3 Agentic Tools & Human Approval Gates

| Tool | Description |
|------|-------------|
| `lens_prompt` | Stateless single-turn prompt compilation for any of the 11 Cognitive Lenses with dynamic stack knowledge. |
| `list_agents` | Lists all available Playbooks, Cognitive Lenses, and returns the complete MCP Usage Guide. |
| `pipeline_start` | Initializes a pipeline session and locks approval gates in `.squad-state-[branch].json`. |
| `request_approval` | Signals phase completion and sets gate to `pending`. |
| `check_gate` | Verifies gate is `approved` before starting next phase. |
| `pipeline_approve` | Approves a specific pipeline gate to unblock the next phase (disabled when running `tech-agents serve --strict-human-gates`; use `tech-agents approve <gate>` instead). |

### Single-Lens Static Linking (Fallback for Non-MCP Environments)
For restricted IDEs without MCP server support, you can link an individual cognitive lens, the router skill, or the MCP usage guide directly into a local rules file:
*   **Link Command**:
    ```bash
    npx github:SouzaEduardoAC/tech-agents link [agent-name|skill|mcp] [target-file]
    ```
    *(e.g., `npx github:SouzaEduardoAC/tech-agents link architect .cursorrules`, `link skill .clauderules`, or `link mcp .windsurfrules`)*

---

## 🛠 Contribution & Engineering Standards
We maintain a "Zero Trust" model for code and documentation integrity.
- **Engineering DNA**: Foundational patterns and standards are codified in **[[code-dna]]**.
- **Stability Protocols**: Resilience policies (Retries, Circuit Breakers) are in **[[resilience-policies]]**.
- **Conventional Commits**: We strictly follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/).

### How to Contribute
1. **PRD-First**: No logic change occurs without a validated requirements page in the graph.
2. **Test-First**: Bug fixes require a failing test reproduction; new features require 100% logic coverage.
3. **Graph Sync**: Every code change MUST be synchronized with the Logseq graph using `/architect:docs`.

---

## 📂 Documentation Suite (Graph Nodes)
- **[[tech-agents-graph]]**: The master entry point.
- **[[TECHNICAL_SPECS]]**: Internal logic, MCP tools, and runtime specs.
- **[[BUSINESS_FLOW]]**: Use cases and global business rules.
- **[[Standardized Pipeline]]**: Our autonomous engineering lifecycle.

---

## 🤖 Core Agents
- **[[Squad Orchestrator]]**: PM / Chief Orchestrator.
- **[[Product Owner]]**: PO / Requirements Gateway & Business Synthesis.
- **[[Architect]]**: Systems Lead / Security Auditor.
- **[[Backend]]**, **[[Frontend]]**, **[[Mobile]]**: Implementation specialists.
- **[[Compliance]]**: Regulatory & Risk Auditor.
- **[[Researcher]]**: Strategic Analyst & Deep Empirical Research.
- **[[Automata]]**: Workflow Automation Architect.
- **[[Decoder]]**: Technical specification-to-business translator.
- **[[Quicky]]**: Specialist for quick fixes, small tweaks, and isolated tasks maintaining documentation integrity.
- **[[Council]]**: Symmetrical multi-perspective debate and design synthesis engine.
