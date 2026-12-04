import fs from "fs-extra";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import yaml from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AGENTS_ROOT = path.resolve(__dirname, "..");

export const CANONICAL_SKILL_NAME = "tech-agents";
export const CANONICAL_SKILL_PATH = path.join(AGENTS_ROOT, "skills", CANONICAL_SKILL_NAME, "SKILL.md");

export const SUPPORTED_TARGETS = ["codex", "agy", "claude", "cursor", "windsurf"];

const TARGET_ALIASES = {
  codex: "codex",
  openai: "codex",
  agy: "agy",
  antigravity: "agy",
  gemini: "agy",
  claude: "claude",
  "claude-code": "claude",
  cursor: "cursor",
  windsurf: "windsurf",
};

/**
 * Normalizes a comma-separated target string or array into canonical target IDs.
 */
export function resolveTargets(targetInput = "all") {
  const rawList = Array.isArray(targetInput)
    ? targetInput
    : String(targetInput || "all")
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

  if (rawList.length === 0 || rawList.includes("all")) {
    return [...SUPPORTED_TARGETS];
  }

  const resolved = [];
  for (const raw of rawList) {
    const mapped = TARGET_ALIASES[raw];
    if (!mapped) {
      throw new Error(
        `Unknown skill target '${raw}'. Supported targets: ${SUPPORTED_TARGETS.join(", ")}, all.`
      );
    }
    if (!resolved.includes(mapped)) {
      resolved.push(mapped);
    }
  }
  return resolved;
}

/**
 * Splits YAML frontmatter and Markdown body from canonical SKILL.md.
 */
export function parseSkillMarkdown(rawMarkdown) {
  const match = rawMarkdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: rawMarkdown };
  }
  const frontmatter = yaml.parse(match[1]) || {};
  return {
    frontmatter,
    body: match[2].replace(/^\r?\n/, ""),
  };
}

/**
 * Renders the canonical SKILL.md content into the target client's native format.
 */
export function renderSkillForFormat(rawMarkdown, format = "skill") {
  if (format === "skill") {
    return rawMarkdown;
  }

  const { frontmatter, body } = parseSkillMarkdown(rawMarkdown);
  const singleLineDescription = String(frontmatter.description || "")
    .replace(/\s+/g, " ")
    .trim();

  if (format === "cursor_mdc") {
    return [
      "---",
      `description: ${JSON.stringify(singleLineDescription)}`,
      "globs:",
      "alwaysApply: true",
      "---",
      "",
      body,
    ].join("\n");
  }

  if (format === "windsurf_rule") {
    return [
      "---",
      "trigger: always_on",
      `description: ${JSON.stringify(singleLineDescription)}`,
      "---",
      "",
      body,
    ].join("\n");
  }

  throw new Error(`Unsupported render format: '${format}'`);
}

/**
 * Computes destination entries for a given target and scope ('global' | 'workspace').
 */
export function getTargetDestinations({
  target,
  scope,
  homeDir = os.homedir(),
  cwd = process.cwd(),
}) {
  if (scope === "global") {
    switch (target) {
      case "codex":
        return [{ target, scope, format: "skill", destPath: path.join(homeDir, ".codex", "skills", CANONICAL_SKILL_NAME, "SKILL.md") }];
      case "agy":
        return [{ target, scope, format: "skill", destPath: path.join(homeDir, ".gemini", "config", "skills", CANONICAL_SKILL_NAME, "SKILL.md") }];
      case "claude":
        return [{ target, scope, format: "skill", destPath: path.join(homeDir, ".claude", "skills", CANONICAL_SKILL_NAME, "SKILL.md") }];
      case "cursor":
      case "windsurf":
        return [];
      default:
        return [];
    }
  }

  if (scope === "workspace") {
    switch (target) {
      case "codex":
      case "agy":
        return [{ target, scope, format: "skill", destPath: path.join(cwd, ".agents", "skills", CANONICAL_SKILL_NAME, "SKILL.md") }];
      case "claude":
        return [{ target, scope, format: "skill", destPath: path.join(cwd, ".claude", "skills", CANONICAL_SKILL_NAME, "SKILL.md") }];
      case "cursor":
        return [{ target, scope, format: "cursor_mdc", destPath: path.join(cwd, ".cursor", "rules", `${CANONICAL_SKILL_NAME}.mdc`) }];
      case "windsurf":
        return [{ target, scope, format: "windsurf_rule", destPath: path.join(cwd, ".windsurf", "rules", `${CANONICAL_SKILL_NAME}.md`) }];
      default:
        return [];
    }
  }

  throw new Error(`Invalid scope '${scope}'. Expected 'global' or 'workspace'.`);
}

/**
 * Resolves effective scopes based on CLI flags and selected targets.
 */
export function resolveScopes({ global = false, workspace = false, targets = SUPPORTED_TARGETS } = {}) {
  if (global && workspace) return ["global", "workspace"];
  if (global) return ["global"];
  if (workspace) return ["workspace"];

  const workspaceOnlyTargets = targets.every((t) => t === "cursor" || t === "windsurf");
  return workspaceOnlyTargets ? ["workspace"] : ["global"];
}

/**
 * Installs (or removes) the canonical tech-agents router skill across selected targets and scopes.
 */
export async function installSkill({
  targets = "all",
  global = false,
  workspace = false,
  symlink = false,
  remove = false,
  homeDir = os.homedir(),
  cwd = process.cwd(),
  skillSourcePath = CANONICAL_SKILL_PATH,
} = {}) {
  const resolvedTargets = resolveTargets(targets);
  const scopes = resolveScopes({ global, workspace, targets: resolvedTargets });

  if (!remove && !(await fs.pathExists(skillSourcePath))) {
    throw new Error(`Canonical skill file not found at: ${skillSourcePath}`);
  }

  const rawSkill = remove ? "" : await fs.readFile(skillSourcePath, "utf-8");

  // Group by physical destination path so shared locations (e.g. .agents/skills/tech-agents/SKILL.md) are written once
  const destMap = new Map();
  const skippedGlobalTargets = [];

  for (const scope of scopes) {
    for (const target of resolvedTargets) {
      const entries = getTargetDestinations({ target, scope, homeDir, cwd });
      if (entries.length === 0 && scope === "global" && !scopes.includes("workspace")) {
        skippedGlobalTargets.push(target);
      }
      for (const entry of entries) {
        const existing = destMap.get(entry.destPath);
        if (existing) {
          if (!existing.targets.includes(target)) {
            existing.targets.push(target);
          }
        } else {
          destMap.set(entry.destPath, {
            destPath: entry.destPath,
            scope: entry.scope,
            format: entry.format,
            targets: [target],
          });
        }
      }
    }
  }

  const actions = [];

  for (const item of destMap.values()) {
    const { destPath, scope, format, targets: servedTargets } = item;

    if (remove) {
      if (await fs.pathExists(destPath)) {
        await fs.remove(destPath);
        // Clean up empty skill directory when removing SKILL.md
        const parentDir = path.dirname(destPath);
        if (path.basename(parentDir) === CANONICAL_SKILL_NAME) {
          const remaining = await fs.readdir(parentDir).catch(() => ["keep"]);
          if (remaining.length === 0) {
            await fs.remove(parentDir);
          }
        }
        actions.push({ destPath, scope, format, targets: servedTargets, method: "removed" });
      } else {
        actions.push({ destPath, scope, format, targets: servedTargets, method: "not_present" });
      }
      continue;
    }

    await fs.ensureDir(path.dirname(destPath));

    // Avoid deleting/overwriting canonical file if source === dest
    if (path.resolve(destPath) === path.resolve(skillSourcePath)) {
      actions.push({ destPath, scope, format, targets: servedTargets, method: "canonical" });
      continue;
    }

    // Remove existing file or broken symlink first
    const stat = await fs.lstat(destPath).catch(() => null);
    if (stat) {
      await fs.remove(destPath);
    }

    if (symlink && format === "skill") {
      try {
        await fs.symlink(skillSourcePath, destPath);
        actions.push({ destPath, scope, format, targets: servedTargets, method: "symlink" });
        continue;
      } catch {
        // Fall back to physical copy on EPERM / restricted OS
      }
    }

    const rendered = renderSkillForFormat(rawSkill, format);
    await fs.writeFile(destPath, rendered, "utf-8");
    actions.push({
      destPath,
      scope,
      format,
      targets: servedTargets,
      method: symlink && format === "skill" ? "copy_fallback" : "copy",
    });
  }

  return {
    scopes,
    targets: resolvedTargets,
    actions,
    skippedGlobalTargets,
  };
}
