import { journey, profile, skillGroups } from "../profile.js";
import { getProject, projects } from "../projectsData.js";

export const COMMAND_NAMES = [
  "help",
  "about",
  "skills",
  "projects",
  "open",
  "contact",
  "resume",
  "clear",
  "exit",
  "ask"
];

const PROJECT_NAMES = projects.map((project) => project.title);

const NON_TYPO_WORDS = new Set([
  "hi",
  "hey",
  "hello",
  "who",
  "what",
  "why",
  "how",
  "when",
  "where",
  "yes",
  "yep",
  "no",
  "nope",
  "ok",
  "okay",
  "cool",
  "nice",
  "are",
  "can",
  "you",
  "his",
  "him",
  "tell",
  "give",
  "show",
  "list"
]);

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

export function suggestCommand(input) {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  const first = parts[0].toLowerCase();

  if (COMMAND_NAMES.includes(first) || NON_TYPO_WORDS.has(first) || /[?.,!]/.test(first)) {
    return null;
  }
  if (parts.length > 1 && first.length < 3) return null;

  // Only check multi-word typos if the first word is close to `open` or `ask`.
  const candidates = parts.length > 1 ? ["open", "ask"] : COMMAND_NAMES;
  const maxDist = first.length >= 6 ? 2 : first.length >= 4 ? 1 : first.length === 3 ? 1 : 0;
  if (maxDist === 0) return null;

  let best = null;
  let bestDist = Infinity;
  for (const cmd of candidates) {
    const dist = editDistance(first, cmd);
    if (dist > 0 && dist <= maxDist && dist < bestDist) {
      best = cmd;
      bestDist = dist;
    }
  }
  if (!best) return null;

  // For `ask` with a trailing sentence, prefer matching the typo only when very close.
  if (parts.length > 1 && best === "ask" && bestDist > 1) return null;
  return parts.length > 1 ? `${best} ${parts.slice(1).join(" ")}` : best;
}

export function autocompleteInput(value) {
  const raw = value;
  const lower = raw.toLowerCase();

  const openMatch = raw.match(/^open\s+(\S*)$/i);
  if (openMatch) {
    const prefix = openMatch[1].toLowerCase();
    const matches = PROJECT_NAMES.filter((name) => name.toLowerCase().startsWith(prefix));
    if (matches.length === 0) return null;
    if (matches.length === 1) {
      const next = `open ${matches[0]}`;
      return next.toLowerCase() === lower ? null : { value: next };
    }
    const common = longestCommonPrefix(matches);
    const next = `open ${common}`;
    return next.length > raw.length ? { value: next } : { matches };
  }

  if (/\s/.test(raw) || !raw.trim()) return null;

  const prefix = raw.trim().toLowerCase();
  const matches = COMMAND_NAMES.filter((cmd) => cmd.startsWith(prefix));
  if (matches.length === 0) return null;
  if (matches.length === 1) {
    const cmd = matches[0];
    if (cmd === prefix) return null;
    return { value: cmd === "open" || cmd === "ask" ? `${cmd} ` : cmd };
  }
  const common = longestCommonPrefix(matches);
  return common.length > prefix.length ? { value: common } : { matches };
}

function longestCommonPrefix(items) {
  let prefix = items[0] || "";
  for (let i = 1; i < items.length; i += 1) {
    while (prefix && !items[i].toLowerCase().startsWith(prefix.toLowerCase())) {
      prefix = prefix.slice(0, -1);
    }
  }
  return prefix;
}

function findProjectByQuery(query) {
  const clean = query.trim().toLowerCase();
  if (!clean) return { error: "usage: open <project>. run 'projects' to see names." };
  const exact = getProject(clean) || projects.find((project) => project.title.toLowerCase() === clean);
  if (exact) return { project: exact };

  const partial = projects.filter((project) => project.title.toLowerCase().includes(clean));
  if (partial.length === 1) return { project: partial[0] };
  if (partial.length > 1) {
    return {
      error: `multiple matches: ${partial.map((project) => project.title).join(", ")}`
    };
  }
  return { error: `unknown project '${query.trim()}'. run 'projects' to list them.` };
}

// Returns either:
//   { action: "clear" | "exit" }
//   { action: "ask", question }
//   { action: "local", lines, links?, suggestions?, commands?, announce? }
//   { action: "chat", question }
export function runCommand(rawInput) {
  const input = rawInput.trim();
  if (!input) return { action: "noop" };

  const spaceIdx = input.search(/\s/);
  const head = (spaceIdx === -1 ? input : input.slice(0, spaceIdx)).toLowerCase();
  const rest = spaceIdx === -1 ? "" : input.slice(spaceIdx).trim();

  if (head === "clear" && !rest) return { action: "clear" };
  if (head === "exit" && !rest) return { action: "exit" };

  if (head === "help" && !rest) {
    return {
      action: "local",
      lines: [
        "local commands (instant, no AI call):",
        "  about              who astrilo is + journey",
        "  skills             exact self-assessed levels",
        "  projects           list all portfolio projects",
        "  open <project>     show project details and links",
        "  contact            email and social links",
        "  resume             link to resume PDF",
        "  ask <question>     ask the AI (or type plain English)",
        "  clear              clear terminal (Ctrl+L)",
        "  exit               close terminal (Esc)"
      ],
      announce: "Listed available commands."
    };
  }

  if (head === "about" && !rest) {
    const journeyLines = journey.map((item) => `  ${item.period}  ${item.role} — ${item.org}`);
    return {
      action: "local",
      lines: [
        `${profile.name} (${profile.alias})`,
        `${profile.role} | ${profile.experience}`,
        `${profile.location} | ${profile.status}`,
        `stack: ${profile.stack.join(", ")}`,
        "",
        "journey:",
        ...journeyLines
      ],
      announce: `About ${profile.alias}.`
    };
  }

  if (head === "skills" && !rest) {
    return {
      action: "local",
      lines: [
        "skills (honest self-assessment):",
        ...skillGroups.map((group) => `  ${group.level.padEnd(12)} ${group.items.join(", ")}`)
      ],
      announce: "Listed skills."
    };
  }

  if (head === "projects" && !rest) {
    const listLines = projects.map((project) => {
      const badge = project.status ? `[${project.status}]` : `[${project.year}]`;
      return `  ${project.title.padEnd(26)} ${badge}`;
    });
    return {
      action: "local",
      lines: [`projects (${projects.length}):`, ...listLines, "tip: click a project below or run open <project>"],
      commands: projects.slice(0, 5).map((project) => `open ${project.title}`),
      announce: `Listed ${projects.length} projects.`
    };
  }

  if (head === "open") {
    const result = findProjectByQuery(rest);
    if (result.error) {
      return { action: "local", lines: [result.error], tone: "error", announce: result.error };
    }
    const { project } = result;
    const statusText = project.status ? project.status : project.year ? `completed ${project.year}` : "project";
    const links = [];
    if (project.repo) links.push({ label: project.repoLabel ? project.repoLabel.toLowerCase() : "repo", href: project.repo });
    if (project.live) links.push({ label: "live", href: project.live });
    return {
      action: "local",
      lines: [
        `${project.title}  [${statusText}]`,
        project.description,
        `tags: ${project.tags.join(", ")}`
      ],
      links,
      announce: `Opened info for ${project.title}.`
    };
  }

  if (head === "contact" && !rest) {
    return {
      action: "local",
      lines: [`email: ${profile.email}`, `status: ${profile.status}`],
      links: [
        { label: "email", href: `mailto:${profile.email}` },
        { label: "github", href: profile.github },
        { label: "linkedin", href: profile.linkedin },
        { label: "leetcode", href: profile.leetcode }
      ],
      announce: "Shown contact links."
    };
  }

  if (head === "resume" && !rest) {
    return {
      action: "local",
      lines: ["resume PDF (opens when you click the link):"],
      links: [{ label: "Farhan_Akhter_Resume.pdf", href: profile.resume, internal: true }],
      announce: "Shown resume link."
    };
  }

  if (head === "ask") {
    if (!rest) {
      return {
        action: "local",
        lines: ["usage: ask <question> (or type plain English directly)"],
        tone: "error",
        announce: "Provide a question after ask."
      };
    }
    return { action: "chat", question: rest };
  }

  const suggestion = suggestCommand(input);
  if (suggestion) {
    return {
      action: "local",
      lines: [`command not found: ${input}. did you mean:`],
      commands: [suggestion],
      announce: `Unknown command. Did you mean ${suggestion}?`
    };
  }

  return { action: "chat", question: input };
}
