#!/usr/bin/env node
import { Command } from "commander";
import path from "path";
import fs from "fs-extra";
import { fileURLToPath, pathToFileURL } from "url";
import { approveGate } from "../engine/state_manager.js";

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
  .command("link")
  .description("Link an agent persona or MCP usage guide to a local file (e.g., .cursorrules)")
  .argument("<agent>", "Name of the agent or 'mcp' for MCP Usage Guide")
  .argument("<target>", "Target file path")
  .action(async (agent, target) => {
    const isMcp = agent.toLowerCase() === "mcp";
    const targetName = isMcp ? "MCP usage guide" : `${agent} cognitive lens`;
    const personaPath = isMcp
      ? path.join(ROOT, "docs", "mcp_usage_guide.md")
      : path.join(ROOT, "lenses", `${agent.toLowerCase()}.md`);

    if (!(await fs.pathExists(personaPath))) {
      console.error(`Error: ${isMcp ? "MCP usage guide" : `Cognitive Lens '${agent}'`} not found.`);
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
