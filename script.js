"use strict";

const MODEL = "claude-sonnet-5-5";      // при необходимости замените на другую модель
const KEY_STORE = "adsite_api_key";

const $ = id => document.getElementById(id);
const out = $("out"), go = $("go"), topic = $("topic"), keyInput = $("key");
let lastAds = [];

// --- примеры тем ---
["Школа английского для взрослых", "Мобильное приложение для учёта расходов",
 "Доставка здоровой еды", "Студия йоги"].forEach(t => {
  const b = document.createElement("button");
  b.className = "chip"; b.textContent = t;
  b.onclick = () => { topic.value = t; topic.focus(); };
  $("chips").appendChild(b);
});

// --- сохранённый ключ ---
try {
  const saved = localStorage.getItem(KEY_STORE);
  if (saved) { keyInput.value = saved; $("remember").checked = true; }
} catch (e) { /* хранилище недоступно */ }

function note(text, cls) {
  out.replaceChildren();
  $("tools").hidden = true;
  const d = document.createElement("div");
  d.className = "msg " + (cls || "");
  d.textContent = text;
  out.appendChild(d);
}

function adToText(a) {
  return [a.headline, a.text, a.cta].filter(Boolean).join("\n\n");
}

async function copy(text, btn) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "Скопировано ✓"; }
  catch (e) { btn.textContent = "Не удалось"; }
  setTimeout(() => btn.textContent = old, 1600);
}

function render(ads) {
  out.replaceChildren();
  lastAds = ads;
  ads.forEach((a, i) => {
    const card = document.createElement("div");
    card.className = "ad";
    card.style.animationDelay = (i * 80) + "ms";

    const cp = document.createElement("button");
    cp.className = "cp"; cp.textContent = "Копировать";
    cp.onclick = () => copy(adToText(a), cp);

    const pf = document.createElement("div"); pf.className = "pf"; pf.textContent = String(a.platform ?? "");
    const hd = document.createElement("div"); hd.className = "hd"; hd.textContent = String(a.headline ?? "");
    const tx = document.createElement("p");   tx.className = "tx"; tx.textContent = String(a.text ?? "");
    const ct = document.createElement("span"); ct.className = "ct"; ct.textContent = String(a.cta ?? "");

    card.append(cp, pf, hd, tx, ct);
    out.appendChild(card);
  });
  $("tools").hidden = false;
}

function buildPrompt(t, tone, lang) {
  return `Ты — опытный рекламный копирайтер. Тема проекта: «${t}».
Тон: ${tone}. Язык текстов: ${lang}.
Придумай 4 разных рекламных объявления для площадок: Instagram, Telegram-канал, Google Реклама (короткое), Баннер/слоган.
Тексты должны быть конкретными, без клише и выдуманных фактов (цен, скидок, адресов).
Верни ТОЛЬКО JSON без пояснений в формате:
{"ads":[{"platform":"...","headline":"...","text":"...","cta":"..."}]}`;
}

function parseAds(text) {
  const clean = text.replace(/```json|```/g, "").trim();
  const a = clean.indexOf("{"), b = clean.lastIndexOf("}");
  const data = JSON.parse(a >= 0 && b > a ? clean.slice(a, b + 1) : clean);
  const ads = Array.isArray(data) ? data : data.ads;
  if (!Array.isArray(ads) || !ads.length) throw new Error("empty");
  return ads;
}

async function askClaude(prompt, apiKey) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1200,
      messages: [{ role: "user", content: prompt }]
    })
  });
  if (!res.ok) { const e = new Error("http"); e.status = res.status; throw e; }
  const data = await res.json();
  return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
}

go.onclick = async () => {
  const t = topic.value.trim();
  const apiKey = keyInput.value.trim();
  if (!t) { note("Сначала введите тему проекта."); topic.focus(); return; }
  if (!apiKey) {
    $("settings").open = true;
    note("Вставьте API-ключ Anthropic в «Настройках нейросети».");
    keyInput.focus(); return;
  }
  try {
    if ($("remember").checked) localStorage.setItem(KEY_STORE, apiKey);
    else localStorage.removeItem(KEY_STORE);
  } catch (e) { /* игнорируем */ }

  go.disabled = true; go.textContent = "Нейросеть думает…"; note("Подбираю рекламу…");
  try {
    const text = await askClaude(buildPrompt(t, $("tone").value, $("lang").value), apiKey);
    render(parseAds(text));
  } catch (e) {
    let m = "Не получилось подобрать рекламу. Попробуйте ещё раз.";
    if (e.status === 401 || e.status === 403) m = "API-ключ не принят. Проверьте его.";
    else if (e.status === 429) m = "Слишком много запросов, подождите немного.";
    else if (e instanceof TypeError) m = "Нет связи с API. Проверьте интернет.";
    note(m, "err");
  } finally {
    go.disabled = false; go.textContent = "Подобрать рекламу";
  }
};

$("copyAll").onclick = e => copy(
  lastAds.map(a => `${a.platform}\n${adToText(a)}`).join("\n\n— — —\n\n"), e.target);

topic.addEventListener("keydown", e => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go.click();
});
