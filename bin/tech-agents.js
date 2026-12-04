#!/usr/bin/env node
import { Command } from "commander";
import path from "path";
import fs from "fs-extra";
import { fileURLToPath, pathToFileURL } from "url";
import { approveGate } from "../engine/state_manager.js";
import { installSkill, CANONICAL_SKILL_PATH } from "../engine/skill_installer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const pkg = fs.readJsonSync(path.join(ROOT, "package.json"));

const program = new Command();

program
  .name("tech-agents")
  .description("Universal bridge for AI Agents")
  .version(pkg.version);

program
  .command("serve")
  .description("Start the MCP server")
  .option("--strict-human-gates", "Disable the MCP pipeline_approve tool so gates can only be approved via CLI")
  .action(async (options) => {
    if (options.strictHumanGates) {
      process.env.TECH_AGENTS_STRICT_GATES = "1";
    }
    const serverPath = path.join(ROOT, "index.js");
    try {
      await import(pathToFileURL(serverPath).href);
    } catch (err) {
      process.stderr.write(`[tech-agents] Failed to start MCP server: ${err.message}\n`);
      process.exit(1);
    }
  });

program
  .command("approve")
  .description("Approve a pending human gate in the active playbook/pipeline session")
  .argument("<gate>", "Gate key to approve (e.g., prd, plan, execution)")
  .option("--cwd <dir>", "Project working directory", process.cwd())
  .action(async (gate, options) => {
    try {
      const res = await approveGate({ gate, cwd: options.cwd });
      if (res.alreadyApproved) {
        console.log(`Gate '${gate}' is already approved (approved at ${res.approved_at}).`);
      } else {
        console.log(`✅ Gate '${gate}' approved at ${res.approved_at}.`);
      }
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    }
  });

program
  .command("install-skill")
  .description("Install (or remove) the automatic playbook router skill for Codex, Antigravity (AGY), Claude Code, Cursor, and Windsurf")
  .option("-t, --target <targets>", "Comma-separated targets: codex, agy, claude, cursor, windsurf, or all", "all")
  .option("-g, --global", "Install into user-level global skill directories (~/.codex/skills, ~/.gemini/config/skills, ~/.claude/skills)")
  .option("-w, --workspace", "Install into active project workspace (.agents/skills, .claude/skills, .cursor/rules, .windsurf/rules)")
  .option("--cwd <dir>", "Workspace root directory when using --workspace", process.cwd())
  .option("--symlink", "Symlink SKILL.md instead of copying (useful for local repo development)")
  .option("--remove", "Remove previously installed tech-agents router skill files for the selected scope/targets")
  .action(async (options) => {
    try {
      const result = await installSkill({
        targets: options.target,
        global: Boolean(options.global),
        workspace: Boolean(options.workspace),
        symlink: Boolean(options.symlink),
        remove: Boolean(options.remove),
        cwd: options.cwd,
      });

      for (const act of result.actions) {
        const label = `[${act.targets.join(", ")}]`;
        if (act.method === "removed") {
          console.log(`🗑️  Removed ${label} (${act.scope}): ${act.destPath}`);
        } else if (act.method === "not_present") {
          console.log(`ℹ️  Already absent ${label} (${act.scope}): ${act.destPath}`);
        } else {
          console.log(`✅ Installed ${label} (${act.scope}, ${act.method}): ${act.destPath}`);
        }
      }

      if (!options.remove && result.skippedGlobalTargets.length > 0) {
        console.log(
          `ℹ️  Note: ${result.skippedGlobalTargets.join(", ")} rules are workspace-scoped. Run with '--workspace' inside a project to generate .cursor/rules/tech-agents.mdc and .windsurf/rules/tech-agents.md.`
        );
      }
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    }
  });

program
  .command("link")
  .description("Link an agent persona, router skill, or MCP usage guide to a local file (e.g., .cursorrules)")
  .argument("<agent>", "Name of the cognitive lens, 'skill' for router SKILL.md, or 'mcp' for MCP Usage Guide")
  .argument("<target>", "Target file path")
  .action(async (agent, target) => {
    const normalized = agent.toLowerCase();
    const isMcp = normalized === "mcp";
    const isSkill = normalized === "skill";
    const targetName = isMcp
      ? "MCP usage guide"
      : isSkill
        ? "playbook router skill"
        : `${agent} cognitive lens`;
    const personaPath = isMcp
      ? path.join(ROOT, "docs", "mcp_usage_guide.md")
      : isSkill
        ? CANONICAL_SKILL_PATH
        : path.join(ROOT, "lenses", `${normalized}.md`);

    if (!(await fs.pathExists(personaPath))) {
      console.error(`Error: ${targetName} not found.`);
      process.exit(1);
    }
    const absoluteTarget = path.resolve(process.cwd(), target);
    await fs.ensureDir(path.dirname(absoluteTarget));
    try {
      if (await fs.pathExists(absoluteTarget)) await fs.remove(absoluteTarget);
      
      try {
        await fs.symlink(personaPath, absoluteTarget);
        console.log(`Success: Symlinked ${targetName} to ${target}`);
      } catch (symlinkErr) {
        // Fall back to physical copy if symlink fails (e.g. on Windows without Developer Mode)
        await fs.copy(personaPath, absoluteTarget);
        console.log(`Success: Copied ${targetName} to ${target} (fallback due to symlink restrictions)`);
      }
    } catch (err) {
      console.error(`Error linking file: ${err.message}`);
      process.exit(1);
    }
  });

program
  .command("bootstrap")
  .description("[Deprecated] Legacy setup command — registration is now handled via MCP serve")
  .action(() => {
    console.warn("⚠️  [Deprecated] 'tech-agents bootstrap' is deprecated and no longer needed.");
    console.warn("   The MCP server is fully self-contained and serves personas dynamically.");
    console.warn("   Register the server directly in your AI client using:");
    console.warn("     mcp add tech-agents -- npx github:SouzaEduardoAC/tech-agents serve\n");
  });


program.parse();
