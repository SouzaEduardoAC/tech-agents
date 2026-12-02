import assert from "assert";
import path from "path";
import fs from "fs-extra";
import os from "os";
import { fileURLToPath } from "url";
import { startPlaybook, getActiveStep, advanceStep } from "../engine/playbook_runner.js";
import { detectPrimaryLens } from "../engine/prompt_compiler.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function run() {
  console.log("Starting Step 4 Test: Dynamic Stack Detection for Playbook Steps...");

  // 1. Setup mock Flutter project
  const flutterDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-flutter-stack-"));
  await fs.writeFile(path.join(flutterDir, "pubspec.yaml"), "name: mock_flutter_app\ndependencies:\n  flutter:\n    sdk: flutter\n", "utf-8");

  try {
    // Start component_scaffold (step 2 uses lens: auto)
    const session = await startPlaybook({
      playbookId: "component_scaffold",
      goal: "Implement Flutter biometric auth button",
      feature: "biometric-auth",
      cwd: flutterDir,
    });

    // Advance to Step 2 (implement_and_test - lens: auto -> lenses/mobile.md)
    await advanceStep(flutterDir);

    const step2 = await getActiveStep(flutterDir);
    assert.strictEqual(step2.step.id, "implement_and_test");
    assert.strictEqual(step2.step.lens, "lenses/mobile.md");
    assert.ok(step2.compiledPrompt.includes("## Dynamic Project Stack Guidance"));
    assert.ok(step2.compiledPrompt.includes("Flutter"));
    console.log("✅ PASS Step 2 (auto -> mobile lens) dynamically injected Flutter stack guidelines");
  } finally {
    await fs.remove(flutterDir).catch(() => {});
  }

  // 2. Setup mock React project
  const reactDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-react-stack-"));
  await fs.writeJson(path.join(reactDir, "package.json"), {
    name: "mock-react-app",
    dependencies: {
      react: "^18.0.0",
    },
  });
  await fs.writeFile(path.join(reactDir, "App.tsx"), "export default function App() { return null; }", "utf-8");

  try {
    const session = await startPlaybook({
      playbookId: "technical_refinement",
      goal: "Refine React Dashboard widget architecture",
      feature: "react-widget",
      cwd: reactDir,
    });

    const step1 = await getActiveStep(reactDir);
    assert.strictEqual(step1.step.id, "codebase_feasibility");
    assert(step1.compiledPrompt.includes("## Dynamic Project Stack Guidance"));
    assert(step1.compiledPrompt.includes("React"));
    console.log("✅ PASS Step 1 (Architect lens) dynamically injected React stack guidelines");

    // 3. Component scaffold in React project (auto -> frontend lens)
    await startPlaybook({
      playbookId: "component_scaffold",
      goal: "Build React Dashboard widget component",
      feature: "react-widget",
      cwd: reactDir,
    });
    await advanceStep(reactDir);

    const step2 = await getActiveStep(reactDir);
    assert.strictEqual(step2.step.id, "implement_and_test");
    assert.strictEqual(step2.step.lens, "lenses/frontend.md");
    assert.ok(step2.compiledPrompt.includes("## Dynamic Project Stack Guidance"));
    assert.ok(step2.compiledPrompt.includes("React"));
    console.log("✅ PASS Step 2 (auto -> frontend lens) dynamically injected React stack guidelines");
  } finally {
    await fs.remove(reactDir).catch(() => {});
  }

  // 4. Unit tests for detectPrimaryLens (package.json frontend vs backend fallback)
  const pkgOnlyReactDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-pkg-react-"));
  await fs.writeJson(path.join(pkgOnlyReactDir, "package.json"), {
    name: "mock-next-app",
    dependencies: { next: "^14.0.0" },
  });
  const emptyDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-empty-stack-"));
  const monorepoDir = await fs.mkdtemp(path.join(os.tmpdir(), "v3-monorepo-stack-"));
  await fs.ensureDir(path.join(monorepoDir, "mobile"));
  await fs.ensureDir(path.join(monorepoDir, "frontend"));
  await fs.writeFile(path.join(monorepoDir, "mobile", "pubspec.yaml"), "name: app\n");
  await fs.writeFile(path.join(monorepoDir, "frontend", "angular.json"), "{}");
  try {
    assert.strictEqual(await detectPrimaryLens("Add dark mode toggle", pkgOnlyReactDir), "lenses/frontend.md");
    assert.strictEqual(await detectPrimaryLens("Add REST API endpoint for users", pkgOnlyReactDir), "lenses/backend.md");
    assert.strictEqual(await detectPrimaryLens("Build user billing service", emptyDir), "lenses/backend.md");
    assert.strictEqual(await detectPrimaryLens("Build iOS biometric login", emptyDir), "lenses/mobile.md");
    // Monorepo: explicit goal intent must override incidental mobile/frontend markers
    assert.strictEqual(await detectPrimaryLens("Build Go backend API endpoint", monorepoDir), "lenses/backend.md");
    assert.strictEqual(await detectPrimaryLens("Build React dashboard widget", monorepoDir), "lenses/frontend.md");
    assert.strictEqual(await detectPrimaryLens("Refactor shared utilities", monorepoDir), "lenses/mobile.md");
    console.log("✅ PASS detectPrimaryLens unit checks (including monorepo goal-intent priority)");
  } finally {
    await fs.remove(pkgOnlyReactDir).catch(() => {});
    await fs.remove(emptyDir).catch(() => {});
    await fs.remove(monorepoDir).catch(() => {});
  }

  console.log("\n───────────────────────────────────────────────────────");
  console.log("ALL STEP 4 TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
