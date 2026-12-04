import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";
const AGENTS_ROOT = path.dirname(fileURLToPath(import.meta.url));
import {
  initPipelineSession,
  requestGateApproval,
  checkGateStatus,
  approveGate,
  isStrictHumanGatesEnabled,
} from "./engine/state_manager.js";
import {
  compileLensPrompt,
} from "./engine/prompt_compiler.js";
import {
  listPlaybooks,
  startPlaybook,
  getActiveStep,
  runActiveStepChecks,
  advanceStep,
  getPlaybookStatus,
} from "./engine/playbook_runner.js";

const pkg = fs.readJsonSync(path.join(AGENTS_ROOT, "package.json"));
const STRICT_HUMAN_GATES = isStrictHumanGatesEnabled();

const server = new Server(
  {
    name: "tech-agents",
    version: pkg.version,
  },
  {
    capabilities: {
      tools: {},
    },
  }
);


server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "list_agents",
        description: "List all available SDLC playbooks, cognitive lenses, and retrieve the complete MCP Usage Guide & Decision Flowchart.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "lens_prompt",
        description: "Retrieve a primed cognitive lens prompt for stateless, single-turn ad-hoc tasks or code reviews without starting a multi-step stateful playbook.",
        inputSchema: {
          type: "object",
          properties: {
            lens: { type: "string", description: "Name of the cognitive lens (e.g. architect, backend, frontend, mobile, compliance, po, qa, quicky, council, automata, researcher)." },
            task: { type: "string", description: "The task, question, or review request to perform." },
            context: { type: "string", description: "Optional code snippet, diff, or file contents to inject." },
            cwd: { type: "string", description: "Optional workspace root directory." },
          },
          required: ["lens", "task"],
        },
      },
      {
        name: "pipeline_start",
        description: [
          "Initialize a new pipeline session with a structured approval gate system.",
          "Call this at the very beginning of any Squad pipeline run to set up the state file.",
          "Creates .squad-state.json with all specified gates set to 'locked'.",
          "Returns the new session_id and a confirmation. Must be called before request_approval or check_gate.",
        ].join(" "),
        inputSchema: {
          type: "object",
          properties: {
            goal: { type: "string", description: "The pipeline goal string (the high-level task being orchestrated)." },
            gates: {
              type: "array",
              items: { type: "string" },
              description: "List of gate_key strings expected for this pipeline run (e.g., ['prd', 'plan', 'compliance', 'execution']).",
            },
            cwd: { type: "string", description: "Optional. The current working directory of the active project. Enforces project-level isolation when running under a global MCP daemon." },
          },
          required: ["goal", "gates"],
        },
      },
      {
        name: "request_approval",
        description: [
          "Signal that the current pipeline phase is complete and requires human approval before proceeding.",
          "Sets the specified gate to 'pending' and returns a hard STOP message.",
          "The pipeline MUST halt after this tool returns. Do NOT call any further agent tools until the human runs /squad:approve <gate_key>.",
          "Use check_gate at the start of the next phase to verify approval before continuing.",
        ].join(" "),
        inputSchema: {
          type: "object",
          properties: {
            gate: { type: "string", description: "The gate_key that requires approval (e.g., 'prd', 'plan', 'discovery', 'audit')." },
            artifact_path: { type: "string", description: "Optional path to the artifact file produced in this phase (e.g., 'docs/pages/feature-prd.md')." },
            summary: { type: "string", description: "A brief summary of what was completed in this phase and what the human should review." },
            cwd: { type: "string", description: "Optional. The current working directory of the active project. Enforces project-level isolation when running under a global MCP daemon." },
          },
          required: ["gate", "summary"],
        },
      },
      {
        name: "check_gate",
        description: [
          "Check whether a specific pipeline gate has been approved by a human before starting the next phase.",
          "Returns approved:true if the gate is approved. Returns an error if the gate is pending or locked.",
          "If no active pipeline session exists (no .squad-state.json), returns a soft advisory and allows the agent to proceed with prompt-level guardrails (standalone mode).",
          "ALWAYS call this at the start of each new pipeline phase to enforce the approval chain.",
        ].join(" "),
        inputSchema: {
          type: "object",
          properties: {
            gate: { type: "string", description: "The gate_key to check (e.g., 'prd', 'plan', 'discovery', 'audit')." },
            cwd: { type: "string", description: "Optional. The current working directory of the active project. Enforces project-level isolation when running under a global MCP daemon." },
          },
          required: ["gate"],
        },
      },
      ...(!STRICT_HUMAN_GATES
        ? [
            {
              name: "pipeline_approve",
              description: [
                "Approve a specific pipeline gate to unblock the next phase.",
                "Updates the gate status in .squad-state.json to 'approved' and records the approved_at timestamp.",
                "Must be called after request_approval has set the gate to pending.",
              ].join(" "),
              inputSchema: {
                type: "object",
                properties: {
                  gate: { type: "string", description: "The gate_key to approve (e.g., 'prd', 'plan', 'discovery', 'audit')." },
                  cwd: { type: "string", description: "Optional. The current working directory of the active project. Enforces project-level isolation when running under a global MCP daemon." },
                },
                required: ["gate"],
              },
            },
          ]
        : []),
      {
        name: "playbook_list",
        description: "List all available SDLC playbooks (e.g. feature_dev, bug_fix, security_audit, pr_review, consultation, full_sync, anchor_sync).",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "playbook_start",
        description: "Start a structured, state-machine driven SDLC playbook. Initializes session, locks approval gates, and sets active step.",
        inputSchema: {
          type: "object",
          properties: {
            playbook: { type: "string", description: "The playbook identifier (e.g. feature_dev, bug_fix, security_audit, pr_review, consultation, full_sync, anchor_sync)." },
            goal: { type: "string", description: "The high-level goal or task to execute." },
            feature: { type: "string", description: "Optional feature name or slug (e.g., 'oauth-sso'). Defaults to kebab-case slug derived from goal." },
            cwd: { type: "string", description: "Optional workspace root directory." },
          },
          required: ["playbook", "goal"],
        },
      },
      {
        name: "playbook_step",
        description: "Get the active step context, compiled prompt, cognitive lens, and scoped toolbox permissions for the current playbook session.",
        inputSchema: {
          type: "object",
          properties: {
            cwd: { type: "string", description: "Optional workspace root directory." },
          },
        },
      },
      {
        name: "playbook_run_checks",
        description: "Execute the configured hard checks (test suites, linters, static scanners) locally for the active playbook step.",
        inputSchema: {
          type: "object",
          properties: {
            cwd: { type: "string", description: "Optional workspace root directory." },
          },
        },
      },
      {
        name: "playbook_advance",
        description: "Advance to the next playbook step. Strictly enforces that configured hard checks have passed and human gates are approved.",
        inputSchema: {
          type: "object",
          properties: {
            cwd: { type: "string", description: "Optional workspace root directory." },
          },
        },
      },
      {
        name: "playbook_status",
        description: "Get the current status, active step, completed history, and gate states for the active playbook session.",
        inputSchema: {
          type: "object",
          properties: {
            cwd: { type: "string", description: "Optional workspace root directory." },
          },
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    if (name === "list_agents") {
      const guidePath = path.join(AGENTS_ROOT, "docs", "mcp_usage_guide.md");
      let guideContent = "";
      if (await fs.pathExists(guidePath)) {
        guideContent = await fs.readFile(guidePath, "utf-8");
      }

      const playbooks = await listPlaybooks();
      const lensFiles = (await fs.readdir(path.join(AGENTS_ROOT, "lenses")))
        .filter((f) => f.endsWith(".md"))
        .map((f) => path.basename(f, ".md"));

      const summary =
        `### V3 ARCHITECTURE: PLAYBOOKS & COGNITIVE LENSES\n\n` +
        `**Available SDLC Playbooks:**\n` +
        playbooks.map((p) => `- \`${p.id}\`: ${p.name} (${p.role}) - ${p.description}`).join("\n") +
        `\n\n**Available Cognitive Lenses (for 'lens_prompt'):**\n` +
        lensFiles.map((l) => `- \`${l}\``).join("\n") +
        (guideContent ? `\n\n${guideContent}` : "");

      return { content: [{ type: "text", text: summary }] };
    }

    if (name === "lens_prompt") {
      const { lens, task, context, cwd } = args;
      const finalPrompt = await compileLensPrompt({ lens, task, context, customCwd: cwd });
      return { content: [{ type: "text", text: finalPrompt }] };
    }

    if (name === "pipeline_start") {
      const { goal, gates, cwd } = args;
      if (!goal || !Array.isArray(gates) || gates.length === 0) {
        throw new Error("pipeline_start requires 'goal' (string) and 'gates' (non-empty array of strings).");
      }
      const { session_id, statePath } = await initPipelineSession({ goal, gates, cwd });
      return {
        content: [{
          type: "text",
          text: [
            `✅ Pipeline session initialized.`,
            `Session ID: ${session_id}`,
            `Goal: ${goal}`,
            `Gates registered (all locked): ${gates.join(", ")}`,
            `State file: ${statePath}`,
            ``,
            `Proceed with Phase 1. After each phase, call request_approval to pause for human sign-off.`,
            `Call check_gate at the START of each subsequent phase before doing any work.`,
          ].join("\n"),
        }],
      };
    }

    if (name === "request_approval") {
      const { gate, artifact_path, summary, cwd } = args;
      const res = await requestGateApproval({ gate, artifact_path, summary, cwd });
      if (res.standalone) {
        // Standalone mode — no active session, just emit a prompt-level STOP message
        return {
          content: [{
            type: "text",
            text: [
              `⏸️ PIPELINE PAUSED — GATE: ${gate}`,
              `Phase complete. Human approval required before the next phase can begin.`,
              artifact_path ? `Artifact: ${artifact_path}` : ``,
              `Summary: ${summary}`,
              ``,
              `No active Squad session detected. Running in standalone mode.`,
              `Please review the artifact above and explicitly tell the agent to proceed when ready.`,
              `DO NOT continue autonomously. PIPELINE STATUS: BLOCKED`,
            ].filter(Boolean).join("\n"),
          }],
        };
      }
      return {
        content: [{
          type: "text",
          text: [
            `⏸️ PIPELINE PAUSED — GATE: ${gate}`,
            `Phase complete. Human approval required before the next phase can begin.`,
            artifact_path ? `Artifact: ${artifact_path}` : ``,
            `Summary: ${summary}`,
            ``,
            STRICT_HUMAN_GATES
              ? `To proceed, the human must approve this gate by running in their terminal: tech-agents approve ${gate}`
              : `To proceed, the human must approve this gate. They can do this in chat (by running /squad:approve ${gate}) or by using the pipeline_approve tool.`,
            `DO NOT call any further agent tools until approval is registered.`,
            `PIPELINE STATUS: BLOCKED`,
          ].filter(Boolean).join("\n"),
        }],
      };
    }

    if (name === "check_gate") {
      const { gate, cwd } = args;
      try {
        const res = await checkGateStatus({ gate, cwd });
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              approved: true,
              message: res.standalone
                ? `No active Squad session — proceeding with prompt-level guardrails only. (Standalone mode: ${gate})`
                : `Gate '${gate}' approved at ${res.approved_at}. Proceed.`,
            }),
          }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: "text", text: `🚫 GATE BLOCKED: ${err.message}` }],
        };
      }
    }

    if (name === "pipeline_approve") {
      if (STRICT_HUMAN_GATES) {
        return {
          isError: true,
          content: [{
            type: "text",
            text: `🚫 STRICT GATE MODE: 'pipeline_approve' is disabled over MCP to prevent LLM self-approval. A human must run: tech-agents approve ${args?.gate || "<gate>"}`,
          }],
        };
      }
      const { gate, cwd } = args;
      try {
        const res = await approveGate({ gate, cwd });
        if (res.alreadyApproved) {
          return {
            content: [{
              type: "text",
              text: `Gate '${gate}' is already approved (approved at ${res.approved_at}).`,
            }],
          };
        }
        return {
          content: [{
            type: "text",
            text: `✅ Gate '${gate}' approved at ${res.approved_at}. The pipeline is now unblocked. The agent may proceed to the next phase.`,
          }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: "text", text: err.message }],
        };
      }
    }

    if (name === "playbook_list") {
      const playbooks = await listPlaybooks();
      return {
        content: [{
          type: "text",
          text: JSON.stringify(playbooks, null, 2),
        }],
      };
    }

    if (name === "playbook_start") {
      const { playbook, goal, cwd, feature } = args;
      if (!playbook || !goal) {
        throw new Error("playbook_start requires 'playbook' and 'goal'.");
      }
      const result = await startPlaybook({ playbookId: playbook, goal, cwd, feature });
      return {
        content: [{
          type: "text",
          text: [
            `✅ Playbook '${result.playbook_name || result.playbook_id}' started.`,
            `Session ID: ${result.session_id}`,
            `Goal: ${goal}`,
            `Feature Slug: ${result.feature}`,
            `Total steps: ${result.total_steps}`,
            result.active_step
              ? `Active step: ${result.step_index + 1}/${result.total_steps} (${result.active_step.id}) - ${result.active_step.name}`
              : `Active step: none (all steps skipped / completed)`,
            `State file: ${result.statePath}`,
            ``,
            `Call 'playbook_step' to inspect active instructions, lens, and tools.`,
          ].join("\n"),
        }],
      };
    }

    if (name === "playbook_step") {
      const { cwd } = args || {};
      const stepInfo = await getActiveStep(cwd);
      if (stepInfo.completed) {
        return {
          content: [{
            type: "text",
            text: `🎉 Playbook completed all steps. Session ID: ${stepInfo.session_id}`,
          }],
        };
      }
      return {
        content: [{
          type: "text",
          text: stepInfo.compiledPrompt,
        }],
      };
    }

    if (name === "playbook_run_checks") {
      const { cwd } = args || {};
      const checkResults = await runActiveStepChecks(cwd);
      return {
        content: [{
          type: "text",
          text: JSON.stringify(checkResults, null, 2),
        }],
      };
    }

    if (name === "playbook_advance") {
      const { cwd } = args || {};
      const advanceResult = await advanceStep(cwd);
      return {
        content: [{
          type: "text",
          text: advanceResult.completed
            ? `🎉 Playbook completed successfully!`
            : [
                `✅ Advanced to step ${advanceResult.step_index + 1}/${advanceResult.total_steps}: ${advanceResult.active_step?.id} (${advanceResult.active_step?.name})`,
                `Call 'playbook_step' to retrieve active instructions.`,
              ].join("\n"),
        }],
      };
    }

    if (name === "playbook_status") {
      const { cwd } = args || {};
      const status = await getPlaybookStatus(cwd);
      return {
        content: [{
          type: "text",
          text: JSON.stringify(status, null, 2),
        }],
      };
    }

    throw new Error(`Tool not found: ${name}`);
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error.message }] };
  }
});

try {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(`[tech-agents] MCP Server v${pkg.version} running on stdio\n`);
} catch (e) {
  process.stderr.write(`[tech-agents] FATAL: ${e.message}\n${e.stack}\n`);
  process.exit(1);
}
