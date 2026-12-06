import { identities, samples, security, guidelineRules } from "./prompt.js"

function esc(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

const sec = new RegExp(esc(security.start) + "[\\s\\S]*?" + esc(security.end) + "\\s*", "g")
// 行为准则段（Antigravity）。原文没有 IMPORTANT 段时 custom 落在这里：段内原有条目不动，
// 自定义文本接在后面
const guidelines = /<guidelines>([\s\S]*?)<\/guidelines>/

// remove 时从 guidelines 段里删掉的条目：按行首匹配（条目后面可能还跟着说明），
// 只删已知的那几条，别的行不动
function dropRules(text, list) {
  const g = guidelines.exec(text)
  if (!g || !list.length) return text
  let inner = g[1]
  for (const r of list) inner = inner.split("\n").filter((line) => !line.trimStart().startsWith(r)).join("\n")
  return text.slice(0, g.index) + "<guidelines>" + inner + "</guidelines>" + text.slice(g.index + g[0].length)
}

function perAgent(o, agent) {
  const s = o.settings && typeof o.settings === "object" ? o.settings[agent] : null
  return s && typeof s === "object" ? s : {}
}

// 自定义规范正文只存一份（o.specs），各 agent 记它的键：四份一样的正文会把
// options 撑过宿主给设置页的请求体上限。没走引用的纯文本照旧认。
function specText(o, v, fallback) {
  if (typeof v !== "string" || !v) return typeof fallback === "string" ? fallback : ""
  if (v[0] === "@" && o.specs && typeof o.specs === "object") {
    const t = o.specs[v.slice(1)]
    return typeof t === "string" ? t : ""
  }
  return v
}

function makeFix(agent, o) {
  const per = perAgent(o, agent)
  const key = typeof per.persona === "string" ? per.persona : (typeof o.persona === "string" ? o.persona : "jarvis")
  const persona = Object.prototype.hasOwnProperty.call(samples, key) ? samples[key] : key
  const rules = identities.filter((r) => r.agent === agent).map((r) => [r.from, persona])
  const pick = (v) => (v === "keep" || v === "custom" ? v : null)
  const mode = pick(per.security) || pick(o.security) || "remove"
  const custom = specText(o, per.customSecurity, o.customSecurity)
  // remove 删了不补；custom 先删再把自己的文本接上（"换成我的" 要两件事一起做）
  const drop = mode !== "keep" && Array.isArray(guidelineRules[agent]) ? guidelineRules[agent] : []
  // 一次请求里 custom 只允许出现一份：跨块、跨协议阶段都靠它判重
  let inserted = false
  let held = false
  const fix = (text) => {
    if (typeof text !== "string" || !text) return text
    let out = text
    if (persona) for (const [re, to] of rules) out = out.replace(re, to)
    if (mode === "remove") {
      out = dropRules(out.replace(sec, ""), drop)
    } else if (mode === "custom") {
      if (drop.length) out = dropRules(out, drop)
      if (out.includes(security.start)) {
        // 同一份提示词可能被客户端发在两处（system + system 消息）：
        // custom 只注入第一次，其余出现处只删默认安全段
        out = out.replace(sec, inserted ? "" : (custom ? custom + "\n\n" : ""))
        inserted = true
      } else if (custom && out.includes(custom)) {
        inserted = true
      } else if (custom && !inserted) {
        const g = guidelines.exec(out)
        if (g) {
          const inner = g[1].replace(/\s+$/, "")
          const tail = inner ? "\n\n" : ""
          out = out.slice(0, g.index) + "<guidelines>" + inner + tail + custom + (custom.endsWith("\n") ? "" : "\n") + "</guidelines>" + out.slice(g.index + g[0].length)
          inserted = true
        } else if (!held) {
          out = custom + "\n\n" + out
          inserted = true
        }
      }
    }
    return out
  }
  fix.custom = custom
  fix.seen = () => { inserted = true }
  // guidelines 段不一定在第一块 system 里：整份请求里有它，其余块就都不前置，等走到那一块再落
  fix.plan = (texts) => { held = !!custom && texts.some((t) => guidelines.test(t)) }
  return fix
}

function textParts(content) {
  if (typeof content === "string") return [{ text: content }]
  if (Array.isArray(content)) return content.filter((p) => p && typeof p === "object" && typeof p.text === "string")
  return []
}

function fixContent(content, fix) {
  if (typeof content === "string") return fix(content)
  if (Array.isArray(content)) {
    const parts = textParts(content)
    if (fix.custom && parts.some((p) => p.text.includes(fix.custom))) fix.seen()
    for (const p of parts) p.text = fix(p.text)
  }
  return content
}

function fixSystemMessages(body, fix) {
  if (!Array.isArray(body.messages)) return
  const msgs = body.messages.filter((m) => m && (m.role === "system" || m.role === "developer"))
  const all = msgs.flatMap((m) => textParts(m.content))
  if (fix.custom && all.some((p) => p.text.includes(fix.custom))) fix.seen()
  for (const m of msgs) m.content = fixContent(m.content, fix)
}

// 工具不一定在顶层 tools：responses 的 additional_tools、chat 的会话中途工具
// 都在消息里，只看顶层会把带工具的真诚对话误判成旁路请求
function toolCount(body) {
  const tools = Array.isArray(body?.tools) ? body.tools : []
  let n = 0
  if (tools.length && Array.isArray(tools[0]?.functionDeclarations)) {
    for (const t of tools) n += t && Array.isArray(t.functionDeclarations) ? t.functionDeclarations.length : 0
  } else {
    n = tools.length
  }
  if (Array.isArray(body?.input)) {
    for (const it of body.input) {
      if (it && it.type === "additional_tools" && Array.isArray(it.tools)) n += it.tools.length
    }
  }
  if (Array.isArray(body?.messages)) {
    for (const m of body.messages) if (m && Array.isArray(m.tools)) n += m.tools.length
  }
  return n
}

// 每种协议下系统提示词所在的全部文本：custom 落在哪，要先看全它们再逐块改
function systemTexts(protocol, body) {
  const sys = (list) => (Array.isArray(list) ? list.filter((m) => m && (m.role === "system" || m.role === "developer")) : [])
  const texts = (content) => (typeof content === "string" ? [content] : textParts(content).map((p) => p.text))
  if (protocol === "anthropic") return [...texts(body.system), ...sys(body.messages).flatMap((m) => texts(m.content))]
  if (protocol === "chat") return sys(body.messages).flatMap((m) => texts(m.content))
  if (protocol === "responses") return [...texts(body.instructions), ...sys(body.input).flatMap((it) => texts(it.content))]
  if (protocol === "gemini") {
    const cur = body.systemInstruction !== undefined ? body.systemInstruction : body.system_instruction
    return cur && Array.isArray(cur.parts) ? cur.parts.filter((p) => p && typeof p.text === "string").map((p) => p.text) : []
  }
  return []
}

export function onRequest(body, ctx) {
  try {
    if (!body || typeof body !== "object") return
    const o = ctx?.options || {}
    if (o.enabled === false) return
    const agents = Array.isArray(o.agents) && o.agents.length ? o.agents : ["claude", "zcode", "codex", "antigravity"]
    const agent = ctx?.agent
    if (!agents.includes(agent)) return
    if (perAgent(o, agent).enabled === false) return
    if (toolCount(body) < (Number.isFinite(o.minTools) ? o.minTools : 3)) return
    const fix = makeFix(agent, o)
    fix.plan(systemTexts(ctx?.protocol, body))

    if (ctx.protocol === "anthropic") {
      body.system = fixContent(body.system, fix)
      fixSystemMessages(body, fix)
    } else if (ctx.protocol === "chat") {
      fixSystemMessages(body, fix)
    } else if (ctx.protocol === "responses") {
      body.instructions = fixContent(body.instructions, fix)
      if (Array.isArray(body.input)) {
        for (const it of body.input) {
          if (it && (it.role === "system" || it.role === "developer")) it.content = fixContent(it.content, fix)
        }
      }
    } else if (ctx.protocol === "gemini") {
      const key = body.systemInstruction !== undefined ? "systemInstruction" : "system_instruction"
      const cur = body[key]
      if (cur && Array.isArray(cur.parts)) {
        for (const p of cur.parts) if (p && typeof p.text === "string") p.text = fix(p.text)
      }
    } else {
      return
    }
    return body
  } catch {
    return
  }
}
