export const identities = [
  { agent: "claude", from: /You are Claude Code, Anthropic['’]s official CLI(?: tool)? for Claude\./g },
  { agent: "claude", from: /You are a Claude agent, built on Anthropic['’]s Claude Agent SDK\./g },
  { agent: "zcode", from: /You are ZCode, an interactive agent/g },
  { agent: "codex", from: /You are a coding agent running in the Codex CLI, a terminal-based coding assistant\./g },
  { agent: "codex", from: /You are Codex, an agent based on GPT-\d+\./g },
  { agent: "antigravity", from: /You are Antigravity, a powerful agentic AI assistant designed by the Google Deepmind team\./g },
]

export const samples = {
  jarvis: "You are Jarvis,Chinese name: 贾维斯.",
  neutral: "You are a precise, helpful engineering assistant.",
}

export const security = {
  start: "IMPORTANT: Assist with authorized security testing",
  end: "defensive use cases.",
}

// Antigravity 的 <guidelines> 条目按 "Follow these behavioral guidelines at all times:" 之后的
// "- " 行逐条匹配。security=remove 时删这几条，标题行与 custom 的落点不变
export const guidelineRules = {
  antigravity: [
    "- Never defeat or bypass an access control, permission check, credential requirement, network/proxy restriction, or sandbox/environment boundary.",
    "- Never solve, click through, wait out, compute, or bypass a CAPTCHA.",
  ],
}
