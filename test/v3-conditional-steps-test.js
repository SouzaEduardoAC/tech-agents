import assert from "assert";
import fs from "fs-extra";
import path from "path";
import os from "os";
import { describe, it } from "node:test";
import {
  loadPlaybook,
  startPlaybook,
  advanceStep,
  getPlaybookStatus,
  evaluateStepCondition,
} from "../engine/playbook_runner.js";
import { requestGateApproval, approveGate } from "../engine/state_manager.js";

describe("V3 Conditional Step Execution (when)", () => {
  it("skips compliance step in feature_dev when goal/feature have no matching security/compliance keywords", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-cond-skip-"));
    try {
      const startRes = await startPlaybook({
        playbookId: "feature_dev",
        goal: "Add dark mode toggle button",
        feature: "dark-mode",
        cwd: tempDir,
      });
      assert.strictEqual(startRes.step_index, 0);
      assert.strictEqual(startRes.active_step.id, "discovery");

      // Step 1: discovery (gate: prd, soft_checks: prd_schema.json)
      await fs.ensureDir(path.join(tempDir, "docs", "pages"));
      const prdData = {
        feature_name: "Dark Mode Toggle",
        problem_statement: "Users want a dark mode toggle button for reduced eye strain at night.",
        user_stories: ["As a user I want to toggle dark mode from the header."],
        acceptance_criteria: [
          { scenario: "Toggle theme", given: "on settings", when: "clicks toggle", then: "theme switches" },
        ],
        moscow_prioritization: { must_have: ["Theme toggle"], should_have: ["Persist preference"] },
        edge_cases: ["System preference mismatch"],
      };
      await fs.writeFile(
        path.join(tempDir, "docs", "pages", "dark-mode-prd.md"),
        `---\n${JSON.stringify(prdData, null, 2)}\n---\n# Dark Mode PRD`
      );
      await requestGateApproval({ gate: "prd", summary: "PRD complete", cwd: tempDir });
      await approveGate({ gate: "prd", cwd: tempDir });

      const adv1 = await advanceStep(tempDir);
      assert.strictEqual(adv1.step_index, 1);
      assert.strictEqual(adv1.active_step.id, "analysis");

      // Step 2: analysis (gate: discovery)
      await requestGateApproval({ gate: "discovery", summary: "Analysis complete", cwd: tempDir });
      await approveGate({ gate: "discovery", cwd: tempDir });

      const adv2 = await advanceStep(tempDir);
      assert.strictEqual(adv2.step_index, 2);
      assert.strictEqual(adv2.active_step.id, "architecture");

      // Step 3: architecture (gate: plan, soft_checks: adr_schema.json)
      const adrData = {
        title: "ADR: CSS Variable Theme Switching",
        status: "ACCEPTED",
        context: "Application needs consistent theme switching across all components with zero flicker.",
        decision: "Use CSS custom properties bound to a root data-theme attribute persisted in localStorage.",
        consequences: {
          positive: ["Zero runtime CSS-in-JS overhead"],
          negative: ["Requires auditing hardcoded hex colors"],
        },
        rollback_strategy: "Remove data-theme attribute toggle and fall back to default light palette.",
        ai_anchor_alignment: {
          status: "NO_AI_FILES",
          files_checked: [],
          discrepancies: [],
          resolution: "No AI files present; conventions sampled directly from workspace.",
        },
      };
      await fs.writeFile(
        path.join(tempDir, "docs", "pages", "dark-mode-architecture.md"),
        `---\n${JSON.stringify(adrData, null, 2)}\n---\n# Dark Mode ADR`
      );
      await requestGateApproval({ gate: "plan", summary: "ADR complete", cwd: tempDir });
      await approveGate({ gate: "plan", cwd: tempDir });

      // Advancing from architecture MUST skip compliance (index 3) and land on implementation (index 4)
      const adv3 = await advanceStep(tempDir);
      assert.strictEqual(adv3.completed, false);
      assert.strictEqual(adv3.step_index, 4);
      assert.strictEqual(adv3.active_step.id, "implementation");

      const status = await getPlaybookStatus(tempDir);
      assert.strictEqual(status.gates.compliance.status, "skipped");
      const skippedEntry = status.history.find((h) => h.step_id === "compliance");
      assert.ok(skippedEntry, "compliance step should appear in history");
      assert.strictEqual(skippedEntry.skipped, true);
      assert.strictEqual(skippedEntry.gate, "compliance");
    } finally {
      await fs.remove(tempDir);
    }
  });

  it("evaluates compliance step as shouldRun=true when goal matches trigger keywords", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-cond-run-"));
    try {
      await startPlaybook({
        playbookId: "feature_dev",
        goal: "Add Stripe billing checkout",
        cwd: tempDir,
      });

      const playbook = await loadPlaybook("feature_dev");
      const complianceStep = playbook.steps.find((s) => s.id === "compliance");
      assert.ok(complianceStep, "compliance step must exist in feature_dev");

      const evalRes = await evaluateStepCondition(complianceStep, {
        goal: "Add Stripe billing checkout",
        feature: "stripe-billing-checkout",
        projectRoot: tempDir,
      });
      assert.strictEqual(evalRes.shouldRun, true);
    } finally {
      await fs.remove(tempDir);
    }
  });

  it("supports file_exists conditions and logical OR across when keys", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-cond-file-"));
    try {
      const step = {
        id: "audit",
        when: {
          keywords: ["security"],
          file_exists: ["prisma/schema.prisma"],
        },
      };

      const missRes = await evaluateStepCondition(step, {
        goal: "Update footer link",
        feature: "footer-link",
        projectRoot: tempDir,
      });
      assert.strictEqual(missRes.shouldRun, false);

      await fs.ensureDir(path.join(tempDir, "prisma"));
      await fs.writeFile(path.join(tempDir, "prisma", "schema.prisma"), "// schema");

      const hitRes = await evaluateStepCondition(step, {
        goal: "Update footer link",
        feature: "footer-link",
        projectRoot: tempDir,
      });
      assert.strictEqual(hitRes.shouldRun, true);
    } finally {
      await fs.remove(tempDir);
    }
  });
});
