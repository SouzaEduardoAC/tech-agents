import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { execFileSync } from "child_process";
import fs from "fs-extra";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { listPlaybooks } from "../engine/playbook_runner.js";
import { discoverPresentAiFiles, auditWorkspaceAnchors } from "../engine/anchor_auditor.js";
import {
  CANONICAL_SKILL_PATH,
  SUPPORTED_TARGETS,
  resolveTargets,
  parseSkillMarkdown,
  renderSkillForFormat,
  installSkill,
} from "../engine/skill_installer.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN_PATH = path.join(ROOT, "bin", "tech-agents.js");

describe("V3 Automatic Playbook Router Skill & Multi-Target Installer", () => {
  it("validates canonical SKILL.md frontmatter, tiered policy, and workspace mirror parity", async () => {
    assert.ok(await fs.pathExists(CANONICAL_SKILL_PATH), "Missing canonical skills/tech-agents/SKILL.md");

    const workspaceSkillPath = path.join(ROOT, ".agents", "skills", "tech-agents", "SKILL.md");
    assert.ok(await fs.pathExists(workspaceSkillPath), "Missing workspace .agents/skills/tech-agents/SKILL.md");

    const canonicalRaw = await fs.readFile(CANONICAL_SKILL_PATH, "utf-8");
    const workspaceRaw = await fs.readFile(workspaceSkillPath, "utf-8");
    assert.equal(workspaceRaw, canonicalRaw, ".agents/skills/tech-agents/SKILL.md must match skills/tech-agents/SKILL.md");

    const { frontmatter, body } = parseSkillMarkdown(canonicalRaw);
    assert.equal(frontmatter.name, "tech-agents");
    assert.ok(
      typeof frontmatter.description === "string" && frontmatter.description.length >= 120,
      "SKILL.md description must be comprehensive enough to trigger on SDLC prompts"
    );
    assert.match(frontmatter.description, /playbook/i);
    assert.match(frontmatter.description, /lens_prompt/i);

    // Verify all 3 routing tiers and gate stop guardrails exist in body
    assert.match(body, /Tier 0/);
    assert.match(body, /Tier 1/);
    assert.match(body, /Tier 2/);
    assert.match(body, /NEVER SELF-APPROVE/);
  });

  it("enforces zero-drift coverage of all 15 playbooks, 11 lenses, and V3 MCP tools in SKILL.md", async () => {
    const canonicalRaw = await fs.readFile(CANONICAL_SKILL_PATH, "utf-8");
    const playbooks = await listPlaybooks();
    assert.ok(playbooks.length >= 15, `Expected at least 15 playbooks, found ${playbooks.length}`);

    for (const pb of playbooks) {
      assert.ok(
        canonicalRaw.includes(`\`${pb.id}\``),
        `Canonical SKILL.md is missing playbook '${pb.id}' — update skills/tech-agents/SKILL.md!`
      );
    }

    const readmeRaw = await fs.readFile(path.join(ROOT, "README.md"), "utf-8");
    assert.match(readmeRaw, /Complete 15-Playbook Routing & Disambiguation Matrix/);
    for (const pb of playbooks) {
      assert.ok(
        readmeRaw.includes(`| \`${pb.id}\` |`),
        `README.md Decision Matrix table is missing playbook '${pb.id}'`
      );
    }

    const lensFiles = (await fs.readdir(path.join(ROOT, "lenses")))
      .filter((f) => f.endsWith(".md"))
      .map((f) => path.basename(f, ".md"));
    assert.ok(lensFiles.length >= 11, `Expected at least 11 lenses, found ${lensFiles.length}`);

    for (const lens of lensFiles) {
      assert.ok(
        canonicalRaw.includes(`\`${lens}\``),
        `Canonical SKILL.md is missing cognitive lens '${lens}'`
      );
    }

    const requiredTools = [
      "playbook_start",
      "playbook_step",
      "playbook_run_checks",
      "playbook_advance",
      "playbook_status",
      "lens_prompt",
      "request_approval",
      "check_gate",
      "pipeline_approve",
    ];
    for (const toolName of requiredTools) {
      assert.ok(
        canonicalRaw.includes(toolName),
        `Canonical SKILL.md is missing V3 MCP tool '${toolName}'`
      );
    }
  });

  it("resolves target aliases and rejects unknown targets cleanly", () => {
    assert.deepEqual(resolveTargets("all"), SUPPORTED_TARGETS);
    assert.deepEqual(resolveTargets("antigravity,claude-code,openai"), ["agy", "claude", "codex"]);
    assert.deepEqual(resolveTargets("gemini,agy"), ["agy"]);
    assert.throws(() => resolveTargets("unknown-ide"), /Unknown skill target 'unknown-ide'/);
  });

  it("renders Cursor .mdc and Windsurf rule formats without duplicate SKILL frontmatter", async () => {
    const canonicalRaw = await fs.readFile(CANONICAL_SKILL_PATH, "utf-8");

    const cursorMdc = renderSkillForFormat(canonicalRaw, "cursor_mdc");
    assert.match(cursorMdc, /^---\ndescription: "/);
    assert.match(cursorMdc, /\nalwaysApply: true\n---\n/);
    assert.ok(!cursorMdc.includes("name: tech-agents"), "Cursor .mdc should strip SKILL.md 'name' frontmatter");
    assert.ok(cursorMdc.includes("playbook_start"), "Cursor .mdc must retain canonical router body");

    const windsurfMd = renderSkillForFormat(canonicalRaw, "windsurf_rule");
    assert.match(windsurfMd, /^---\ntrigger: always_on\ndescription: "/);
    assert.ok(!windsurfMd.includes("name: tech-agents"), "Windsurf rule should strip SKILL.md 'name' frontmatter");
    assert.ok(windsurfMd.includes("playbook_start"), "Windsurf rule must retain canonical router body");
  });

  it("installs and removes global and workspace targets across Codex, AGY, Claude, Cursor, and Windsurf", async () => {
    const tempHome = await fs.mkdtemp(path.join(os.tmpdir(), "v3-skill-home-"));
    const tempWorkspace = await fs.mkdtemp(path.join(os.tmpdir(), "v3-skill-ws-"));

    try {
      // 1. Global install (default target = all)
      const globalRes = await installSkill({
        targets: "all",
        global: true,
        homeDir: tempHome,
        cwd: tempWorkspace,
      });

      assert.deepEqual(globalRes.scopes, ["global"]);
      assert.deepEqual(globalRes.skippedGlobalTargets, ["cursor", "windsurf"]);

      const codexGlobal = path.join(tempHome, ".codex", "skills", "tech-agents", "SKILL.md");
      const agyGlobal = path.join(tempHome, ".gemini", "config", "skills", "tech-agents", "SKILL.md");
      const claudeGlobal = path.join(tempHome, ".claude", "skills", "tech-agents", "SKILL.md");

      assert.ok(await fs.pathExists(codexGlobal));
      assert.ok(await fs.pathExists(agyGlobal));
      assert.ok(await fs.pathExists(claudeGlobal));

      // 2. Workspace install (all 4 ecosystems)
      const wsRes = await installSkill({
        targets: "all",
        workspace: true,
        homeDir: tempHome,
        cwd: tempWorkspace,
      });

      assert.deepEqual(wsRes.scopes, ["workspace"]);
      // .agents/skills/tech-agents/SKILL.md serves both codex and agy in a single deduplicated write
      assert.equal(wsRes.actions.length, 4);

      const agentsWs = path.join(tempWorkspace, ".agents", "skills", "tech-agents", "SKILL.md");
      const claudeWs = path.join(tempWorkspace, ".claude", "skills", "tech-agents", "SKILL.md");
      const cursorWs = path.join(tempWorkspace, ".cursor", "rules", "tech-agents.mdc");
      const windsurfWs = path.join(tempWorkspace, ".windsurf", "rules", "tech-agents.md");

      assert.ok(await fs.pathExists(agentsWs));
      assert.ok(await fs.pathExists(claudeWs));
      assert.ok(await fs.pathExists(cursorWs));
      assert.ok(await fs.pathExists(windsurfWs));

      // 3. Ensure anchor_auditor ignores generated .cursor/rules/tech-agents.mdc in external repos
      await fs.writeJson(path.join(tempWorkspace, "package.json"), { name: "sample-app", version: "1.0.0" });
      const discovered = await discoverPresentAiFiles(tempWorkspace);
      assert.deepEqual(discovered, []);
      const audit = await auditWorkspaceAnchors(tempWorkspace);
      assert.equal(audit.status, "NO_AI_FILES");
      assert.equal(audit.discrepancies.length, 0);

      // 4. Symlink mode for SKILL.md targets
      const symRes = await installSkill({
        targets: "codex",
        global: true,
        symlink: true,
        homeDir: tempHome,
        cwd: tempWorkspace,
      });
      assert.ok(["symlink", "copy_fallback"].includes(symRes.actions[0].method));

      // 5. Removal cleans up files and empty skill directories
      await installSkill({
        targets: "all",
        global: true,
        workspace: true,
        remove: true,
        homeDir: tempHome,
        cwd: tempWorkspace,
      });

      assert.ok(!(await fs.pathExists(codexGlobal)));
      assert.ok(!(await fs.pathExists(path.dirname(codexGlobal))), "Empty skill folder should be pruned");
      assert.ok(!(await fs.pathExists(agentsWs)));
      assert.ok(!(await fs.pathExists(cursorWs)));
      assert.ok(!(await fs.pathExists(windsurfWs)));
    } finally {
      await fs.remove(tempHome);
      await fs.remove(tempWorkspace);
    }
  });

  it("supports CLI 'install-skill' and 'link skill' commands end-to-end", async () => {
    const tempWorkspace = await fs.mkdtemp(path.join(os.tmpdir(), "v3-skill-cli-"));
    try {
      // Target cursor without explicit --workspace flag auto-selects workspace scope
      const out = execFileSync(
        process.execPath,
        [BIN_PATH, "install-skill", "--target", "cursor,claude", "--workspace", "--cwd", tempWorkspace],
        { encoding: "utf-8" }
      );
      assert.match(out, /Installed/);
      assert.ok(await fs.pathExists(path.join(tempWorkspace, ".cursor", "rules", "tech-agents.mdc")));
      assert.ok(await fs.pathExists(path.join(tempWorkspace, ".claude", "skills", "tech-agents", "SKILL.md")));

      // Verify `link skill <target>`
      const linkedSkill = path.join(tempWorkspace, "custom-skill.md");
      const linkOut = execFileSync(
        process.execPath,
        [BIN_PATH, "link", "skill", linkedSkill],
        { cwd: tempWorkspace, encoding: "utf-8" }
      );
      assert.match(linkOut, /Success:/);
      assert.ok(await fs.pathExists(linkedSkill));
    } finally {
      await fs.remove(tempWorkspace);
    }
  });
});
