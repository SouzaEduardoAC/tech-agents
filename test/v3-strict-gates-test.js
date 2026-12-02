import test from "node:test";
import assert from "node:assert";
import { spawn, execFileSync } from "child_process";
import path from "path";
import fs from "fs-extra";
import os from "os";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI_PATH = path.join(ROOT, "bin", "tech-agents.js");

function sendRequest(proc, msg, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => {
      proc.stdout.off("data", onData);
      reject(new Error(`Timeout waiting for response to ${msg.method || "call"}`));
    }, timeoutMs);

    const onData = (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      for (let i = 0; i < lines.length - 1; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed.id === msg.id) {
            clearTimeout(timer);
            proc.stdout.off("data", onData);
            return resolve(parsed);
          }
        } catch {
          // Wait for complete JSON line
        }
      }
      buffer = lines[lines.length - 1];
    };

    proc.stdout.on("data", onData);
    proc.stdin.write(JSON.stringify(msg) + "\n");
  });
}

test("Strict human gates mode blocks MCP pipeline_approve and allows CLI tech-agents approve", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "tech-agents-v3-strict-gates-"));
  const proc = spawn("node", [CLI_PATH, "serve", "--strict-human-gates"], {
    cwd: ROOT,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: "test" },
  });

  let msgId = 1;
  const nextId = () => msgId++;

  try {
    // 1. Initialize MCP server
    const initRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "strict-gates-test", version: "1.0.0" },
      },
    });
    assert.strictEqual(initRes.result.serverInfo.name, "tech-agents");

    // 2. Assert tools/list omits pipeline_approve
    const toolsRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/list",
      params: {},
    });
    const toolNames = toolsRes.result.tools.map((t) => t.name);
    assert.ok(!toolNames.includes("pipeline_approve"), "pipeline_approve must be omitted in strict mode");
    assert.ok(toolNames.includes("request_approval"), "request_approval must remain registered");
    assert.ok(toolNames.includes("check_gate"), "check_gate must remain registered");

    // 3. Start a playbook and call request_approval on gate 'prd'
    const startRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: {
        name: "playbook_start",
        arguments: {
          playbook: "feature_dev",
          goal: "Implement strict human gate verification",
          cwd: tempDir,
        },
      },
    });
    assert.ok(!startRes.error && !startRes.result.isError);

    // 3a. playbook_step prompt must direct human to CLI approve (not disabled pipeline_approve)
    const stepRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: { name: "playbook_step", arguments: { cwd: tempDir } },
    });
    assert.ok(!stepRes.error && !stepRes.result.isError);
    const stepText = stepRes.result.content[0].text;
    assert.ok(stepText.includes("tech-agents approve prd"), "playbook_step should instruct CLI approve in strict mode");
    assert.ok(!stepText.includes("pipeline_approve"), "playbook_step must not reference disabled pipeline_approve in strict mode");

    const reqApprovalRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: {
        name: "request_approval",
        arguments: {
          gate: "prd",
          summary: "PRD draft ready for strict human review",
          cwd: tempDir,
        },
      },
    });
    assert.ok(!reqApprovalRes.error && !reqApprovalRes.result.isError);
    const reqText = reqApprovalRes.result.content[0].text;
    assert.ok(reqText.includes("tech-agents approve prd"), "Expected CLI approval instructions in strict mode");
    assert.ok(!reqText.includes("pipeline_approve"), "Should not suggest pipeline_approve in strict mode");

    // 3b. check_gate while pending must also direct human to CLI approve (not pipeline_approve)
    const pendingCheckRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: { name: "check_gate", arguments: { gate: "prd", cwd: tempDir } },
    });
    assert.strictEqual(pendingCheckRes.result.isError, true);
    const pendingText = pendingCheckRes.result.content[0].text;
    assert.ok(pendingText.includes("tech-agents approve prd"), "Pending check_gate should instruct CLI approve in strict mode");
    assert.ok(!pendingText.includes("pipeline_approve"), "Pending check_gate must not mention pipeline_approve in strict mode");

    // 4. Direct call to pipeline_approve over MCP must be rejected
    const selfApproveRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: {
        name: "pipeline_approve",
        arguments: {
          gate: "prd",
          cwd: tempDir,
        },
      },
    });
    assert.strictEqual(selfApproveRes.result.isError, true);
    assert.ok(
      selfApproveRes.result.content[0].text.includes("STRICT GATE MODE"),
      `Expected STRICT GATE MODE error, got: ${selfApproveRes.result.content[0].text}`
    );

    // 5. Out-of-band CLI approval succeeds
    const cliOut = execFileSync("node", [CLI_PATH, "approve", "prd", "--cwd", tempDir], {
      encoding: "utf-8",
    });
    assert.ok(cliOut.includes("approved"), `Expected CLI approval output, got: ${cliOut}`);

    // Idempotent second CLI approval also exits 0
    const cliOutAgain = execFileSync("node", [CLI_PATH, "approve", "prd", "--cwd", tempDir], {
      encoding: "utf-8",
    });
    assert.ok(cliOutAgain.includes("already approved"), `Expected idempotent message, got: ${cliOutAgain}`);

    // Locked gate CLI approval exits non-zero
    assert.throws(() => {
      execFileSync("node", [CLI_PATH, "approve", "plan", "--cwd", tempDir], {
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    }, /CANNOT APPROVE LOCKED GATE/);

    // 6. check_gate over MCP now confirms approval
    const checkRes = await sendRequest(proc, {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: {
        name: "check_gate",
        arguments: {
          gate: "prd",
          cwd: tempDir,
        },
      },
    });
    assert.ok(!checkRes.error && !checkRes.result.isError);
    const checkData = JSON.parse(checkRes.result.content[0].text);
    assert.strictEqual(checkData.approved, true);
  } finally {
    proc.kill();
    await fs.remove(tempDir).catch(() => {});
  }
});
