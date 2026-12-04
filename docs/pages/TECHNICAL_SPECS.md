- type:: [[Technical Specification]]
- status:: [SYNC]
- project:: [[tech-agents]]

- # Core Infrastructure: Universal Agent Hub (Deep Specification)
	- ## Entry Point Logic (Binary Execution)
		- Binary:: `bin/tech-agents.js` (ref: `package.json -> bin`)
		- Entry Point:: `index.js` at the root, acting as the MCP Server (ref: `package.json -> main`)
		- **Command: `serve` (`[--strict-human-gates]`)**:
			- Function:: Loads the Hub MCP server (ref: `index.js`) in-process via dynamic ESM `import(pathToFileURL(serverPath).href)`.
			- Strict Gate Mode:: Passing `--strict-human-gates` sets `process.env.TECH_AGENTS_STRICT_GATES = "1"`, omitting `pipeline_approve` from `ListToolsRequestSchema` and rejecting `pipeline_approve` calls over MCP so gates can only be approved via CLI. (ref: `bin/tech-agents.js → serve`, `index.js → STRICT_HUMAN_GATES`)
			- Transport:: Uses `StdioServerTransport` on `index.js`. (ref: `index.js → transport connect`)
		- **Command: `approve <gate> [--cwd <dir>]`**:
			- Function:: Human CLI trust anchor that calls `approveGate({ gate, cwd })` to transition a pending/locked gate to `approved` in `.squad-state-[branchSlug].json`. (ref: `bin/tech-agents.js → approve`, `engine/state_manager.js → approveGate`)
		- **Command: `bootstrap` (Deprecated)**:
			- Function:: Deprecated legacy setup tool. The platform is now fully self-contained through `serve`. Running `bootstrap` emits a deprecation warning guiding users to `mcp add tech-agents -- npx github:SouzaEduardoAC/tech-agents serve`.
		- **Command: `install-skill [--target <targets>] [--global] [--workspace] [--cwd <dir>] [--symlink] [--remove]`**:
			- Function:: Installs or removes the canonical Automatic Playbook Router Skill (`skills/tech-agents/SKILL.md`) across OpenAI Codex (`~/.codex/skills/tech-agents/SKILL.md` / `.agents/skills/tech-agents/SKILL.md`), Antigravity (`~/.gemini/config/skills/tech-agents/SKILL.md` / `.agents/skills/tech-agents/SKILL.md`), Claude Code (`~/.claude/skills/tech-agents/SKILL.md` / `.claude/skills/tech-agents/SKILL.md`), Cursor (`.cursor/rules/tech-agents.mdc` with `alwaysApply: true`), and Windsurf (`.windsurf/rules/tech-agents.md` with `trigger: always_on`). Defaults to physical file copy for `npx` temp-cache durability, with `--symlink` (and EPERM fallback) for local clones. (ref: `bin/tech-agents.js → install-skill`, `engine/skill_installer.js → installSkill`)
		- **Command: `link <agent> <target>`**:
			- Function:: Creates a hard filesystem symlink (with physical copy fallback on EPERM) between a cognitive lens (`lenses/<agent>.md`), `skills/tech-agents/SKILL.md` (`link skill <target>`), or `docs/mcp_usage_guide.md` (`link mcp <target>`) and a project-specific instruction file (e.g., `.cursorrules`, `.clauderules`). (ref: `bin/tech-agents.js → link`)
	- ## The Orchestration Engine (The Bridge)
		- **Logic Mixing & Prompt Optimization (AMD Core)**: 
			- The Hub server performs a multi-stage optimized prompt assembly.
			- Formula:: `Prompt = identityMeta + Deduplicated/Relevant Common Standards + Deduplicated/Relevant Common Skills + Dynamic Stack Skills + Auto-Injected Agent Skills + Auto-Injected Agent Knowledge + Command Prompt (TOML)`.
			- **Late-Binding Deduplication**: Scanning TOML prompts for explicit `!{cat}` directives and dynamically filtering those files from prepended common sections to eliminate duplicate token injection (ref: `index.js -> compileCommonSection`, `index.js -> readAgentDirDeduped`).
			- **Heuristic Relevance Filtering**: Dynamically prepending only the subset of common files matching the active command keywords and intent, reducing common block token bloat by up to 70%. `business_synthesis.md` is gated behind `synthesize|translate|export|stakeholder|business|report|decoder` keywords — prevents it from polluting debate-oriented prompts (e.g. `council:debate`). `investigation.md` is gated behind `analyze|simulate|hypothetical|trace|csv|json|data file` keywords — prevents it from adding read-only framing to action-oriented commands. (ref: `index.js → compileCommonSection`)
			- **Agent Skills/Knowledge Auto-Injection**: `call_agent_command` now automatically loads `[agent]/skills/*.md` and `[agent]/knowledge/*.md` with dedup-aware filtering (`readAgentDirDeduped`) — files already explicitly `!{cat}`'d in the TOML are skipped. This makes every agent's full identity available regardless of TOML authoring completeness, mirroring `get_agent_prompt` layout. (ref: `index.js -> call_agent_command`)
		- **Shared Skills (common/skills/)**:
			- **`investigation.md` — Internal Investigation Protocol**:
				- Purpose:: Read-only behavioral simulation skill. Answers questions grounded in actual local files (CSV, JSON, configs, source code) and hypothetical data scenarios. Zero side effects — no artifacts produced, no implementation transitions triggered.
				- Phases:: Asset Mapping → Data Profiling → Behavioral Simulation → Findings Report.
				- Available via:: `architect:analyze`, `backend:analyze`, `frontend:analyze`, `mobile:analyze`, `po:analyze`.
				- Injection guard:: Only injected when the search target matches analyze/simulate/trace/csv/json/hypothetical keywords. (ref: `common/skills/investigation.md`, `index.js → compileCommonSection`)
			- **`mcp_usage_guide.md` — MCP Usage Guide**:
				- Purpose:: Foundational guide instructing any client LLM on the 7 MCP tools, 13 agents, 42+ commands, trigger phrases, aliases, and flowchart logic.
				- Behavior:: Statically linked via CLI (`link mcp <target>`) or dynamically served as the response of the `list_agents` tool, and always injected into the prompt of any running agent command as foundational baseline knowledge. (ref: `docs/mcp_usage_guide.md`, `index.js → compileCommonSection`)
		- **Dynamic Stack Detection (The Heuristic Engine)**:
			- Activated for: `architect`, `backend`, `frontend`, `mobile`.
			- Sniffs the project directory (`process.cwd()`) and immediately nested subdirectories (Depth-1 monorepo scan) for marker files (e.g. `pom.xml`, `package.json`, `pubspec.yaml`, `go.mod`, `.csproj`) or keywords in `taskArgs`.
			- Dynamically appends the relevant framework guides (e.g. `java.md`, `react.md`) to the context.
			- **Multi-Stack Guard (On-Demand Mode)**: If multiple primary stacks are detected (e.g. Java in `module-auth/` + React in `module-frontend/`), the engine aborts pre-injection and outputs an `On-Demand Manifest` with module attribution. This forces the LLM to explicitly use `view_file` to read the correct stack context only when needed, avoiding cross-contamination and token bloat. (ref: `index.js -> getDynamicKnowledge`, `scanWorkspace`)
			- **Exception — `review` Commands (Diff-Based Detection)**: The `backend:review`, `frontend:review`, and `mobile:review` commands operate against remote PR diffs, not local files. Stack detection for these commands bypasses `getDynamicKnowledge()` and instead runs **Phase 0.4** inside the prompt session: the agent scans changed file extensions and config markers from the acquired diff and calls `view_file` on the matching `knowledge/stacks/*.md` reference. Detection is agent-scoped (backend → .NET/Java/Go; frontend → React/Angular/Vue/TS/JS; mobile → Flutter). Running from the project root is recommended to also load `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` into context for project-specific supplementary hints. (ref: `common/skills/pr_review.md → Phase 0.4`)
		- **Probe Resolution Logic (The !{cat} Pattern)**:
			- Pattern:: `/!\{cat\s+([^\}]+)\}/g`
			- Behavior:: Resolves paths relative to `AGENTS_ROOT` or `~/.gemini/agents`.
			- Fail-safe:: Replaces failed reads with `[Error reading file: path]`.
			- (ref: `index.js -> resolveProbes`)
		- **Registration Logic (The Graph Genome)**:
			- Every documentation turn MUST conclude with a write to `docs/pages/registry.md`.
			- Pointers: Features are indexed with mandatory `nodes:: [[Link]]` properties.
			- Purpose: Enables on-demand stakeholder reporting without full graph crawls. (ref: `common/skills/logseq_knowledge.md -> Phase 4`)
	- ## Data Standards & Guardrails
		- **Testing Gate**: Mandates unit tests for business logic and regression tests for bug fixes. (ref: `knowledge/testing_standard.md`)
		- **Licensing Gate**: Mandatory **HALT** and **ROI Logic** report for commercial dependencies. (ref: `knowledge/licensing.md`)
		- **Git Gate**: Strictly follows Conventional Commits 1.0.0, mandating both a scope and a body for all commits. (ref: `knowledge/git_standard.md`)
	- ## MCP Ecosystem (The Probe Layer)
		- ### Shipped with Agentic Hub
			- The following MCPs are automatically configured during the `bootstrap` phase.
			- **Agent Hub (Internal)**:
				- Description:: The core orchestration server developed in this repository.
				- Interaction:: Exposes 12 Pure V3 MCP tools (or 11 in `--strict-human-gates` mode): stateful SDLC playbook orchestration (`playbook_list`, `playbook_start`, `playbook_step`, `playbook_run_checks`, `playbook_advance`, `playbook_status`), stateless lens compilation (`lens_prompt`), catalog/guide discovery (`list_agents`), and human approval gates (`pipeline_start`, `request_approval`, `check_gate`, `pipeline_approve`).
				- Link:: [[Internal]] (ref: `index.js`)
				- **MCP Config Entry (Correct):** `{ "command": "node", "args": ["<ABSOLUTE_PATH>/bin/tech-agents.js", "serve"] }` (append `"--strict-human-gates"` for CLI-only gate approval) — points to the CLI wrapper with the `serve` command, which imports `index.js` in-process over stdio.
				- **Startup Diagnostics:** `index.js` wraps `server.connect(transport)` in a `try/catch`, writing fatal errors to `process.stderr` and calling `process.exit(1)` for visibility to MCP host processes. (ref: `index.js → transport connect`)
				- **`list_agents` Upgrade:** The `list_agents` tool dynamically detects and returns the full `mcp_usage_guide.md` text rather than a raw listing of folder names. This guarantees that any client LLM executing `list_agents` immediately receives the complete tool execution protocols, agent directory mapping, aliases, and flowchart, enabling out-of-the-box accuracy in external workspace environments. (ref: `index.js → list_agents`)
			- **Filesystem MCP**:
				- Description:: Secure access to the project's `/docs` directory for Logseq graph manipulation.
				- Interaction:: Used by ALL agents to read/write documentation, ADRs, and PRDs.
				- Server:: `@modelcontextprotocol/server-filesystem`
				- Link:: [GitHub](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem)
			- **Context7 MCP**:
				- Description:: Real-time, version-specific technical documentation retriever for thousands of libraries and frameworks to eliminate hallucinations. Works keyless or with an optional API key for higher rate limits.
				- Interaction:: Used by ALL agents to pull highly accurate, up-to-date syntax and API definitions for modern packages.
				- Server:: `@upstash/context7-mcp`
				- Link:: [GitHub](https://github.com/upstash/context7) | [Upstash](https://upstash.com/)
		- ### Recommended (External)
			- These MCPs are recommended for high-precision engineering but require manual environment or tool configuration (e.g., API Tokens, global CLI installation).
			- **Playwright MCP and Playwright CLI**:
				- Description:: Browser automation for visual verification, accessibility audits, and performance testing, running either as an MCP server or directly via the CLI.
				- Interaction:: Essential for `:auditor` commands and `frontend`/`mobile` verification phases.
				- Server/Package:: `@playwright/mcp` and `@playwright/cli`
				- Link:: [GitHub (MCP)](https://github.com/microsoft/playwright-mcp) | [Playwright CLI](https://playwright.dev/docs/cli)
			- **Google Stitch MCP**:
				- Description:: Design-to-code bridge for fetching UI/UX artifacts and Design DNA.
				- Interaction:: Used by `frontend`, `mobile`, and `po` for design-grounded discovery and creation.
				- Server:: `@_davideast/stitch-mcp`
				- Link:: [GitHub](https://github.com/davideast/stitch-mcp)
			- **SonarQube MCP**:
				- Description:: Real-time code quality and security analysis.
				- Interaction:: Integrated into `:auditor` commands for technical debt and security hotspot scanning.
				- Server:: `sonarqube-mcp-server`
				- Link:: [GitHub](https://github.com/SonarSource/sonarqube-mcp-server)
	- ## MCP-Level Human Approval Gate System
		- **Purpose:** Structural enforcement layer that makes it physically impossible at the API level for an LLM orchestrator to advance a pipeline phase without explicit human approval. Supplements (not replaces) the prompt-level `⚠️ MANDATORY HUMAN CHECKPOINT` prose guardrails in `run.toml`.
		- **State File:** `.squad-state-[branchSlug].json` resolved dynamically at the root of the active project by querying the current git branch name (e.g. `feature-auth` → `.squad-state-feature-auth.json`). Enables clean branch-scoped isolation and prevents session collisions.
		- **Project containment (CWD):** The state path is resolved by traversing upward from either: (1) the optional `cwd` parameter passed from the client tool call, or (2) `process.cwd()` as a fallback. This guarantees workspace-scoped isolation under a global MCP daemon process (like Claude Desktop) where the parent process CWD is locked to `~/`.
		- **Session Schema:**
			```json
			{
			  "session_id": "<timestamp>-<8-char-sha256-of-goal>",
			  "initiated_at": "<ISO 8601 timestamp>",
			  "goal": "<the pipeline goal string>",
			  "gates": {
			    "<gate_key>": {
			      "status": "locked | pending | approved",
			      "artifact": "<path to artifact file, optional>",
			      "requested_at": "<ISO timestamp, set when status→pending>",
			      "approved_at": "<ISO timestamp, set when status→approved>"
			    }
			  }
			}
			```
		- **Gate Lifecycle:** `locked` → `pending` (via `request_approval`) → `approved` (via `/squad:approve <gate>` command or `pipeline_approve` MCP tool).
		- **New MCP Tools (ref: `index.js`):**
			- **`pipeline_start`**: Initializes a new pipeline session. Accepts `{ goal: string, gates: string[], cwd?: string }`. Resolves the active project root based on `cwd` or `process.cwd()` and creates `.squad-state-[branchSlug].json` with all gates set to `locked` and a fresh `session_id`. If `.gitignore` exists at the resolved project root, automatically appends `.squad-state-*.json` if it does not already contain it. Must be called before any other gate tool.
			- **`request_approval`**: Called by an LLM agent at the END of a phase. Accepts `{ gate: string, artifact_path?: string, summary: string, cwd?: string }`. Resolves the dynamic state file path, sets the gate to `pending`, and returns a hard STOP message instructing the LLM to cease all further tool calls until the human approves. In standalone mode (no state file found), emits a soft STOP message without writing state.
			- **`check_gate`**: Called by an LLM agent at the START of the next phase. Accepts `{ gate: string, cwd?: string }`. Resolves the dynamic state file path. Returns `{ approved: true }` if gate is `approved`. Returns a **hard error** (`isError: true`) if gate is `pending` or `locked` — the MCP error response prevents the calling LLM from treating this as a success and continuing. In standalone mode (no state file found), returns `{ approved: true, message: "No active Squad session — proceeding with prompt-level guardrails only." }` to allow standalone agent runs to proceed unblocked.
			- **`pipeline_approve`**: Called to register human approval for a gate. Accepts `{ gate: string, cwd?: string }`. Updates the branch-scoped state file, transitioning the gate status to `approved` and stamping it with `approved_at`. Returns confirmation.
		- **Human Trust Anchor — `/squad:approve <gate>` / `pipeline_approve`:** The mechanisms to advance a gate from `pending` → `approved`. The slash command `/squad:approve` lives in `squad/commands/squad/approve.toml` and delegates directly to the `pipeline_approve` tool call for server-side branch resolution, ensuring client-side command simplicity.
		- **Standalone Mode Grace:** When no `.squad-state-[branchSlug].json` exists in the project traversal path, `check_gate` returns a soft advisory (`approved: true`) so that individual agents (architect, backend, frontend, mobile, automata, researcher, po) can run as standalone without being blocked by the gate system. Only `pipeline_start` activates the structural enforcement.
		- **Pipeline Gate Map:**
			| Agent | Gate Key | Phase Entry (`check_gate`) | Phase Exit (`request_approval`) |
			|-------|----------|---------------------------|--------------------------------|
			| Squad `run.toml` | `prd` | Phase 2 start | Phase 1 end |
			| Squad `run.toml` | `discovery` | Phase 2b start | Phase 2a end |
			| Squad `run.toml` | `plan` | Phase 3/4 start | Phase 2b end |
			| Squad `run.toml` | `compliance` | Phase 4 start | Phase 3 end |
			| Squad `run.toml` | `execution` | Phase 5 start | Phase 4.5 end |
			| Squad `run.toml` | `acceptance` | Phase 6 start | Phase 5 end |
			| Architect `create.toml` | `discovery` | Phase 2 start | Phase 1 end |
			| Architect `create.toml` | `plan` | Phase 4 start | Phase 2 end |
			| Architect `create.toml` | `audit` | — | Phase 4 end |
			| Backend `create.toml` | `plan` | Phase 3 start | Phase 2 end |
			| Frontend `create.toml` | `plan` | Phase 3 start | Phase 2 end |
			| Mobile `create.toml` | `discovery` | Phase 2 start | Phase 1 end |
			| Mobile `create.toml` | `plan` | Phase 3 start | Phase 2 end |
			| Automata `plan.toml` | `discovery` | Phase 2 start | Phase 1 end |
			| Automata `plan.toml` | `plan` | — | Phase 2 end |
			| Researcher `investigate.toml` | `discovery` | — | Phase 1 end |
			| Researcher `report.toml` | `discovery` | Phase 2 start | Phase 1 end |
			| PO `discovery.toml` | `prd` | — | Step 5 end |
			| PO `squad-validate.toml` | `acceptance` | — | Step 6 end |
	- ## Product Acceptance Validation Protocol (v2026)
		- **Purpose:** Enforces the V-Model feedback loop in the Squad Orchestrator pipeline. While peer review and SonarQube verify technical code correctness and test passes, the Product Owner confronts the actual implementation against the original PRD to guarantee business alignment.
		- **Confrontation Vectors:**
			- **Given-When-Then Mapping:** Evaluates each Gherkin acceptance criterion against actual test suites and code logic.
			- **MoSCoW Audit:** Requires 100% compliance for all `Must Have` scope items.
			- **Edge Case Resolution:** Inspects fallback logic against Section 7 edge cases in the PRD.
		- **Feedback Reversal Loop:** If `REJECT` is emitted, the orchestrator reverts to Developer (Phase 4) with the remediation backlog; upon `ACCEPT`, gate `acceptance` is requested for human sign-off.
		- (ref: `po/skills/acceptance_validation.md`, `docs/templates/po/acceptance_report.md`, `po/commands/po/squad-validate.toml`)
	- ## Full-Sync Deep Documentation Protocol (v2026)
		- **Purpose:** Mandates that a project-wide documentation sync (`/squad:full-sync`) produces high-fidelity, use-case-by-use-case and component-by-component deep specifications, rather than shallow index pages.
		- **Command Isolation:** Separate, dedicated `squad-docs` commands are created for each of the 8 participating agents (PO, Researcher, Architect, Backend, Frontend, Mobile, Forge, Decoder) to isolate full-sync documentation rules from normal development-time workflows.
		- **Manifest-First Extraction Pattern:** Participating agents must scan the codebase and print a structured list (manifest) of all discovered entities before generating documentation, preventing omissions.
		- **Per-Entity File Iteration:** For every entity in the manifest, the agent must generate a dedicated Logseq page in `docs/pages/` using the matching template from `docs/templates/logseq/` (e.g., `business_flow_page.md`, `technical_endpoint.md`, `technical_data_model.md`).
		- **Cross-Linking & Registry Integration:** General summary files (e.g. `BUSINESS_FLOW.md`, `TECHNICAL_SPECS.md`) are rewritten to act as indexed list nodes linking to these generated deep-dive pages. All new pages are recorded in the global registry `docs/pages/registry.md`.
	- ## V3 Pure Architecture: Agentic Engineering Harness (v3.0.0)
		- **Purpose:** Replaces legacy v2 prompt-compiler persona roleplay (`call_agent_command`, `run_agent_loop`, `readMarkdownDir`, `compileCommonSection`) with a deterministic SDLC execution engine built on four orthogonal primitives: Playbooks, Cognitive Lenses, Scoped Toolboxes, and Deterministic Checks & Gates. (ref: `V3_ARCHITECTURE_SPEC.md`, `[[v3-architecture-spec]]`, `index.js`)
		- **Dependency Note:** After decommissioning `readMarkdownDir` in `engine/prompt_compiler.js` (replaced by `fs.readdir` in `scanWorkspace`), the `glob` dependency in `package.json` is unused across `index.js`, `bin/`, `engine/`, and `test/`. (ref: `package.json`, `engine/prompt_compiler.js → scanWorkspace`)
		- **Primitive 1: Declarative Playbooks (`playbooks/*.yaml`):**
			- State machine DAG definitions governing execution order, required input artifacts, target output artifacts, applicable standards, active toolboxes, conditional `when` triggers, and human gate keys.
			- 15 Playbooks: `feature_dev.yaml` (7 steps), `product_discovery.yaml` (2 steps), `technical_refinement.yaml` (2 steps), `component_scaffold.yaml` (2 steps), `bug_fix.yaml` (3 steps), `workflow_dev.yaml` (3 steps), `deep_research.yaml` (2 steps), `business_synthesis.yaml` (2 steps), `council_debate.yaml` (3 steps), `codebase_health_audit.yaml` (3 steps), `security_audit.yaml` (2 steps), `pr_review.yaml` (2 steps), `consultation.yaml` (1 step), `full_sync.yaml` (2 steps), `anchor_sync.yaml` (2 steps).
			- **Conditional Step Execution (`when`):** `evaluateStepCondition` and `advancePastSkippedSteps` evaluate declarative `when.keywords` and `when.file_exists` triggers (logical OR) during `startPlaybook` and `advanceStep`. Non-matching steps (such as `compliance` in `playbooks/feature_dev.yaml` for non-security/PII/payment features) are recorded with `skipped: true` in `state.history` and their gate status is set to `"skipped"`. (ref: `engine/playbook_runner.js → evaluateStepCondition, advancePastSkippedSteps`)
		- **Primitive 2: Cognitive Lenses (`lenses/*.md`) & Dynamic Lens Selection:**
			- Hyper-focused professional stances ($\le 4$ sentences, $\le 80$ words) that eliminate prompt noise and focus the model on domain trade-offs.
			- 11 Lenses: `architect.md`, `automata.md`, `backend.md`, `compliance.md`, `council.md`, `frontend.md`, `mobile.md`, `po.md`, `qa.md`, `quicky.md`, `researcher.md`.
			- **Dynamic Primary Lens (`lens: auto`):** Implementation steps in `playbooks/feature_dev.yaml` and `playbooks/component_scaffold.yaml` declare `lens: auto`. `getActiveStep` resolves this via `detectPrimaryLens(state.goal, cwd || projectRoot)` across Priority 1 (`lenses/mobile.md`), Priority 2 (`lenses/frontend.md`), and Priority 3 fallback (`lenses/backend.md`), unlocking dynamic stack guidance for React, Vue, Angular, and Flutter workspaces. (ref: `engine/prompt_compiler.js → detectPrimaryLens`, `engine/playbook_runner.js → getActiveStep`)
		- **Primitive 3: Scoped Toolboxes (`engine/toolboxes.js`):**
			- Enforces the principle of least privilege per step and enriches `compileStepPrompt` output via `getToolbox(id)` with toolbox display names, `read-only` / `read/write` status, and capability descriptions. (ref: `engine/toolboxes.js → TOOLBOXES, getToolbox, listToolboxes`, `engine/prompt_compiler.js → compileStepPrompt`)
			- 10 Toolboxes: `fs_read`, `fs_write`, `git`, `verification`, `analysis`, `search_web`, `context7` (peer MCP), `stitch` (peer MCP), `playwright` (peer MCP), `sonarqube` (peer MCP).
		- **Primitive 4: Deterministic Hard & Soft Checks (`checks/`, `engine/check_runner.js`):**
			- **Hard Checks (`runHardChecks` / `resolveCheckCommands`):** Local command execution via `child_process.exec` with timeout protection (`executeCommand`). Resolves string directives (`detect:test`, `detect:lint`, `detect:typecheck`, `git:clean`), `{ cmd }`, `{ script }` (relative to `AGENTS_ROOT`), and `{ auto_detect: true, types?, fallback? }` (running all matched types rather than stopping at tests). Unknown directives fail immediately instead of passing silently. `detectProjectChecks` supports Node.js, Rust, Go, Python, Flutter/Dart, Java, and `.NET` (`*.sln`, `*.csproj`). `checks/hard/git_clean.sh` ignores `.squad-state-*.json` via `:!.squad-state-*.json`. (ref: `engine/check_runner.js → detectProjectChecks, resolveCheckCommands, runHardChecks`, `checks/hard/git_clean.sh`)
			- **Soft Checks (`validateSchema` / `runSoftChecks`) & Prompt Schema Injection:** Recursive JSON Schema validator (`validateValue`, `validateSchema`) checking nested `properties`, `required`, `items`, `type`, `enum`, `minLength`, `minimum`, `maximum`, and `minItems` on `prd_schema.json`, `adr_schema.json` (including mandatory `ai_anchor_alignment`), `audit_schema.json`, and `acceptance_schema.json`. `getActiveStep` passes `step.soft_checks` into `compileStepPrompt`, which injects `## Output Artifact Schema Requirements` when schemas exist. (ref: `engine/check_runner.js → validateSchema, validateValue`, `checks/schemas/adr_schema.json`, `engine/playbook_runner.js → getActiveStep`, `engine/prompt_compiler.js → compileStepPrompt`)
			- **AI Anchor & Project Pattern Auditor (`engine/anchor_auditor.js`):** Deterministic pre-scan inspecting **only present AI instruction files** (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.cursorrules`, `.clauderules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/*.md|*.mdc`) against living manifests (`package.json`, `pubspec.yaml`, etc.), npm scripts, referenced file/directory paths, and git commit recency (`discoverPresentAiFiles`, `auditWorkspaceAnchors`, `classifyDriftDirection`). Distinguishes `LIKELY_STALE_DOC` (`Code → Docs` update candidate) from `LIKELY_ACTIVE_MIGRATION` (`Docs → Code` intentional pattern change when the AI file has uncommitted edits or newer git commits than project manifests). Injected into planning steps (`formatPlanningAnchorReport` + `knowledge/pattern_alignment.md`) and as a zero-noise-when-aligned 2-line warning on fast-path steps (`formatFastPathAnchorWarning`). Standalone reconciliation is available via `playbooks/anchor_sync.yaml`. (ref: `engine/anchor_auditor.js`, `engine/prompt_compiler.js`, `knowledge/pattern_alignment.md`, `playbooks/anchor_sync.yaml`)
			- **Human Approval Gates & Strict Mode:** Gate MCP handlers in `index.js` delegate directly to `engine/state_manager.js` (`initPipelineSession`, `requestGateApproval` with `summary` persistence, `checkGateStatus`, `approveGate`). With `tech-agents serve --strict-human-gates` (`TECH_AGENTS_STRICT_GATES=1`), `pipeline_approve` is omitted from `ListToolsRequestSchema` and rejected over MCP so humans must run `tech-agents approve <gate>` in the terminal. (ref: `engine/state_manager.js`, `index.js`, `bin/tech-agents.js`)
		- **Native V3 MCP Tools (12 tools; 11 in `--strict-human-gates` mode) (ref: `index.js`):**
			- `list_agents`: Enumerates all 15 playbooks, 11 cognitive lenses, and returns `docs/mcp_usage_guide.md`.
			- `lens_prompt`: Stateless single-turn prompt compilation (`compileLensPrompt`) for any of the 11 lenses with dynamic stack knowledge.
			- `pipeline_start`, `request_approval`, `check_gate`, `pipeline_approve`: Structural gate lifecycle tools backed by `.squad-state-[branchSlug].json`.
			- `playbook_list`: Enumerates all available playbooks and their step counts.
			- `playbook_start`: Initializes a playbook session, locks default gates, skips non-matching `when` steps, and sets active step.
			- `playbook_step`: Assembles the current step's compiled prompt (Lens + output artifact + schema requirements + input artifacts + standards + dynamic stack + enriched toolbox).
			- `playbook_run_checks`: Runs the step's configured hard checks and soft checks and returns pass/fail diagnostics.
			- `playbook_advance`: Validates that human gates are approved, soft checks pass, and hard checks pass; advances step index, skips non-matching `when` steps, and records history.
			- `playbook_status`: Returns structured JSON metadata of the active session, history, and gate states.
