import assert from "assert";
import fs from "fs-extra";
import path from "path";
import os from "os";
import {
  executeCommand,
  detectProjectChecks,
  runHardChecks,
  validateSchema,
} from "../engine/check_runner.js";

async function runTests() {
  console.log("Starting V3 Phase 4 Deterministic Hard Check Tests...\n");

  // 1. Test executeCommand passing
  const passRes = await executeCommand("node -e 'console.log(\"PASS_OK\"); process.exit(0);'");
  assert.strictEqual(passRes.pass, true);
  assert.strictEqual(passRes.exitCode, 0);
  assert.ok(passRes.stdout.includes("PASS_OK"));
  console.log("✅ PASS executeCommand successfully runs and captures passing command");

  // 2. Test executeCommand failing
  const failRes = await executeCommand("node -e 'console.error(\"FATAL_ERROR\"); process.exit(42);'");
  assert.strictEqual(failRes.pass, false);
  assert.strictEqual(failRes.exitCode, 42);
  assert.ok(failRes.stderr.includes("FATAL_ERROR"));
  console.log("✅ PASS executeCommand captures failing exit code and stderr");

  // 3. Test executeCommand timeout
  const timeoutRes = await executeCommand("node -e 'setTimeout(() => {}, 5000)'", { timeout: 400 });
  assert.strictEqual(timeoutRes.pass, false);
  assert.strictEqual(timeoutRes.timedOut, true);
  console.log("✅ PASS executeCommand terminates on timeout");

  // 4. Test detectProjectChecks
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "check-runner-test-"));
  try {
    await fs.writeJson(path.join(tempDir, "package.json"), {
      name: "mock-pkg",
      scripts: {
        test: "jest",
        lint: "eslint .",
      },
    });

    const detected = await detectProjectChecks(tempDir);
    const hasTest = detected.some((d) => d.type === "test" && d.cmd === "npm test");
    const hasLint = detected.some((d) => d.type === "lint" && d.cmd === "npm run lint");
    assert.ok(hasTest, "Did not detect npm test script");
    assert.ok(hasLint, "Did not detect npm run lint script");
    console.log("✅ PASS detectProjectChecks accurately detects project test and lint runners");

    // 5. Test runHardChecks
    const runRes = await runHardChecks(
      [
        { cmd: "node -e 'process.exit(0)'" },
        { cmd: "node -e 'console.error(\"Linter error on line 12\"); process.exit(1)'" },
      ],
      { cwd: tempDir, projectRoot: tempDir }
    );
    assert.strictEqual(runRes.pass, false);
    assert.ok(runRes.errorMessage.includes("Linter error on line 12"));
    assert.ok(runRes.errorMessage.includes("HARD CHECK FAILED"));
    console.log("✅ PASS runHardChecks halts on first failure and formats error diagnostics for LLM context");

    // 5b. Test detect:test & detect:lint shorthand directives
    await fs.writeJson(path.join(tempDir, "package.json"), {
      name: "mock-pkg-detect",
      scripts: {
        test: "node -e 'process.exit(0)'",
        lint: "node -e 'console.error(\"Lint failure\"); process.exit(1)'",
      },
    });
    const detectFailRes = await runHardChecks(
      ["detect:test", "detect:lint"],
      { cwd: tempDir, projectRoot: tempDir }
    );
    assert.strictEqual(detectFailRes.pass, false);
    assert.strictEqual(detectFailRes.allResults.length, 2);
    assert.ok(detectFailRes.errorMessage.includes("Lint failure"));
    console.log("✅ PASS runHardChecks(['detect:test', 'detect:lint']) executes both and fails when lint exits 1");

    // 5c. Test unrecognized directive returns pass: false instead of silently skipping
    const unknownRes = await runHardChecks(["detect:unknown"], { cwd: tempDir, projectRoot: tempDir });
    assert.strictEqual(unknownRes.pass, false);
    assert.ok(unknownRes.errorMessage.includes("Unknown check directive"));
    console.log("✅ PASS runHardChecks(['detect:unknown']) fails loudly instead of silently skipping");

    // 5d. Test git:clean directive on dirty vs clean git repo (ignoring .squad-state-main.json)
    const gitTempDir = await fs.mkdtemp(path.join(os.tmpdir(), "check-runner-git-"));
    try {
      const { execSync } = await import("child_process");
      execSync("git init", { cwd: gitTempDir, stdio: "ignore" });
      execSync("git config user.name 'Test'", { cwd: gitTempDir, stdio: "ignore" });
      execSync("git config user.email 'test@example.com'", { cwd: gitTempDir, stdio: "ignore" });
      await fs.writeFile(path.join(gitTempDir, "README.md"), "# Init\n");
      execSync('git add README.md && git commit -m "init"', { cwd: gitTempDir, stdio: "ignore" });

      // Untracked .squad-state-main.json should still count as clean
      await fs.writeJson(path.join(gitTempDir, ".squad-state-main.json"), { ok: true });
      const cleanRes = await runHardChecks(["git:clean"], { cwd: gitTempDir, projectRoot: gitTempDir });
      assert.strictEqual(cleanRes.pass, true);
      assert.strictEqual(cleanRes.allResults.length, 1);

      // Untracked source file should fail git:clean
      await fs.writeFile(path.join(gitTempDir, "dirty.txt"), "uncommitted\n");
      const dirtyRes = await runHardChecks(["git:clean"], { cwd: gitTempDir, projectRoot: gitTempDir });
      assert.strictEqual(dirtyRes.pass, false);
      assert.strictEqual(dirtyRes.failingResult.exitCode, 1);
      console.log("✅ PASS runHardChecks(['git:clean']) ignores .squad-state-*.json and fails on dirty files");

      // Passing only projectRoot (without cwd) must execute commands in projectRoot, not process.cwd()
      const cwdCheckRes = await runHardChecks(
        [{ cmd: `node -e 'process.exit(process.cwd() === ${JSON.stringify(fs.realpathSync(gitTempDir))} ? 0 : 1)'` }],
        { projectRoot: gitTempDir }
      );
      assert.strictEqual(cwdCheckRes.pass, true);
      console.log("✅ PASS runHardChecks defaults execution cwd to projectRoot when cwd is omitted");
    } finally {
      await fs.remove(gitTempDir);
    }
  } finally {
    await fs.remove(tempDir);
  }

  // 6. Test validateSchema
  const sampleSchema = {
    type: "object",
    required: ["title", "status", "count"],
    properties: {
      title: { type: "string", minLength: 3 },
      status: { type: "string", enum: ["OPEN", "CLOSED"] },
      count: { type: "number" },
    },
  };

  const validData = { title: "Valid Title", status: "OPEN", count: 5 };
  const validRes = validateSchema(validData, sampleSchema);
  assert.strictEqual(validRes.valid, true);
  console.log("✅ PASS validateSchema validates compliant data");

  const invalidData = { title: "ab", status: "INVALID", count: "not a number" };
  const invalidRes = validateSchema(invalidData, sampleSchema);
  assert.strictEqual(invalidRes.valid, false);
  assert.strictEqual(invalidRes.errors.length, 3);
  console.log("✅ PASS validateSchema catches schema violations (length, enum, type)");

  // 6b. Test recursive validateSchema against real soft-check schemas
  const prdSchema = await fs.readJson(path.join(process.cwd(), "checks", "schemas", "prd_schema.json"));
  const missingNestedPrd = {
    feature_name: "OAuth SSO",
    problem_statement: "Customers need secure enterprise single sign-on.",
    user_stories: ["As a user I want SSO"],
    acceptance_criteria: [{ scenario: "Login", given: "on login", when: "submit", then: "logged in" }],
    moscow_prioritization: { must_have: ["SAML 2.0"] }, // missing should_have
    edge_cases: ["Expired token"],
  };
  const missingNestedRes = validateSchema(missingNestedPrd, prdSchema);
  assert.strictEqual(missingNestedRes.valid, false);
  assert.ok(missingNestedRes.errors.some((e) => e.includes("moscow_prioritization.should_have")));

  const missingItemFieldPrd = {
    ...missingNestedPrd,
    moscow_prioritization: { must_have: ["SAML 2.0"], should_have: ["Audit logs"] },
    acceptance_criteria: [{ scenario: "Login", given: "on login", when: "submit" }], // missing then
  };
  const missingItemRes = validateSchema(missingItemFieldPrd, prdSchema);
  assert.strictEqual(missingItemRes.valid, false);
  assert.ok(missingItemRes.errors.some((e) => e.includes("acceptance_criteria[0].then")));

  const acceptanceSchema = await fs.readJson(path.join(process.cwd(), "checks", "schemas", "acceptance_schema.json"));
  const outOfRangeAcceptance = {
    feature_name: "OAuth SSO",
    evaluated_scenarios: [{ scenario: "Login", criteria_met: true, evidence: "Tests pass" }],
    moscow_compliance: { must_have_percent: 150, should_have_percent: 80 },
    verdict: "ACCEPT",
  };
  const rangeRes = validateSchema(outOfRangeAcceptance, acceptanceSchema);
  assert.strictEqual(rangeRes.valid, false);
  assert.ok(rangeRes.errors.some((e) => e.includes("moscow_compliance.must_have_percent")));

  const auditSchema = await fs.readJson(path.join(process.cwd(), "checks", "schemas", "audit_schema.json"));
  const invalidEnumAudit = {
    target_scope: "Auth service",
    regulations_evaluated: ["GDPR"],
    threat_surface: ["Token theft"],
    findings: [{ severity: "BOGUS", category: "Auth", description: "Issue", remediation: "Fix" }],
    overall_verdict: "PASSED",
  };
  const enumItemRes = validateSchema(invalidEnumAudit, auditSchema);
  assert.strictEqual(enumItemRes.valid, false);
  assert.ok(enumItemRes.errors.some((e) => e.includes("findings[0].severity")));
  console.log("✅ PASS validateSchema recursively validates nested objects, array items, numeric bounds, and nested enums");

  console.log("\n───────────────────────────────────────────────────────");
  console.log("ALL V3 PHASE 4 TESTS PASSED SUCCESSFULLY!");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
