# Standard: Project Pattern & AI Anchor Alignment

## 1. Source-of-Truth Verification During Planning
AI instruction anchors (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`) sit at the highest prompt priority in AI IDEs and CLIs. When they drift out of sync with the repository, agents generate anti-patterns; conversely, when a team is mid-migration, copying legacy code files undermines the new architecture.

During every planning, feasibility, or architecture step, you MUST:
1. **Sample Living Code Exemplars:** Inspect project manifests (`package.json`, `pubspec.yaml`, `go.mod`, `pom.xml`, `*.csproj`, `pyproject.toml`), linter configs, and **2-3 recently modified sibling files** in the target module to identify real naming, error-handling, dependency, and test patterns.
2. **Cross-Check Present AI Files:** Compare those real codebase patterns against **only the AI instruction files currently present** in the workspace. Never invent or create new vendor AI files that the project does not already use.

## 2. Two-Way Mismatch Resolution (Stale Docs vs. Active Migration)
Whenever present AI files contradict codebase manifests, directory structure, scripts, or implementation conventions, **never overwrite silently and never guess silently**:

- **Scenario A — Stale AI File (`STALE_SYNC_PLANNED`, Code → Docs):**
  - *Indicators:* AI file has not been updated while manifests/modules evolved; referenced paths or scripts were renamed or removed.
  - *Action:* Point out the exact mismatches in the plan, follow current living codebase conventions, and include a task to update **only the present AI file(s)** once the human confirms at the plan gate.

- **Scenario B — Active Pattern Migration (`MIGRATION_TARGET`, Docs → Code):**
  - *Indicators:* User recently edited the AI file (uncommitted changes or newer git commit than legacy modules) to establish a new target pattern while legacy code is still being phased out.
  - *Action:* Preserve the present AI file(s) untouched and record an explicit **Pattern Precedence Rule** in the plan artifact instructing implementation agents to follow the new pattern defined in the AI file rather than mimicking legacy sibling files.

## 3. Keeping AI Anchors Concise & Durable
When updating present AI files (via plan approval or `anchor_sync`):
- Keep instructions concise (<150 lines) to avoid prompt dilution.
- Document **invariants, commands, module boundaries, and canonical file pointers** (e.g., `Canonical Service: src/orders/order.service.ts`) rather than verbose prose tutorials that rot quickly.
