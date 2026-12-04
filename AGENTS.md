# UNIVERSAL COGNITIVE ANCHOR (v2026)
**Stack:** Markdown, TOML, [[Tech Agents]], Logseq Graph.

## 🧠 BIOS
This repository is a **Specialized Tech Agents** platform designed for high-fidelity engineering, compliance, and research tasks. It uses an **[[Agentic Modular Design]] (#AMD)** where each agent is a self-contained unit of persona, skills, and knowledge. The platform serves as a bridge for multiple AI environments (Gemini CLI, AntiGravity, Claude Code).

## 🗺 Documentation Map (Logseq Graph)
The project documentation is managed as a knowledge graph in `docs/pages/`.
- **Master Graph:** [[tech-agents-graph]]
- **Technical DNA:** [[code-dna]]
- **Protocols:** [[Engineering Protocol]], [[Logseq Knowledge]]
- **Specs:** [[TECHNICAL_SPECS]], [[BUSINESS_FLOW]]

## 📜 Documentation Protocol Integrity
**CRITICAL MANDATE:** You MUST always respect and update the entire documentation protocol of all agents (such as journals, registry, and graphs) when modifying the repository, EVEN if you are not currently operating as the specific agent responsible for that domain. Code changes without corresponding protocol updates are strictly prohibited.

## 🤖 Specialized Agents
- [[Squad Orchestrator]]: Multi-agent pipeline management.
- [[Product Owner]]: Requirements gathering and #PRD generation.
- [[Architect]]: Systems architecture and security auditing.
- [[Backend]] / [[Frontend]] / [[Mobile]]: Implementation specialists.
- [[Compliance]]: Regulatory audits (#GDPR, #HIPAA, #SOC2).
- [[Researcher]]: Deep information synthesis.
- [[Automata]]: Workflow #Automation architect.
- [[Decoder]]: Technical documentation-to-business translator.
- [[Quicky]]: Specialist for quick fixes, small tweaks, and isolated tasks maintaining documentation integrity.
- [[Council]]: Symmetrical multi-perspective debate and design synthesis engine.

## 🏗️ V3 Pure Architecture (v3.0.0)
- **Agentic Engineering Harness**: Fully transitioned from legacy v2 prompt-compiler / persona cosplay into a pure deterministic execution harness built on 4 primitives:
  - **Playbooks** (`playbooks/*.yaml`): 15 finite state machine DAGs defining exact SDLC steps, input/output artifacts, and gates.
  - **Cognitive Lenses** (`lenses/*.md`): 11 scoped 2-4 sentence professional stances replacing verbose persona BIOS bloat.
  - **Scoped Toolboxes** (`engine/toolboxes.js`): Principle of least privilege capability sets (`fs_read`, `fs_write`, `git`, `verification`, `analysis`, `search_web`, `stitch`, `context7`).
  - **Deterministic Checks & Gates** (`checks/`, `engine/check_runner.js`): Machine-enforced local test/lint exit-code execution and approval gates.
- **Native V3 MCP Tools**: `playbook_list`, `playbook_start`, `playbook_step`, `playbook_run_checks`, `playbook_advance`, `playbook_status`, `lens_prompt`, `pipeline_start`, `request_approval`, `check_gate`, `pipeline_approve`, `list_agents`.
- **Automatic Playbook Router Skill**: Canonical `skills/tech-agents/SKILL.md` (mirrored at `.agents/skills/tech-agents/SKILL.md`) and `tech-agents install-skill` (`engine/skill_installer.js`) for automatic tiered playbook routing across Codex, Antigravity (AGY), Claude Code, Cursor, and Windsurf.

## 🛠 Active Work & Tasks
- DONE: Verify path normalization across all agents. (ref: [[code-dna]])
- DONE: Implement prompt late-binding deduplication and heuristic relevance filtering (#AMD compiler optimization). (ref: [[TECHNICAL_SPECS]])
- DONE: Formulate resilient cross-client execution fallbacks and degraded tools protocols. (ref: [[code-dna]])
- DONE: Implement [[Decoder]] to translate tech docs for BAs/POs. (ref: [[common/skills/business_synthesis.md]])
- DONE: Mature [[compliance/skills/audit_protocol.md|Compliance Audit Protocol]] (mapped detailed GDPR, LGPD, and HIPAA reference guidelines in compliance/knowledge/).
- DONE: Reorganize default MCP stack, promote Context7 default integration with key placeholders, and enforce automated planning-level citation validation in the execution protocol. (ref: `[[TECHNICAL_SPECS]]`, `common/knowledge/anti_hallucination.md`)
- DONE: Standardize global Logseq documentation protocol and interface (`/agent:docs`) across all agents via the new Squad `/squad:full-sync` orchestrator. (ref: [[registry]])
- DONE: Implement cross-platform and stack-aware Pull Request reviews for implementation specialists (Backend, Frontend, Mobile). (ref: `common/skills/pr_review.md`, `[[registry]]`)
- DONE: Implement structural MCP-level human approval gate system (`pipeline_start`, `request_approval`, `check_gate`, `pipeline_approve` tools + `/squad:approve` command) to make it physically impossible for LLM orchestrators to auto-approve pipeline phase transitions. (ref: `index.js`, `.squad-state-*.json`, `squad/commands/squad/approve.toml`, `[[TECHNICAL_SPECS]]`)
- DONE: Implement MCP usage guide skill and serve it dynamically via list_agents tool. (ref: `common/skills/mcp_usage_guide.md`, `index.js`, `bin/tech-agents.js`, `[[TECHNICAL_SPECS]]`)
- DONE: Align package name to `@souzaeduardoac/tech-agents` and update global MCP configurations to use `npx serve`. (ref: `package.json`, `bin/tech-agents.js`)
- DONE: Implement Phase 5 Product Acceptance & Requirement Validation in Squad pipeline and PO agent (`/po:validate`, `/po:squad-validate`, `acceptance_validation.md`, `acceptance` gate). (ref: `po/commands/po/squad-validate.toml`, `squad/commands/squad/run.toml`, `[[TECHNICAL_SPECS]]`)
- DONE: Implement V3 Hybrid Architecture: Declarative Playbooks, Cognitive Lenses, Scoped Toolboxes, and Deterministic Local Hard/Soft Checks with full MCP integration and E2E verification. (ref: `V3_ARCHITECTURE_SPEC.md`, `engine/`, `playbooks/`, `lenses/`, `checks/`, `[[TECHNICAL_SPECS]]`)
- DONE: Decommission legacy v2 architecture, centralize domain knowledge in `knowledge/` and `docs/templates/`, retarget engine paths to `knowledge/stacks/`, remove legacy agent folders and `toml` dependency, and introduce stateless `lens_prompt` MCP tool (v3.0.0). (ref: `docs/pages/pure-v3-migration-implementation-plan.md`, `index.js`, `engine/prompt_compiler.js`)
- DONE: Harden V3 engine (v3.0.0): implement `detect:*` / `git:clean` hard-check resolution (`engine/check_runner.js`, `checks/hard/git_clean.sh`), recursive soft-check `validateSchema` + prompt schema injection, `engine/toolboxes.js` prompt enrichment, `state_manager.js` MCP gate deduplication, dead v2 code/scratch removal (`run_agent_loop`, `readMarkdownDir`, `compileCommonSection`), `tech-agents approve <gate>` + `--strict-human-gates` mode, `lens: auto` (`detectPrimaryLens`), and conditional `when` playbook steps (`evaluateStepCondition`). (ref: `engine/`, `index.js`, `bin/tech-agents.js`, `[[TECHNICAL_SPECS]]`)
- DONE: Implement AI Anchor & Project Pattern Alignment (`engine/anchor_auditor.js`, `knowledge/pattern_alignment.md`, `playbooks/anchor_sync.yaml`, `checks/schemas/adr_schema.json`) to deterministically detect stale vs. actively migrating AI files (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`) during planning and reconcile only present AI files. (ref: `engine/anchor_auditor.js`, `engine/prompt_compiler.js`, `[[TECHNICAL_SPECS]]`)
- DONE: Implement Automatic Playbook Router Skill (`skills/tech-agents/SKILL.md`, `.agents/skills/tech-agents/SKILL.md`) and multi-target CLI installer (`tech-agents install-skill`, `engine/skill_installer.js`) for Codex, Antigravity (AGY), Claude Code, Cursor, and Windsurf with tiered autonomy and zero-drift playbook/lens test verification. (ref: `skills/tech-agents/SKILL.md`, `engine/skill_installer.js`, `bin/tech-agents.js`, `[[TECHNICAL_SPECS]]`)
- TODO: Implement automated AST-sync for [[Mobile]] widget trees.

#AMD #UniversalHub #AgenticFramework #Logseq #PureV3
