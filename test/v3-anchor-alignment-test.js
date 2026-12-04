import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { execSync } from "child_process";
import fs from "fs-extra";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  discoverPresentAiFiles,
  auditWorkspaceAnchors,
} from "../engine/anchor_auditor.js";
import { compileLensPrompt } from "../engine/prompt_compiler.js";
import { runSoftChecks } from "../engine/check_runner.js";
import {
  startPlaybook,
  getActiveStep,
  advanceStep,
} from "../engine/playbook_runner.js";
import { requestGateApproval, approveGate } from "../engine/state_manager.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function initGitRepo(dir) {
  execSync("git init", { cwd: dir, stdio: "ignore" });
  execSync("git config user.name 'Test'", { cwd: dir, stdio: "ignore" });
  execSync("git config user.email 'test@example.com'", { cwd: dir, stdio: "ignore" });
}

describe("V3 AI Anchor & Project Pattern Alignment", () => {
  it("detects only present AI files without inventing missing vendor files", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-anchor-present-"));
    try {
      const emptyFiles = await discoverPresentAiFiles(tempDir);
      assert.deepEqual(emptyFiles, []);

      await fs.writeFile(path.join(tempDir, "AGENTS.md"), "# Agents\n");
      await fs.ensureDir(path.join(tempDir, ".cursor", "rules"));
      await fs.writeFile(path.join(tempDir, ".cursor", "rules", "api.mdc"), "# Cursor Rule\n");

      const present = await discoverPresentAiFiles(tempDir);
      assert.deepEqual(present, ["AGENTS.md", ".cursor/rules/api.mdc"]);
      assert.ok(!present.includes("CLAUDE.md"));
      assert.ok(!present.includes("GEMINI.md"));
    } finally {
      await fs.remove(tempDir);
    }
  });

  it("identifies stale AGENTS.md (LIKELY_STALE_DOC) when codebase manifests and files moved ahead", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-anchor-stale-"));
    try {
      initGitRepo(tempDir);

      // Commit 1 (older timestamp): AGENTS.md + legacy package.json
      await fs.writeFile(
        path.join(tempDir, "AGENTS.md"),
        [
          "# Project Rules",
          "- HTTP Client: Always use Axios via `src/legacy/httpClient.ts`.",
          "- Run tests with `npm run test:legacy`.",
        ].join("\n")
      );
      await fs.ensureDir(path.join(tempDir, "src", "legacy"));
      await fs.writeFile(path.join(tempDir, "src", "legacy", "httpClient.ts"), "export const client = {};\n");
      await fs.writeJson(path.join(tempDir, "package.json"), {
        name: "stale-anchor-demo",
        dependencies: { axios: "^1.0.0" },
        scripts: { "test:legacy": "jest" },
      });
      execSync("git add .", { cwd: tempDir, stdio: "ignore" });
      execSync(
        'GIT_AUTHOR_DATE="2026-01-01T00:00:00Z" GIT_COMMITTER_DATE="2026-01-01T00:00:00Z" git commit -m "chore: initial"',
        { cwd: tempDir, stdio: "ignore" }
      );

      // Commit 2 (newer timestamp): Codebase refactored away from Axios & legacy dir; AGENTS.md forgotten!
      await fs.remove(path.join(tempDir, "src", "legacy"));
      await fs.ensureDir(path.join(tempDir, "src", "http"));
      await fs.writeFile(path.join(tempDir, "src", "http", "fetcher.ts"), "export const fetcher = fetch;\n");
      await fs.writeJson(path.join(tempDir, "package.json"), {
        name: "stale-anchor-demo",
        dependencies: {},
        scripts: { test: "node --test" },
      });
      execSync("git add -A", { cwd: tempDir, stdio: "ignore" });
      execSync(
        'GIT_AUTHOR_DATE="2026-06-01T00:00:00Z" GIT_COMMITTER_DATE="2026-06-01T00:00:00Z" git commit -m "refactor: native fetch"',
        { cwd: tempDir, stdio: "ignore" }
      );

      const audit = await auditWorkspaceAnchors(tempDir);
      assert.deepEqual(audit.presentFiles, ["AGENTS.md"]);
      assert.equal(audit.status, "MISMATCH_DETECTED");
      assert.equal(audit.directionHint, "LIKELY_STALE_DOC");

      const types = audit.discrepancies.map((d) => d.type);
      assert.ok(types.includes("BROKEN_PATH"), "Should detect deleted src/legacy/httpClient.ts");
      assert.ok(types.includes("MISSING_SCRIPT"), "Should detect removed test:legacy script");
      assert.ok(types.includes("UNINSTALLED_PACKAGE_PATTERN"), "Should detect removed Axios dependency");

      // Verify Planning Step injects mismatch report & asks user between Code->Docs and Docs->Code
      await startPlaybook({
        playbookId: "technical_refinement",
        goal: "Add retry support to HTTP layer",
        feature: "http-retry",
        cwd: tempDir,
      });
      const step1 = await getActiveStep(tempDir);
      assert.ok(step1.compiledPrompt.includes("AI Anchor Mismatch Detected"));
      assert.ok(step1.compiledPrompt.includes("LIKELY_STALE_DOC"));
      assert.ok(step1.compiledPrompt.includes("- **Present AI Files (ONLY touch these if syncing):** `AGENTS.md`\n"));
      assert.ok(step1.compiledPrompt.includes("STALE_SYNC_PLANNED"));
      assert.ok(step1.compiledPrompt.includes("MIGRATION_TARGET"));

      // Verify Fast-Path lens_prompt also injects compact 2-line drift warning
      const fastPrompt = await compileLensPrompt({
        lens: "backend",
        task: "Fix timeout handling in HTTP client",
        customCwd: tempDir,
      });
      assert.ok(fastPrompt.includes("AI Anchor Drift Notice (LIKELY_STALE_DOC)"));
      assert.ok(fastPrompt.includes("active pattern migration"));
    } finally {
      await fs.remove(tempDir);
    }
  });

  it("identifies intentional pattern migration (LIKELY_ACTIVE_MIGRATION) when user edits AGENTS.md ahead of codebase", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-anchor-migration-"));
    try {
      initGitRepo(tempDir);

      // Commit 1: Legacy Redux codebase
      await fs.writeJson(path.join(tempDir, "package.json"), {
        name: "migration-demo",
        dependencies: { react: "^19.0.0", redux: "^5.0.0", "react-redux": "^9.0.0" },
        scripts: { test: "node -e 'process.exit(0)'" },
      });
      await fs.writeFile(
        path.join(tempDir, "AGENTS.md"),
        "# State Rules\n- Use Redux for global state.\n"
      );
      execSync("git add .", { cwd: tempDir, stdio: "ignore" });
      execSync(
        'GIT_AUTHOR_DATE="2026-03-01T00:00:00Z" GIT_COMMITTER_DATE="2026-03-01T00:00:00Z" git commit -m "chore: legacy redux"',
        { cwd: tempDir, stdio: "ignore" }
      );

      // User edits AGENTS.md in working tree to kick off a migration to Zustand (before installing zustand or creating src/stores/)
      await fs.writeFile(
        path.join(tempDir, "AGENTS.md"),
        [
          "# State Management Migration",
          "- We are migrating to Zustand in `src/stores/`.",
          "- Do NOT use Redux for new features; legacy Redux reducers are deprecated.",
        ].join("\n")
      );

      const audit = await auditWorkspaceAnchors(tempDir);
      assert.equal(audit.status, "MISMATCH_DETECTED");
      assert.equal(audit.directionHint, "LIKELY_ACTIVE_MIGRATION");

      // Negated Redux mention should NOT be flagged, while not-yet-installed Zustand & src/stores/ ARE surfaced as migration candidates
      assert.ok(!audit.discrepancies.some((d) => d.reference === "Redux"));
      assert.ok(audit.discrepancies.some((d) => d.reference === "Zustand"));
      assert.ok(audit.discrepancies.some((d) => d.reference === "src/stores/"));

      await startPlaybook({
        playbookId: "component_scaffold",
        goal: "Build shopping cart state store",
        feature: "cart-store",
        cwd: tempDir,
      });
      const specStep = await getActiveStep(tempDir);
      assert.ok(specStep.compiledPrompt.includes("LIKELY_ACTIVE_MIGRATION"));
      assert.ok(specStep.compiledPrompt.includes("introduce a new target pattern"));
    } finally {
      await fs.remove(tempDir);
    }
  });

  it("reports ALIGNED with zero fast-path noise on aligned workspaces (including tech-agents itself)", async () => {
    const selfAudit = await auditWorkspaceAnchors(ROOT);
    assert.equal(
      selfAudit.status,
      "ALIGNED",
      `Expected tech-agents repo anchors to be ALIGNED, got discrepancies: ${JSON.stringify(selfAudit.discrepancies)}`
    );
    assert.ok(selfAudit.presentFiles.includes("AGENTS.md"));
    assert.ok(selfAudit.presentFiles.includes("GEMINI.md"));

    const cleanFastPrompt = await compileLensPrompt({
      lens: "quicky",
      task: "Inspect README typo",
      customCwd: ROOT,
    });
    assert.ok(!cleanFastPrompt.includes("AI Anchor Drift Notice"));
  });

  it("enforces ai_anchor_alignment in adr_schema.json soft checks and executes anchor_sync playbook E2E", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-anchor-sync-e2e-"));
    try {
      await fs.ensureDir(path.join(tempDir, "docs", "pages"));
      await fs.writeFile(path.join(tempDir, "CLAUDE.md"), "# Outdated Claude Rules\n- Run `npm run missing:cmd`\n");
      await fs.writeJson(path.join(tempDir, "package.json"), {
        name: "claude-only-repo",
        scripts: { test: "node -e 'process.exit(0)'" },
      });

      // 1. ADR missing ai_anchor_alignment must fail soft check
      const incompleteAdr = {
        title: "ADR: Payment Service",
        status: "PROPOSED",
        context: "Payment service needs idempotent webhook handling for Stripe events.",
        decision: "Store webhook event IDs in a unique database table within the same transaction.",
        consequences: { positive: ["Idempotent"], negative: ["Extra write"] },
        rollback_strategy: "Disable deduplication check via feature flag.",
      };
      await fs.writeFile(
        path.join(tempDir, "docs", "pages", "bad-adr.md"),
        `---\n${JSON.stringify(incompleteAdr, null, 2)}\n---\n# Bad ADR`
      );
      const badCheck = await runSoftChecks(["checks/schemas/adr_schema.json"], "docs/pages/bad-adr.md", {
        projectRoot: tempDir,
      });
      assert.equal(badCheck.pass, false);
      assert.ok(badCheck.errors.some((e) => e.includes("ai_anchor_alignment")));

      // 2. ADR with valid ai_anchor_alignment passes soft check
      const validAdr = {
        ...incompleteAdr,
        ai_anchor_alignment: {
          status: "STALE_SYNC_PLANNED",
          files_checked: ["CLAUDE.md"],
          discrepancies: ["Script missing:cmd does not exist in package.json"],
          resolution: "User confirmed updating CLAUDE.md to use npm test during implementation.",
        },
      };
      await fs.writeFile(
        path.join(tempDir, "docs", "pages", "good-adr.md"),
        `---\n${JSON.stringify(validAdr, null, 2)}\n---\n# Good ADR`
      );
      const goodCheck = await runSoftChecks(["checks/schemas/adr_schema.json"], "docs/pages/good-adr.md", {
        projectRoot: tempDir,
      });
      assert.equal(goodCheck.pass, true);

      // 3. Execute anchor_sync playbook E2E (only CLAUDE.md present)
      const startRes = await startPlaybook({
        playbookId: "anchor_sync",
        goal: "Audit and sync AI instruction files with project definitions",
        feature: "repo-anchors",
        cwd: tempDir,
      });
      assert.equal(startRes.active_step.id, "audit_anchors");

      const step1 = await getActiveStep(tempDir);
      assert.ok(step1.compiledPrompt.includes("- **Present AI Files (ONLY touch these if syncing):** `CLAUDE.md`\n"));
      assert.ok(step1.compiledPrompt.includes("MISSING_SCRIPT"));

      await requestGateApproval({
        gate: "anchor_direction",
        summary: "Confirmed stale CLAUDE.md — sync from codebase",
        cwd: tempDir,
      });
      await approveGate({ gate: "anchor_direction", cwd: tempDir });
      await fs.writeFile(
        path.join(tempDir, "docs", "pages", "repo-anchors-anchor-audit.md"),
        "# Audit\nConfirmed Code -> Docs sync for CLAUDE.md.\n"
      );

      const adv1 = await advanceStep(tempDir);
      assert.equal(adv1.active_step.id, "reconcile_anchors");

      await fs.writeFile(path.join(tempDir, "CLAUDE.md"), "# Claude Rules\n- Run `npm test`\n");
      await requestGateApproval({
        gate: "anchor_approval",
        summary: "Updated CLAUDE.md to match package.json scripts",
        cwd: tempDir,
      });
      await approveGate({ gate: "anchor_approval", cwd: tempDir });

      const adv2 = await advanceStep(tempDir);
      assert.equal(adv2.completed, true);
    } finally {
      await fs.remove(tempDir);
    }
  });
});
