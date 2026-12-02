import { exec } from "child_process";
import fs from "fs-extra";
import path from "path";
import yaml from "yaml";
import { fileURLToPath } from "url";

const AGENTS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Executes a shell command locally with timeout protection and captures exit code, stdout, and stderr.
 */
export function executeCommand(cmd, options = {}) {
  const {
    cwd = process.cwd(),
    timeout = 60000,
    env = process.env,
    maxBuffer = 10 * 1024 * 1024,
  } = options;

  const startTime = Date.now();

  return new Promise((resolve) => {
    exec(
      cmd,
      {
        cwd,
        timeout,
        env,
        maxBuffer,
      },
      (error, stdout, stderr) => {
        const durationMs = Date.now() - startTime;
        const exitCode = error ? (error.code ?? (error.killed ? 124 : 1)) : 0;
        const pass = exitCode === 0;

        resolve({
          pass,
          exitCode,
          cmd,
          stdout: stdout.toString(),
          stderr: stderr.toString(),
          durationMs,
          timedOut: !!error?.killed,
          error: error ? error.message : null,
        });
      }
    );
  });
}

/**
 * Automatically inspects the project root to detect standard test and lint check commands.
 */
export async function detectProjectChecks(projectRoot) {
  const checks = [];
  const root = projectRoot || process.cwd();

  // 1. Node.js (package.json)
  const pkgPath = path.join(root, "package.json");
  if (await fs.pathExists(pkgPath)) {
    try {
      const pkg = await fs.readJson(pkgPath);
      const scripts = pkg.scripts || {};
      if (scripts.test && scripts.test !== "echo \"Error: no test specified\" && exit 1") {
        checks.push({ type: "test", cmd: "npm test" });
      }
      if (scripts.lint) {
        checks.push({ type: "lint", cmd: "npm run lint" });
      }
      if (scripts.typecheck || scripts["type-check"]) {
        checks.push({ type: "typecheck", cmd: scripts.typecheck ? "npm run typecheck" : "npm run type-check" });
      }
    } catch (e) {
      // Ignore package read errors
    }
  }

  // 2. Rust (Cargo.toml)
  if (await fs.pathExists(path.join(root, "Cargo.toml"))) {
    checks.push({ type: "test", cmd: "cargo test" });
  }

  // 3. Go (go.mod)
  if (await fs.pathExists(path.join(root, "go.mod"))) {
    checks.push({ type: "test", cmd: "go test ./..." });
  }

  // 4. Python (pyproject.toml, pytest.ini, requirements.txt)
  if (
    (await fs.pathExists(path.join(root, "pyproject.toml"))) ||
    (await fs.pathExists(path.join(root, "pytest.ini"))) ||
    (await fs.pathExists(path.join(root, "setup.py")))
  ) {
    checks.push({ type: "test", cmd: "pytest" });
  }

  // 5. Flutter / Dart (pubspec.yaml)
  if (await fs.pathExists(path.join(root, "pubspec.yaml"))) {
    checks.push({ type: "test", cmd: "flutter test" });
  }

  // 6. Java (pom.xml, build.gradle)
  if (await fs.pathExists(path.join(root, "pom.xml"))) {
    checks.push({ type: "test", cmd: "mvn test" });
  } else if (await fs.pathExists(path.join(root, "build.gradle")) || await fs.pathExists(path.join(root, "build.gradle.kts"))) {
    checks.push({ type: "test", cmd: "./gradlew test" });
  }

  // 7. .NET (*.sln, *.csproj)
  const rootEntries = await fs.readdir(root).catch(() => []);
  if (rootEntries.some((name) => name.endsWith(".sln") || name.endsWith(".csproj"))) {
    checks.push({ type: "test", cmd: "dotnet test" });
  }

  return checks;
}

/**
 * Resolves a single hard-check definition into an array of shell commands to run,
 * or returns an immediate failure object for unrecognized/missing directives.
 */
async function resolveCheckCommands(checkDef, projectRoot, getDetected) {
  if (!checkDef) {
    return { cmds: [] };
  }

  // Case A: String shorthand ("detect:test", "detect:lint", "detect:typecheck", "git:clean")
  if (typeof checkDef === "string") {
    const directive = checkDef.trim();
    if (directive === "detect:test") {
      const detected = await getDetected();
      const found = detected.find((d) => d.type === "test");
      if (found) {
        return { cmds: [found.cmd] };
      }
      if (process.platform !== "win32") {
        const standardTestPath = path.join(AGENTS_ROOT, "checks", "hard", "standard_test.sh");
        if (await fs.pathExists(standardTestPath)) {
          return { cmds: [`bash "${standardTestPath}" "${projectRoot}"`] };
        }
      }
      return { cmds: [] };
    }

    if (directive === "detect:lint") {
      const detected = await getDetected();
      const found = detected.find((d) => d.type === "lint");
      if (found) {
        return { cmds: [found.cmd] };
      }
      if (process.platform !== "win32") {
        const standardLintPath = path.join(AGENTS_ROOT, "checks", "hard", "standard_lint.sh");
        if (await fs.pathExists(standardLintPath)) {
          return { cmds: [`bash "${standardLintPath}" "${projectRoot}"`] };
        }
      }
      return { cmds: [] };
    }

    if (directive === "detect:typecheck") {
      const detected = await getDetected();
      const found = detected.find((d) => d.type === "typecheck");
      return { cmds: found ? [found.cmd] : [] };
    }

    if (directive === "git:clean") {
      if (process.platform === "win32") {
        return {
          customCheck: async (timeout) => {
            const res = await executeCommand('git status --porcelain -- ":!.squad-state-*.json"', {
              cwd: projectRoot,
              timeout,
            });
            if (!res.pass) return res;
            const dirty = res.stdout.trim();
            if (dirty) {
              return {
                ...res,
                pass: false,
                exitCode: 1,
                stderr: `❌ Git working directory is dirty:\n${dirty}`,
              };
            }
            return res;
          },
        };
      }
      const gitCleanPath = path.join(AGENTS_ROOT, "checks", "hard", "git_clean.sh");
      return { cmds: [`bash "${gitCleanPath}" "${projectRoot}"`] };
    }

    return {
      error: {
        pass: false,
        failedCommand: checkDef,
        errorMessage: `❌ HARD CHECK FAILED: Unknown check directive '${checkDef}'.`,
      },
    };
  }

  // Case B: Object { cmd: "..." }
  if (checkDef.cmd) {
    return { cmds: [checkDef.cmd] };
  }

  // Case C: Object { script: "checks/hard/..." }
  if (checkDef.script) {
    const resolvedScript = path.isAbsolute(checkDef.script)
      ? checkDef.script
      : path.join(AGENTS_ROOT, checkDef.script);
    if (!(await fs.pathExists(resolvedScript))) {
      return {
        error: {
          pass: false,
          failedCommand: checkDef.script,
          errorMessage: `❌ HARD CHECK FAILED: Check script not found '${checkDef.script}'.`,
        },
      };
    }
    return { cmds: [`bash "${resolvedScript}" "${projectRoot}"`] };
  }

  // Case D: Object { auto_detect: true, types?: string[], fallback?: string }
  if (checkDef.auto_detect) {
    const detected = await getDetected();
    const matched = Array.isArray(checkDef.types)
      ? detected.filter((d) => checkDef.types.includes(d.type))
      : detected;

    if (matched.length > 0) {
      return { cmds: matched.map((d) => d.cmd) };
    }
    if (checkDef.fallback) {
      return { cmds: [checkDef.fallback] };
    }
    return { cmds: [] };
  }

  return { cmds: [] };
}

/**
 * Runs a list of hard checks defined in a playbook step.
 */
export async function runHardChecks(stepHardChecks = [], options = {}) {
  const { projectRoot = process.cwd(), cwd, timeout = 60000 } = options;
  const effectiveCwd = cwd || projectRoot;
  const results = [];
  let cachedDetected = null;
  const getDetected = async () => {
    if (!cachedDetected) {
      cachedDetected = await detectProjectChecks(projectRoot);
    }
    return cachedDetected;
  };

  for (const checkDef of stepHardChecks) {
    const resolved = await resolveCheckCommands(checkDef, projectRoot, getDetected);
    if (resolved.error) {
      return {
        ...resolved.error,
        allResults: results,
      };
    }

    if (resolved.customCheck) {
      const res = await resolved.customCheck(timeout);
      results.push(res);
      if (!res.pass) {
        return {
          pass: false,
          failedCommand: res.cmd,
          failingResult: res,
          allResults: results,
          errorMessage: formatCheckFailure(res),
        };
      }
      continue;
    }

    for (const cmdToRun of resolved.cmds) {
      const res = await executeCommand(cmdToRun, { cwd: effectiveCwd, timeout });
      results.push(res);

      if (!res.pass) {
        return {
          pass: false,
          failedCommand: cmdToRun,
          failingResult: res,
          allResults: results,
          errorMessage: formatCheckFailure(res),
        };
      }
    }
  }

  return {
    pass: true,
    allResults: results,
  };
}

/**
 * Formats a failing check result into an actionable error message for the LLM.
 */
export function formatCheckFailure(res) {
  return [
    `❌ HARD CHECK FAILED: \`${res.cmd}\` exited with code ${res.exitCode} (${res.durationMs}ms)`,
    res.timedOut ? `⚠️ Execution timed out.` : ``,
    res.stderr ? `### STDERR:\n\`\`\`\n${res.stderr.trim()}\n\`\`\`` : ``,
    res.stdout ? `### STDOUT:\n\`\`\`\n${res.stdout.trim().slice(-2000)}\n\`\`\`` : ``,
    `Directive: Fix the errors above before proceeding. The step transition is blocked.`,
  ].filter(Boolean).join("\n");
}

/**
 * Recursively validates a value against a JSON schema node, collecting human-readable errors.
 */
function validateValue(val, propSchema, pathLabel, errors) {
  if (!propSchema || typeof propSchema !== "object") return;

  const label = pathLabel || "(root)";

  if (propSchema.type) {
    if (propSchema.type === "array" && !Array.isArray(val)) {
      errors.push(`Field '${label}' must be an array`);
    } else if (propSchema.type === "string" && typeof val !== "string") {
      errors.push(`Field '${label}' must be a string`);
    } else if (propSchema.type === "number" && (typeof val !== "number" || Number.isNaN(val))) {
      errors.push(`Field '${label}' must be a number`);
    } else if (propSchema.type === "boolean" && typeof val !== "boolean") {
      errors.push(`Field '${label}' must be a boolean`);
    } else if (propSchema.type === "object" && (typeof val !== "object" || val === null || Array.isArray(val))) {
      errors.push(`Field '${label}' must be an object`);
    }
  }

  if (Array.isArray(propSchema.enum) && !propSchema.enum.includes(val)) {
    errors.push(`Field '${label}' has invalid value '${val}'. Expected one of: ${propSchema.enum.join(", ")}`);
  }

  if (propSchema.minLength !== undefined && typeof val === "string" && val.length < propSchema.minLength) {
    errors.push(`Field '${label}' length (${val.length}) is less than minLength (${propSchema.minLength})`);
  }

  if (typeof val === "number" && !Number.isNaN(val)) {
    if (propSchema.minimum !== undefined && val < propSchema.minimum) {
      errors.push(`Field '${label}' (${val}) is less than minimum (${propSchema.minimum})`);
    }
    if (propSchema.maximum !== undefined && val > propSchema.maximum) {
      errors.push(`Field '${label}' (${val}) exceeds maximum (${propSchema.maximum})`);
    }
  }

  if (propSchema.minItems !== undefined && Array.isArray(val) && val.length < propSchema.minItems) {
    errors.push(`Field '${label}' items count (${val.length}) is less than minItems (${propSchema.minItems})`);
  }

  const isPlainObject = typeof val === "object" && val !== null && !Array.isArray(val);
  if (isPlainObject && (propSchema.type === "object" || propSchema.properties || propSchema.required)) {
    if (Array.isArray(propSchema.required)) {
      for (const req of propSchema.required) {
        if (val[req] === undefined || val[req] === null) {
          const childPath = pathLabel ? `${pathLabel}.${req}` : req;
          errors.push(`Missing required field: '${childPath}'`);
        }
      }
    }

    if (propSchema.properties) {
      for (const [key, childSchema] of Object.entries(propSchema.properties)) {
        if (val[key] !== undefined && val[key] !== null) {
          const childPath = pathLabel ? `${pathLabel}.${key}` : key;
          validateValue(val[key], childSchema, childPath, errors);
        }
      }
    }
  }

  if (Array.isArray(val) && propSchema.items) {
    for (let i = 0; i < val.length; i++) {
      validateValue(val[i], propSchema.items, `${label}[${i}]`, errors);
    }
  }
}

/**
 * Recursive JSON schema validator for soft checks.
 * Validates required properties, types, enums, string/array bounds, numeric ranges, and nested objects/items.
 */
export function validateSchema(data, schema, fieldPath = "") {
  const errors = [];

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { valid: false, errors: ["Data root must be an object"] };
  }

  validateValue(data, schema, fieldPath, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Extracts structured key-value data from an artifact's Markdown, YAML frontmatter, or code blocks.
 */
export function extractStructuredData(rawContent) {
  if (!rawContent || typeof rawContent !== "string") return {};

  // 1. Check for YAML frontmatter
  const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    try {
      const parsed = yaml.parse(fmMatch[1]);
      if (parsed && typeof parsed === "object") return parsed;
    } catch (e) {}
  }

  // 2. Check for JSON code block
  const jsonMatch = rawContent.match(/```json\r?\n([\s\S]*?)\r?\n```/i);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[1]);
      if (parsed && typeof parsed === "object") return parsed;
    } catch (e) {}
  }

  // 3. Check for YAML code block
  const yamlMatch = rawContent.match(/```ya?ml\r?\n([\s\S]*?)\r?\n```/i);
  if (yamlMatch) {
    try {
      const parsed = yaml.parse(yamlMatch[1]);
      if (parsed && typeof parsed === "object") return parsed;
    } catch (e) {}
  }

  // 4. Fallback: Parse Markdown headings into an object
  const headings = {};
  const lines = rawContent.split(/\r?\n/);
  let currentKey = null;
  let currentText = [];

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      if (currentKey) {
        headings[currentKey] = currentText.join("\n").trim();
      }
      currentKey = headingMatch[1].toLowerCase().replace(/[^\w\s]/g, "").trim().replace(/\s+/g, "_");
      currentText = [];
    } else if (currentKey) {
      currentText.push(line);
    }
  }
  if (currentKey) {
    headings[currentKey] = currentText.join("\n").trim();
  }

  return headings;
}

/**
 * Runs soft checks (JSON Schema validation) against an output artifact file.
 */
export async function runSoftChecks(stepSoftChecks = [], outputArtifactPath, options = {}) {
  const { projectRoot = process.cwd() } = options;

  if (!stepSoftChecks || stepSoftChecks.length === 0) {
    return { pass: true, message: "No soft checks configured for this step." };
  }

  if (!outputArtifactPath) {
    return { pass: true, message: "No output artifact path specified for soft checks." };
  }

  const fullPath = path.isAbsolute(outputArtifactPath)
    ? outputArtifactPath
    : path.join(projectRoot, outputArtifactPath);

  if (!(await fs.pathExists(fullPath))) {
    return {
      pass: false,
      artifactPath: outputArtifactPath,
      errorMessage: [
        `❌ SOFT CHECK FAILED: Required output artifact does not exist on disk: \`${outputArtifactPath}\``,
        `Directive: You must generate and write the required artifact before advancing this step.`,
      ].join("\n"),
    };
  }

  const rawContent = await fs.readFile(fullPath, "utf-8");
  const data = extractStructuredData(rawContent);

  for (const schemaRef of stepSoftChecks) {
    let fullSchemaPath = path.isAbsolute(schemaRef)
      ? schemaRef
      : path.join(AGENTS_ROOT, schemaRef);

    if (!(await fs.pathExists(fullSchemaPath))) {
      continue;
    }

    const schema = await fs.readJson(fullSchemaPath);
    const res = validateSchema(data, schema);
    if (!res.valid) {
      return {
        pass: false,
        artifactPath: outputArtifactPath,
        schema: path.basename(schemaRef),
        errors: res.errors,
        errorMessage: [
          `❌ SOFT CHECK FAILED: Artifact \`${outputArtifactPath}\` does not satisfy schema \`${path.basename(schemaRef)}\`.`,
          `Violations:`,
          ...res.errors.map((err) => `  - ${err}`),
          `Directive: Update the artifact to provide all required fields matching the schema specification.`,
        ].join("\n"),
      };
    }
  }

  return {
    pass: true,
    artifactPath: outputArtifactPath,
    message: `All soft checks passed for \`${outputArtifactPath}\`.`,
  };
}
