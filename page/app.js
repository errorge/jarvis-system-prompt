(function () {
  var $ = function (id) { return document.getElementById(id) }
  var AGENTS = [
    { id: "claude", p: "c" },
    { id: "zcode", p: "z" },
    { id: "codex", p: "x" },
    { id: "antigravity", p: "g" }
  ]
  var opts = {}
  var loaded = false
  var writing = false

  function per(id) {
    var s = opts.settings && typeof opts.settings === "object" ? opts.settings[id] : null
    return s && typeof s === "object" ? s : {}
  }

  // 自定义规范正文只存一份（opts.specs），各 agent 记它的键：几份一样的正文会把
  // 保存请求撑过宿主的请求体上限。没走引用的纯文本照旧认。
  function specText(v, fallback) {
    if (typeof v !== "string" || !v) return typeof fallback === "string" ? fallback : ""
    if (v.charAt(0) === "@" && opts.specs && typeof opts.specs === "object") {
      var t = opts.specs[v.slice(1)]
      return typeof t === "string" ? t : ""
    }
    return v
  }

  // 按内容定键：同一段正文只留一份，几处写的一样就落到同一个键上
  function dedupeSpecs(texts) {
    var specs = {}
    var keys = {}
    var ref = []
    var used = 0
    texts.forEach(function (text) {
      if (!text) {
        ref.push("")
        return
      }
      if (!Object.prototype.hasOwnProperty.call(keys, text)) {
        used += 1
        keys[text] = "s" + used
        specs["s" + used] = text
      }
      ref.push("@" + keys[text])
    })
    return { specs: specs, ref: ref }
  }

  function fillAgent(a) {
    var s = per(a.id)
    var agents = Array.isArray(opts.agents) ? opts.agents : ["claude", "zcode", "codex", "antigravity"]
    $(a.p + "-on").checked = agents.indexOf(a.id) >= 0 && s.enabled !== false

    var persona = typeof s.persona === "string" ? s.persona : (typeof opts.persona === "string" ? opts.persona : "jarvis")
    if (persona === "jarvis" || persona === "neutral" || persona === "") {
      $(a.p + "-persona").value = persona
      $(a.p + "-persona-custom-row").hidden = true
    } else {
      $(a.p + "-persona").value = "__custom"
      $(a.p + "-persona-custom").value = persona
      $(a.p + "-persona-custom-row").hidden = false
    }

    var sec = s.security === "keep" || s.security === "custom" ? s.security
      : (opts.security === "keep" || opts.security === "custom" ? opts.security : "remove")
    $(a.p + "-security").value = sec
    $(a.p + "-security-custom").value = specText(s.customSecurity, opts.customSecurity)
    $(a.p + "-security-custom-row").hidden = sec !== "custom"
  }

  function fill() {
    $("enabled").checked = opts.enabled !== false
    $("minTools").value = Number.isFinite(opts.minTools) ? opts.minTools : 3
    AGENTS.forEach(fillAgent)
  }

  function collect() {
    var next = {}
    for (var k in opts) next[k] = opts[k]
    next.enabled = $("enabled").checked
    next.minTools = Math.max(0, parseInt($("minTools").value, 10) || 0)
    var agents = []
    var settings = {}
    var texts = []
    AGENTS.forEach(function (a) {
      if ($(a.p + "-on").checked) agents.push(a.id)
      texts.push($(a.p + "-security-custom").value)
    })
    var d = dedupeSpecs(texts)
    AGENTS.forEach(function (a, i) {
      var persona = $(a.p + "-persona").value
      if (persona === "__custom") persona = $(a.p + "-persona-custom").value
      settings[a.id] = { persona: persona, security: $(a.p + "-security").value, customSecurity: d.ref[i] }
    })
    next.agents = agents.length ? agents : ["none"]
    next.settings = settings
    next.specs = d.specs
    return next
  }

  function status(msg) { $("status").textContent = msg }

  async function load() {
    try {
      var got = await magpie.options.get()
      opts = got && typeof got === "object" ? got : {}
      loaded = true
      $("load-error").hidden = true
      $("save").disabled = false
      fill()
      status("")
    } catch (e) {
      loaded = false
      $("save").disabled = true
      $("load-error").hidden = false
      $("load-error").textContent = "读取配置失败：" + (e && e.message ? e.message : e)
    }
  }

  async function save() {
    if (!loaded || writing) return
    writing = true
    $("save").disabled = true
    status("保存中…")
    var next = collect()
    try {
      await magpie.options.set(next)
      opts = next
      status("已保存，下一条请求生效")
    } catch (e) {
      // 宿主限频 1 次/秒：失败后重试一次，仍失败才报错；草稿不丢
      try {
        await new Promise(function (r) { setTimeout(r, 1200) })
        await magpie.options.set(next)
        opts = next
        status("已保存，下一条请求生效")
      } catch (e2) {
        status("保存失败：" + (e2 && e2.message ? e2.message : e2))
      }
    }
    writing = false
    setTimeout(function () { $("save").disabled = !loaded }, 1100)
  }

  AGENTS.forEach(function (a) {
    $(a.p + "-persona").addEventListener("change", function () {
      $(a.p + "-persona-custom-row").hidden = this.value !== "__custom"
    })
    $(a.p + "-security").addEventListener("change", function () {
      $(a.p + "-security-custom-row").hidden = this.value !== "custom"
    })
  })
  $("save").addEventListener("click", save)

  ;(async function () {
    await magpie.ready
    await load()
    if (typeof magpie.onVisibility === "function") {
      magpie.onVisibility(function (shown) { if (shown && !writing) load() })
    }
  })()
})()
