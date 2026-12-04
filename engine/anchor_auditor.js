import fs from "fs-extra";
import path from "path";
import { execSync } from "child_process";

const ROOT_AI_CANDIDATES = [
  "AGENTS.md",
  "GEMINI.md",
  "CLAUDE.md",
  ".cursorrules",
  ".clauderules",
  ".windsurfrules",
  ".github/copilot-instructions.md",
];

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".cache", ".idea", ".vscode",
  "dist", "build", "out", "target", ".next", ".nuxt", "coverage",
  "__pycache__", ".gradle", ".m2",
]);

const TRACKED_MANIFESTS = [
  "package.json",
  "pubspec.yaml",
  "go.mod",
  "Cargo.toml",
  "pyproject.toml",
  "requirements.txt",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
];

const PATH_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".py", ".go", ".rs", ".java", ".kt", ".cs", ".dart",
  ".vue", ".svelte", ".yaml", ".yml", ".json", ".toml",
  ".sh", ".md", ".sql", ".graphql", ".prisma", ".css", ".scss",
]);

const PLACEHOLDER_PREFIXES = [
  "path/to/",
  "your/",
  "example/",
  "examples/",
  "my-",
  "foo/",
  "bar/",
  "http://",
  "https://",
  "file://",
  "conversation://",
];

// High-signal package rules for JS/TS ecosystems (checked only when package.json exists)
const NPM_ECOSYSTEM_CHECKS = [
  { label: "Redux", regex: /\bredux(?:\s+toolkit)?\b/i, packages: ["@reduxjs/toolkit", "redux", "react-redux"] },
  { label: "Zustand", regex: /\bzustand\b/i, packages: ["zustand"] },
  { label: "MobX", regex: /\bmobx\b/i, packages: ["mobx", "mobx-react", "mobx-react-lite"] },
  { label: "Pinia", regex: /\bpinia\b/i, packages: ["pinia"] },
  { label: "Vuex", regex: /\bvuex\b/i, packages: ["vuex"] },
  { label: "NgRx", regex: /\bngrx\b/i, packages: ["@ngrx/store"] },
  { label: "Axios", regex: /\baxios\b/i, packages: ["axios"] },
  { label: "TanStack Query / React Query", regex: /\b(?:tanstack\s+query|react-query|@tanstack\/react-query)\b/i, packages: ["@tanstack/react-query", "react-query", "@tanstack/vue-query"] },
  { label: "SWR", regex: /\bswr\b/i, packages: ["swr"] },
  { label: "tRPC", regex: /\btrpc\b/i, packages: ["@trpc/server", "@trpc/client", "@trpc/react-query"] },
  { label: "Tailwind CSS", regex: /\btailwind(?:css)?\b/i, packages: ["tailwindcss"] },
  { label: "styled-components", regex: /\bstyled-components\b/i, packages: ["styled-components"] },
  { label: "Prisma", regex: /\bprisma\b/i, packages: ["prisma", "@prisma/client"] },
  { label: "Drizzle ORM", regex: /\bdrizzle(?:-orm)?\b/i, packages: ["drizzle-orm"] },
  { label: "TypeORM", regex: /\btypeorm\b/i, packages: ["typeorm"] },
  { label: "Mongoose", regex: /\bmongoose\b/i, packages: ["mongoose"] },
  { label: "Vitest", regex: /\bvitest\b/i, packages: ["vitest"] },
  { label: "Jest", regex: /\bjest\b/i, packages: ["jest", "@jest/globals", "ts-jest"] },
];

// High-signal package rules for Dart/Flutter ecosystems (checked only when pubspec.yaml exists)
const PUBSPEC_ECOSYSTEM_CHECKS = [
  { label: "Riverpod", regex: /\briverpod\b/i, packages: ["flutter_riverpod", "hooks_riverpod", "riverpod"] },
  { label: "BLoC", regex: /\bflutter_bloc\b|\bbloc\s+pattern\b/i, packages: ["flutter_bloc", "bloc"] },
  { label: "Provider", regex: /\bprovider\b/i, packages: ["provider"] },
  { label: "GetX", regex: /\bgetx\b/i, packages: ["get"] },
  { label: "Dio", regex: /\bdio\b/i, packages: ["dio"] },
  { label: "go_router", regex: /\bgo_router\b/i, packages: ["go_router"] },
];

const NEGATION_LINE_REGEX = /\b(do\s+not|don't|dont|never|avoid|without|instead\s+of|rather\s+than|migrat(?:e|ed|ing)\s+(?:away\s+)?from|replac(?:e|ed|ing)|deprecat(?:e|ed|ing)|prohibited|ban(?:ned)?|no\s+longer)\b/i;
const HISTORICAL_LINE_REGEX = /^\s*[-*]\s*(?:DONE|DEPRECATED|ARCHIVED)\b|\b(?:decommission(?:ed)?|removed\s+legacy|deleted|archived)\b/i;
const MIGRATION_HINT_REGEX = /\b(migrat(?:e|ing|ion)\s+to|transition(?:ing)?\s+to|moving\s+to|new\s+(?:standard|pattern|architecture)|target\s+(?:pattern|architecture)|all\s+new\s+(?:code|features)\s+must\s+use)\b/i;

function runGit(cmd, cwd) {
  try {
    return execSync(cmd, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Discovers ONLY the AI instruction files currently present in the target workspace.
 * Never creates or assumes missing vendor files.
 */
export async function discoverPresentAiFiles(projectRoot) {
  const present = [];

  for (const rel of ROOT_AI_CANDIDATES) {
    if (await fs.pathExists(path.join(projectRoot, rel))) {
      present.push(rel);
    }
  }

  const cursorRulesDir = path.join(projectRoot, ".cursor", "rules");
  if (await fs.pathExists(cursorRulesDir)) {
    const entries = await fs.readdir(cursorRulesDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (
        entry.isFile() &&
        (entry.name.endsWith(".md") || entry.name.endsWith(".mdc")) &&
        entry.name !== "tech-agents.mdc" &&
        entry.name !== "tech-agents.md"
      ) {
        present.push(`.cursor/rules/${entry.name}`);
      }
    }
  }

  return present;
}

/**
 * Collects actual manifests, scripts, installed packages, and git history metadata from disk.
 */
async function collectProjectReality(projectRoot) {
  const reality = {
    hasGit: false,
    headEpoch: null,
    latestManifestEpoch: null,
    hasPackageJson: false,
    npmPackages: new Set(),
    npmScripts: new Set(),
    hasPubspec: false,
    pubPackages: new Set(),
    presentManifests: [],
  };

  if (await fs.pathExists(path.join(projectRoot, ".git"))) {
    const headRaw = runGit("git log -1 --format=%ct", projectRoot);
    if (headRaw && /^\d+$/.test(headRaw)) {
      reality.hasGit = true;
      reality.headEpoch = Number(headRaw);
    } else {
      const insideWorkTree = runGit("git rev-parse --is-inside-work-tree", projectRoot);
      reality.hasGit = insideWorkTree === "true";
    }
  }

  // Collect package.json from root and depth-1 modules (monorepo friendly)
  const pkgPaths = [];
  const rootPkg = path.join(projectRoot, "package.json");
  if (await fs.pathExists(rootPkg)) {
    pkgPaths.push({ abs: rootPkg, rel: "package.json" });
  }

  const rootEntries = await fs.readdir(projectRoot, { withFileTypes: true }).catch(() => []);
  for (const entry of rootEntries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const subPkg = path.join(projectRoot, entry.name, "package.json");
    if (await fs.pathExists(subPkg)) {
      pkgPaths.push({ abs: subPkg, rel: `${entry.name}/package.json` });
    }
  }

  for (const { abs, rel } of pkgPaths) {
    try {
      const pkg = await fs.readJson(abs);
      reality.hasPackageJson = true;
      reality.presentManifests.push(rel);
      for (const section of ["dependencies", "devDependencies", "peerDependencies"]) {
        if (pkg[section] && typeof pkg[section] === "object") {
          for (const dep of Object.keys(pkg[section])) {
            reality.npmPackages.add(dep);
          }
        }
      }
      if (pkg.scripts && typeof pkg.scripts === "object") {
        for (const scriptName of Object.keys(pkg.scripts)) {
          reality.npmScripts.add(scriptName);
        }
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  // Collect pubspec.yaml if present
  const pubspecPath = path.join(projectRoot, "pubspec.yaml");
  if (await fs.pathExists(pubspecPath)) {
    reality.hasPubspec = true;
    reality.presentManifests.push("pubspec.yaml");
    const pubRaw = await fs.readFile(pubspecPath, "utf8").catch(() => "");
    const lines = pubRaw.split(/\r?\n/);
    let inDeps = false;
    for (const line of lines) {
      if (/^(dependencies|dev_dependencies)\s*:/.test(line)) {
        inDeps = true;
        continue;
      }
      if (/^\S/.test(line)) {
        inDeps = false;
      }
      if (inDeps) {
        const m = line.match(/^\s{2}([a-zA-Z0-9_]+)\s*:/);
        if (m) reality.pubPackages.add(m[1]);
      }
    }
  }

  // Track other root manifests for git timestamp comparison
  for (const m of TRACKED_MANIFESTS) {
    if (!reality.presentManifests.includes(m) && (await fs.pathExists(path.join(projectRoot, m)))) {
      reality.presentManifests.push(m);
    }
  }

  if (reality.hasGit && reality.presentManifests.length > 0) {
    let maxEpoch = null;
    for (const relManifest of reality.presentManifests) {
      const epochStr = runGit(`git log -1 --format=%ct -- "${relManifest}"`, projectRoot);
      if (epochStr && /^\d+$/.test(epochStr)) {
        const epoch = Number(epochStr);
        if (maxEpoch === null || epoch > maxEpoch) {
          maxEpoch = epoch;
        }
      }
    }
    reality.latestManifestEpoch = maxEpoch;
  }

  return reality;
}

/**
 * Strips fenced code blocks (``` ... ```) while preserving line count so active prose can be scanned cleanly.
 */
function stripFencedCodeBlocks(markdown) {
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  return lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return "";
    }
    return inFence ? "" : line;
  });
}

/**
 * Determines whether a backticked token looks like a concrete repo-relative path reference.
 */
function isCandidateRepoPath(token) {
  if (!token || token.length < 3 || token.length > 140) return false;
  const trimmed = token.trim().replace(/[,:;.)]+$/, "");
  if (!trimmed.includes("/")) return false;
  if (trimmed.startsWith("/") || trimmed.startsWith("~") || trimmed.startsWith("$") || trimmed.startsWith("@")) {
    return false;
  }
  if (/[*?{}<>[\]|\\]|->|→|::|\s/.test(trimmed)) return false;
  if (trimmed.includes("...")) return false;

  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_PREFIXES.some((p) => lower.startsWith(p))) return false;

  // Must either end with '/' (explicit directory) or end with a recognized file extension
  if (trimmed.endsWith("/")) {
    const segments = trimmed.split("/").filter(Boolean);
    return segments.length >= 1 && segments.every((s) => /^[a-zA-Z0-9._-]+$/.test(s));
  }

  const ext = path.posix.extname(trimmed).toLowerCase();
  if (!PATH_EXTENSIONS.has(ext)) return false;

  // Avoid bare domain-like strings (e.g. calendar.google.com/foo.md)
  const firstSeg = trimmed.split("/")[0];
  if (firstSeg.includes(".") && !firstSeg.startsWith(".")) return false;

  return true;
}

/**
 * Audits a single AI instruction file against workspace reality.
 */
async function auditSingleAiFile(projectRoot, relFile, reality) {
  const absPath = path.join(projectRoot, relFile);
  const rawContent = await fs.readFile(absPath, "utf8").catch(() => "");
  const proseLines = stripFencedCodeBlocks(rawContent);

  let isDirty = false;
  let lastCommitEpoch = null;
  let commitsSinceTouch = 0;

  if (reality.hasGit) {
    const porcelain = runGit(`git status --porcelain -- "${relFile}"`, projectRoot);
    isDirty = Boolean(porcelain && porcelain.length > 0);

    const epochStr = runGit(`git log -1 --format=%ct -- "${relFile}"`, projectRoot);
    if (epochStr && /^\d+$/.test(epochStr)) {
      lastCommitEpoch = Number(epochStr);
      const lastTouchSha = runGit(`git log -1 --format=%H -- "${relFile}"`, projectRoot);
      if (lastTouchSha && /^[0-9a-f]{7,40}$/i.test(lastTouchSha)) {
        const countStr = runGit(`git rev-list --count ${lastTouchSha}..HEAD`, projectRoot);
        if (countStr && /^\d+$/.test(countStr)) {
          commitsSinceTouch = Number(countStr);
        }
      }
    }
  }

  const hasMigrationLanguage = proseLines.some((line) => MIGRATION_HINT_REGEX.test(line));
  const discrepancies = [];
  const seenPaths = new Set();
  const seenScripts = new Set();
  const seenPackages = new Set();

  for (const line of proseLines) {
    if (!line.trim()) continue;
    if (HISTORICAL_LINE_REGEX.test(line)) continue;

    // 1. Check inline backticked file/directory references
    const backtickMatches = line.matchAll(/`([^`]+)`/g);
    for (const m of backtickMatches) {
      const candidate = m[1].trim().replace(/#L\d+(?:-L?\d+)?$/, "");
      if (!isCandidateRepoPath(candidate)) continue;
      if (seenPaths.has(candidate)) continue;
      seenPaths.add(candidate);

      const targetPath = path.join(projectRoot, candidate);
      if (!(await fs.pathExists(targetPath))) {
        discrepancies.push({
          file: relFile,
          type: "BROKEN_PATH",
          reference: candidate,
          detail: `Referenced path \`${candidate}\` in \`${relFile}\` does not exist on disk.`,
        });
      }
    }

    // 2. Check npm/pnpm/yarn/bun script references
    if (reality.hasPackageJson) {
      const scriptMatches = line.matchAll(/\b(?:npm|pnpm|yarn|bun)\s+run\s+([a-zA-Z0-9:_-]+)\b/g);
      for (const m of scriptMatches) {
        const scriptName = m[1];
        if (seenScripts.has(scriptName)) continue;
        seenScripts.add(scriptName);

        if (!reality.npmScripts.has(scriptName)) {
          discrepancies.push({
            file: relFile,
            type: "MISSING_SCRIPT",
            reference: scriptName,
            detail: `Script \`${scriptName}\` referenced in \`${relFile}\` is missing from \`package.json\` scripts.`,
          });
        }
      }
    }

    // 3. Check ecosystem package prescriptions (skip negated / prohibition lines; strip backticks before checking negation)
    const proseWithoutBackticks = line.replace(/`[^`]*`/g, " ");
    if (!NEGATION_LINE_REGEX.test(proseWithoutBackticks)) {
      if (reality.hasPackageJson) {
        for (const rule of NPM_ECOSYSTEM_CHECKS) {
          if (seenPackages.has(rule.label)) continue;
          if (rule.regex.test(line)) {
            seenPackages.add(rule.label);
            const installed = rule.packages.some((p) => reality.npmPackages.has(p));
            if (!installed) {
              discrepancies.push({
                file: relFile,
                type: "UNINSTALLED_PACKAGE_PATTERN",
                reference: rule.label,
                detail: `\`${relFile}\` references ${rule.label}, which is not installed in \`package.json\`.`,
              });
            }
          }
        }
      }

      if (reality.hasPubspec) {
        for (const rule of PUBSPEC_ECOSYSTEM_CHECKS) {
          if (seenPackages.has(rule.label)) continue;
          if (rule.regex.test(line)) {
            seenPackages.add(rule.label);
            const installed = rule.packages.some((p) => reality.pubPackages.has(p));
            if (!installed) {
              discrepancies.push({
                file: relFile,
                type: "UNINSTALLED_PACKAGE_PATTERN",
                reference: rule.label,
                detail: `\`${relFile}\` references ${rule.label}, which is not listed in \`pubspec.yaml\`.`,
              });
            }
          }
        }
      }
    }
  }

  return {
    file: relFile,
    isDirty,
    lastCommitEpoch,
    commitsSinceTouch,
    hasMigrationLanguage,
    discrepancies,
  };
}

/**
 * Classifies whether detected discrepancies likely stem from a stale AI file (Code -> Docs)
 * or an intentional pattern migration authored in the AI file (Docs -> Code).
 */
export function classifyDriftDirection(fileReports, reality) {
  if (!fileReports || fileReports.length === 0) {
    return "NO_AI_FILES";
  }

  const allDiscrepancies = fileReports.flatMap((r) => r.discrepancies);
  const anyDirty = fileReports.some((r) => r.isDirty);
  const anyMigrationHint = fileReports.some((r) => r.hasMigrationLanguage);

  const committedEpochs = fileReports
    .map((r) => r.lastCommitEpoch)
    .filter((e) => typeof e === "number");
  const newestAiEpoch = committedEpochs.length > 0 ? Math.max(...committedEpochs) : null;
  const oldestAiEpoch = committedEpochs.length > 0 ? Math.min(...committedEpochs) : null;
  const maxCommitsSinceTouch = Math.max(0, ...fileReports.map((r) => r.commitsSinceTouch || 0));

  // Cross-file desync check (>30 days apart across multiple present AI files)
  if (
    fileReports.length > 1 &&
    newestAiEpoch !== null &&
    oldestAiEpoch !== null &&
    newestAiEpoch - oldestAiEpoch > 30 * 86400
  ) {
    const staleFile = fileReports.find((r) => r.lastCommitEpoch === oldestAiEpoch);
    const freshFile = fileReports.find((r) => r.lastCommitEpoch === newestAiEpoch);
    if (staleFile && freshFile) {
      staleFile.discrepancies.push({
        file: staleFile.file,
        type: "CROSS_FILE_DESYNC",
        reference: freshFile.file,
        detail: `\`${staleFile.file}\` lags behind \`${freshFile.file}\` by >30 days in git history.`,
      });
    }
  }

  const totalDiscrepancies = fileReports.reduce((acc, r) => acc + r.discrepancies.length, 0);
  if (totalDiscrepancies === 0) {
    // Check if manifests moved ahead significantly without touching AI files
    if (
      !anyDirty &&
      reality.latestManifestEpoch !== null &&
      newestAiEpoch !== null &&
      reality.latestManifestEpoch > newestAiEpoch &&
      maxCommitsSinceTouch >= 15
    ) {
      return "LIKELY_STALE_DOC";
    }
    return "ALIGNED";
  }

  // If the user has uncommitted edits on the AI file, or edited the AI file more recently than manifests
  if (anyDirty) {
    return "LIKELY_ACTIVE_MIGRATION";
  }

  if (
    newestAiEpoch !== null &&
    reality.latestManifestEpoch !== null &&
    newestAiEpoch > reality.latestManifestEpoch
  ) {
    return "LIKELY_ACTIVE_MIGRATION";
  }

  if (anyMigrationHint && maxCommitsSinceTouch <= 3) {
    return "LIKELY_ACTIVE_MIGRATION";
  }

  if (
    (newestAiEpoch !== null &&
      reality.latestManifestEpoch !== null &&
      reality.latestManifestEpoch > newestAiEpoch) ||
    maxCommitsSinceTouch >= 5
  ) {
    return "LIKELY_STALE_DOC";
  }

  return "AMBIGUOUS";
}

/**
 * Audits workspace AI instruction files against codebase reality.
 * Only inspects AI files already present in the workspace.
 */
export async function auditWorkspaceAnchors(projectRoot = process.cwd()) {
  const presentFiles = await discoverPresentAiFiles(projectRoot);
  if (presentFiles.length === 0) {
    return {
      presentFiles: [],
      status: "NO_AI_FILES",
      directionHint: "NO_AI_FILES",
      discrepancies: [],
      fileReports: [],
    };
  }

  const reality = await collectProjectReality(projectRoot);
  const fileReports = [];
  for (const relFile of presentFiles) {
    fileReports.push(await auditSingleAiFile(projectRoot, relFile, reality));
  }

  const directionHint = classifyDriftDirection(fileReports, reality);
  const discrepancies = fileReports.flatMap((r) => r.discrepancies);
  const status = directionHint === "ALIGNED" ? "ALIGNED" : "MISMATCH_DETECTED";

  return {
    presentFiles,
    status,
    directionHint,
    discrepancies,
    fileReports,
  };
}

/**
 * Formats a comprehensive Planning-Phase AI Anchor Audit section for Architect/Lead steps.
 */
export function formatPlanningAnchorReport(audit) {
  if (!audit || audit.presentFiles.length === 0) {
    return [
      `## AI Anchor & Project Pattern Audit`,
      `- **Present AI Files:** None detected in workspace root.`,
      `- **Planning Directive:** Extract actual conventions directly from manifests, linters, and 2-3 recently modified sibling files. Record \`ai_anchor_alignment.status = "NO_AI_FILES"\` in the plan artifact (do NOT create unsolicited vendor AI files unless explicitly requested).`,
      ``,
    ].join("\n");
  }

  const filesLabel = audit.presentFiles.map((f) => `\`${f}\``).join(", ");

  if (audit.status === "ALIGNED") {
    return [
      `## AI Anchor & Project Pattern Audit`,
      `- **Present AI Files:** ${filesLabel}`,
      `- **Deterministic Pre-Scan:** \`ALIGNED\` (0 broken paths, scripts, or manifest contradictions detected).`,
      `- **Planning Directive:** While inspecting sibling files for this plan, verify semantic architectural conventions (folder boundaries, state/error patterns, naming) still match ${filesLabel}. If you uncover deeper pattern drift in code, surface it in the plan and ask the user whether to update ${filesLabel} or treat it as an active migration.`,
      ``,
    ].join("\n");
  }

  const signalExplanation =
    audit.directionHint === "LIKELY_ACTIVE_MIGRATION"
      ? `\`LIKELY_ACTIVE_MIGRATION\` — Present AI file(s) have uncommitted edits or newer git history than project manifests. The user may have intentionally rewritten ${filesLabel} to introduce a new target pattern!`
      : audit.directionHint === "LIKELY_STALE_DOC"
      ? `\`LIKELY_STALE_DOC\` — Codebase manifests/commits moved ahead after ${filesLabel} was last updated.`
      : `\`AMBIGUOUS\` — Concrete mismatches exist between ${filesLabel} and codebase files/manifests.`;

  const findingsBlock =
    audit.discrepancies.length > 0
      ? audit.discrepancies.map((d) => `  - [${d.type}] ${d.detail}`).join("\n")
      : `  - [GIT_STALENESS] Project manifests changed significantly since ${filesLabel} was last updated.`;

  return [
    `## ⚠️ AI Anchor Mismatch Detected (Mandatory Planning Resolution)`,
    `- **Present AI Files (ONLY touch these if syncing):** ${filesLabel}`,
    `- **Directionality Signal:** ${signalExplanation}`,
    `- **Detected Discrepancies:**`,
    findingsBlock,
    ``,
    `### Mandatory Planning Action`,
    `Include an **AI Anchor & Pattern Alignment** section in your plan and explicitly ask the user at the approval checkpoint to confirm one of two resolutions:`,
    `1. **Sync Present AI Files to Codebase (\`Code → Docs\`, \`STALE_SYNC_PLANNED\`):** Add updating ${filesLabel} (ONLY the files already present) to the implementation plan so stale instructions match current project patterns, and follow current codebase exemplars.`,
    `2. **Treat AI Files as Active Migration Target (\`Docs → Code\`, \`MIGRATION_TARGET\`):** Keep ${filesLabel} untouched and write an explicit **Pattern Precedence Rule** into the plan artifact instructing the implementation step to follow ${filesLabel} for new/modified code instead of copying legacy sibling files.`,
    ``,
  ].join("\n");
}

/**
 * Formats a compact 2-line fast-path warning banner for non-planning tasks (bug_fix / lens_prompt).
 * Returns empty string when aligned or when no AI files exist to preserve zero token overhead.
 */
export function formatFastPathAnchorWarning(audit) {
  if (!audit || audit.status !== "MISMATCH_DETECTED" || audit.discrepancies.length === 0) {
    return "";
  }
  const filesLabel = audit.presentFiles.map((f) => `\`${f}\``).join(", ");
  const sample = audit.discrepancies
    .slice(0, 3)
    .map((d) => `${d.type}(${d.reference})`)
    .join(", ");
  return (
    `> ⚠️ **AI Anchor Drift Notice (${audit.directionHint}):** ${filesLabel} mismatches current workspace state [${sample}]. ` +
    `Verify local sibling file conventions before writing code, point out the mismatch to the user, and ask whether they want to update ${filesLabel} to current project definitions or keep ${filesLabel} as an active pattern migration.\n\n`
  );
}
