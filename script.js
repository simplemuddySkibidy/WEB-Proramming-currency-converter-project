// ===== API (ключи не нужны) =====
// Все курсы берём относительно доллара (USD) и считаем кросс-курсы сами.
// Так один запрос на дату подходит для любой пары валют.
function apiUrls(version) {
  const v = version || "latest"; // "latest" или дата вида 2026-12-18
  return [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${v}/v1/currencies/usd.min.json`,
    `https://${v}.currency-api.pages.dev/v1/currencies/usd.min.json`,
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${v}/v1/currencies/usd.json`
  ];
}

const CURRENCIES = [
  ["USD", "Доллар США"], ["EUR", "Евро"], ["KGS", "Кыргызский сом"], ["RUB", "Российский рубль"],
  ["KZT", "Казахстанский тенге"], ["UZS", "Узбекский сум"], ["TJS", "Таджикский сомони"],
  ["CNY", "Китайский юань"], ["TRY", "Турецкая лира"], ["GBP", "Британский фунт"],
  ["JPY", "Японская иена"], ["CHF", "Швейцарский франк"], ["CAD", "Канадский доллар"],
  ["AUD", "Австралийский доллар"], ["AED", "Дирхам ОАЭ"], ["SAR", "Саудовский риял"],
  ["INR", "Индийская рупия"], ["KRW", "Южнокорейская вона"], ["PLN", "Польский злотый"],
  ["UAH", "Украинская гривна"], ["GEL", "Грузинский лари"], ["AMD", "Армянский драм"],
  ["AZN", "Азербайджанский манат"], ["BYN", "Белорусский рубль"], ["CZK", "Чешская крона"],
  ["SEK", "Шведская крона"], ["NOK", "Норвежская крона"], ["DKK", "Датская крона"],
  ["BRL", "Бразильский реал"], ["MXN", "Мексиканский песо"], ["SGD", "Сингапурский доллар"],
  ["HKD", "Гонконгский доллар"], ["THB", "Тайский бат"], ["EGP", "Египетский фунт"],
  ["ILS", "Израильский шекель"], ["MYR", "Малайзийский ринггит"]
];
const NAMES = Object.fromEntries(CURRENCIES);

const ICONS = {
  banknote: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  chart: '<path d="M22 7 13.5 15.5l-5-5L2 17"/><path d="M16 7h6v6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'
};
function svg(name) {
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

const nf = opts => new Intl.NumberFormat("ru-RU", opts);
const fmtRate = n => nf({ maximumSignificantDigits: 6 }).format(n);
const fmtAxis = n => nf({ maximumSignificantDigits: 5 }).format(n);
const fmtMoney = n => Math.abs(n) >= 1
  ? nf({ maximumFractionDigits: 2 }).format(n)
  : nf({ maximumSignificantDigits: 4 }).format(n);
const fmtDay = d => new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
const fmtDayFull = d => new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
const fmtTime = ts => new Date(ts).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* хранилище недоступно */ }
}

const saved = load("cc_state", {});
const state = {
  amount: saved.amount ?? "100",
  from: saved.from || "USD",
  to: saved.to || "KGS",
  days: saved.days === 30 ? 30 : 7,
  latest: null,
  available: new Set(CURRENCIES.map(c => c[0]))
};
const saveState = () => save("cc_state", { amount: state.amount, from: state.from, to: state.to, days: state.days });

const $ = id => document.getElementById(id);
const els = {
  amount: $("amount"), from: $("from"), to: $("to"), swap: $("swap"),
  favFrom: $("fav-from"), favTo: $("fav-to"), convert: $("convert"),
  status: $("status"), statusText: $("status-text"), retry: $("retry"),
  resFrom: $("result-from"), resTo: $("result-to"), resRate: $("result-rate"),
  favList: $("fav-list"), histList: $("history-list"), clear: $("clear-history"),
  chartWrap: $("chart-wrap"), chartInfo: $("chart-info"), chartStats: $("chart-stats"),
  tooltip: $("tooltip"), seg: document.querySelectorAll(".seg button")
};

const cache = new Map(); // версия -> {date, rates}

async function loadRates(version) {
  if (cache.has(version)) return cache.get(version);
  let lastError;
  for (const url of apiUrls(version)) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!data.usd) throw new Error("Неверный формат ответа");
      const out = { date: data.date, rates: data.usd };
      cache.set(version, out);
      return out;
    } catch (err) {
      lastError = err; // пробуем запасной адрес
    }
  }
  throw lastError;
}

function getRate(rates, code) {
  return code === "USD" ? 1 : rates[code.toLowerCase()];
}
function crossRate(rates, from, to) {
  const a = getRate(rates, from), b = getRate(rates, to);
  return a && b ? b / a : null;
}

// ===== Статус =====
function showStatus(text, isError = false, withRetry = false) {
  els.statusText.textContent = text;
  els.status.className = "status" + (isError ? " error" : "");
  els.retry.hidden = !withRetry;
  els.status.hidden = false;
}
const hideStatus = () => { els.status.hidden = true; };

// ===== Избранные валюты (функция 4) =====
const getFavs = () => load("cc_favorites", []);

function toggleFav(code) {
  let favs = getFavs();
  favs = favs.includes(code) ? favs.filter(c => c !== code) : [...favs, code];
  save("cc_favorites", favs);
  renderControls();
  renderFavorites();
}

function renderFavorites() {
  const favs = getFavs().filter(c => state.available.has(c));
  if (!favs.length) {
    els.favList.innerHTML = '<p class="muted">Пока пусто. Нажмите звёздочку рядом с выбором валюты, чтобы добавить её сюда.</p>';
    return;
  }
  els.favList.innerHTML = favs.map(code => {
    let sub = "";
    if (state.latest) {
      if (code === state.from) sub = "базовая валюта";
      else {
        const r = crossRate(state.latest.rates, state.from, code);
        if (r) sub = `1 ${state.from} = ${fmtRate(r)}`;
      }
    }
    return `<div class="fav">
      <button type="button" class="fav-main" data-code="${code}">
        <b>${code}</b><span>${NAMES[code]}</span><em>${sub}</em>
      </button>
      <button type="button" class="fav-del" data-del="${code}" aria-label="Убрать ${code} из избранного">${svg("x")}</button>
    </div>`;
  }).join("");
}

els.favList.addEventListener("click", e => {
  const del = e.target.closest("[data-del]");
  const pick = e.target.closest("[data-code]");
  if (del) toggleFav(del.dataset.del);
  else if (pick) { state.to = pick.dataset.code; afterPairChange(); }
});

// ===== Выбор валют =====
function fillSelect(sel, value) {
  const favs = getFavs().filter(c => state.available.has(c));
  const all = CURRENCIES.map(c => c[0]).filter(c => state.available.has(c));
  const opt = c => `<option value="${c}">${c} — ${NAMES[c]}</option>`;
  sel.innerHTML =
    (favs.length ? `<optgroup label="Избранные">${favs.map(opt).join("")}</optgroup>` : "") +
    `<optgroup label="Все валюты">${all.map(opt).join("")}</optgroup>`;
  sel.value = value;
}

function setStar(btn, code) {
  const on = getFavs().includes(code);
  btn.classList.toggle("on", on);
  btn.setAttribute("aria-pressed", String(on));
  btn.title = on ? "Убрать из избранного" : "Добавить в избранное";
  btn.setAttribute("aria-label", btn.title + " (" + code + ")");
}

function renderControls() {
  fillSelect(els.from, state.from);
  fillSelect(els.to, state.to);
  setStar(els.favFrom, state.from);
  setStar(els.favTo, state.to);
}

// ===== Функция 1: конвертация =====
function parsedAmount() {
  const n = parseFloat(String(state.amount).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function update() {
  if (!state.latest) { els.resTo.textContent = "…"; return; }
  const rate = crossRate(state.latest.rates, state.from, state.to);
  const amount = parsedAmount();
  if (!rate) {
    els.resFrom.innerHTML = "&nbsp;";
    els.resTo.textContent = "—";
    els.resRate.textContent = "Для этой пары курс недоступен";
    return;
  }
  els.resRate.innerHTML =
    `1 ${state.from} = ${fmtRate(rate)} ${state.to}<br>` +
    `1 ${state.to} = ${fmtRate(1 / rate)} ${state.from}<br>` +
    `Курс на ${fmtDayFull(state.latest.date)}`;
  if (amount === null) {
    els.resFrom.textContent = "Введите сумму";
    els.resTo.textContent = "—";
    return;
  }
  els.resFrom.textContent = `${fmtMoney(amount)} ${state.from} =`;
  els.resTo.textContent = `${fmtMoney(amount * rate)} ${state.to}`;
}

// ===== Функция 3: история (LocalStorage) =====
const getHistory = () => load("cc_history", []);

function convertAndSave() {
  const amount = parsedAmount();
  if (!state.latest) return showStatus("Курсы ещё не загружены.", true, true);
  if (!amount) return showStatus("Введите сумму больше нуля.", true);
  const rate = crossRate(state.latest.rates, state.from, state.to);
  if (!rate) return showStatus("Для этой пары курс недоступен.", true);
  hideStatus();
  const history = getHistory();
  history.unshift({
    id: Date.now(), amount, from: state.from, to: state.to,
    result: amount * rate, rate, ts: Date.now()
  });
  save("cc_history", history.slice(0, 20));
  renderHistory();
}

function renderHistory() {
  const history = getHistory();
  els.clear.hidden = !history.length;
  if (!history.length) {
    els.histList.innerHTML = '<li class="empty">Пока пусто. Нажмите «Конвертировать и сохранить», и операция появится здесь.</li>';
    return;
  }
  els.histList.innerHTML = history.map(it => `
    <li class="hist">
      <button type="button" class="hist-main" data-id="${it.id}">
        <b>${fmtMoney(it.amount)} ${it.from} → ${fmtMoney(it.result)} ${it.to}</b>
        <span>курс ${fmtRate(it.rate)} · ${fmtTime(it.ts)}</span>
      </button>
      <button type="button" class="hist-del" data-del="${it.id}" aria-label="Удалить запись">${svg("trash")}</button>
    </li>`).join("");
}

els.histList.addEventListener("click", e => {
  const del = e.target.closest("[data-del]");
  const pick = e.target.closest("[data-id]");
  if (del) {
    save("cc_history", getHistory().filter(it => String(it.id) !== del.dataset.del));
    renderHistory();
  } else if (pick) {
    const it = getHistory().find(x => String(x.id) === pick.dataset.id);
    if (!it) return;
    state.amount = String(it.amount);
    state.from = it.from;
    state.to = it.to;
    els.amount.value = state.amount;
    afterPairChange();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});
els.clear.addEventListener("click", () => { save("cc_history", []); renderHistory(); });

// ===== Функция 6: график курса за 7 или 30 дней =====
let chartToken = 0;
let chartPoints = [];

async function loadChart() {
  const token = ++chartToken;
  const { from, to, days } = state;
  els.tooltip.hidden = true;
  els.chartStats.innerHTML = "";
  if (from === to) {
    els.chartInfo.textContent = "";
    els.chartWrap.innerHTML = '<p class="muted center">Выберите две разные валюты, чтобы увидеть график.</p>';
    return;
  }
  els.chartInfo.textContent = `${from} → ${to}, последние ${days} дней`;
  els.chartWrap.innerHTML = '<p class="muted center">Загрузка графика…</p>';

  const versions = [];
  for (let i = days - 1; i >= 1; i--) {
    versions.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
  }
  versions.push("latest");

  const results = await Promise.allSettled(versions.map(loadRates));
  if (token !== chartToken) return; // пара уже сменилась

  const seen = new Set();
  const pts = [];
  results.forEach(r => {
    if (r.status !== "fulfilled") return;
    const { date, rates } = r.value;
    const rate = crossRate(rates, from, to);
    if (!rate || seen.has(date)) return;
    seen.add(date);
    pts.push({ date, value: rate });
  });
  pts.sort((a, b) => (a.date < b.date ? -1 : 1));

  if (pts.length < 2) {
    els.chartWrap.innerHTML = '<p class="muted center">Не удалось загрузить историю курса.</p>';
    return;
  }
  chartPoints = pts;
  drawChart();
}

function drawChart() {
  const pts = chartPoints;
  if (!pts.length || state.from === state.to) return;

  const W = Math.max(280, els.chartWrap.clientWidth), H = 240;
  const pad = { l: 58, r: 16, t: 16, b: 32 };
  const vals = pts.map(p => p.value);
  const realMin = Math.min(...vals), realMax = Math.max(...vals);
  let min = realMin, max = realMax;
  const mean = (realMin + realMax) / 2;
  if (max - min < mean * 0.004) { min = mean * 0.998; max = mean * 1.002; } // стабильный курс не рисуем как скачки
  const span = max - min;
  const lo = min - span * 0.1, hi = max + span * 0.1;

  const x = i => pad.l + i * (W - pad.l - pad.r) / (pts.length - 1);
  const y = v => pad.t + (hi - v) * (H - pad.t - pad.b) / (hi - lo);

  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(pts.length - 1).toFixed(1)} ${H - pad.b} L${x(0).toFixed(1)} ${H - pad.b} Z`;

  let grid = "";
  for (let k = 0; k <= 3; k++) {
    const v = lo + (hi - lo) * k / 3, yy = y(v).toFixed(1);
    grid += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}"/>` +
            `<text class="axis" x="${pad.l - 8}" y="${+yy + 4}" text-anchor="end">${fmtAxis(v)}</text>`;
  }

  const idx = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])];
  const xLabels = idx.map(i => {
    const anchor = i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle";
    return `<text class="axis" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${anchor}">${fmtDay(pts[i].date)}</text>`;
  }).join("");

  const dots = pts.length <= 8
    ? pts.map((p, i) => `<circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3.5"/>`).join("")
    : `<circle class="dot" cx="${x(pts.length - 1).toFixed(1)}" cy="${y(pts[pts.length - 1].value).toFixed(1)}" r="4"/>`;

  els.chartWrap.innerHTML =
    `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="График курса ${state.from} к ${state.to}">
      <defs><linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0f766e" stop-opacity=".25"/><stop offset="1" stop-color="#0f766e" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      <path d="${area}" fill="url(#area-grad)"/>
      <path class="line" d="${line}"/>
      ${dots}${xLabels}
      <line id="guide" class="guide" y1="${pad.t}" y2="${H - pad.b}" visibility="hidden"/>
      <circle id="hover-dot" class="hover-dot" r="5" visibility="hidden"/>
      <rect id="hit" x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H}" fill="transparent"/>
    </svg>`;

  // подсказка при наведении / касании
  const hit = $("hit"), guide = $("guide"), dot = $("hover-dot"), svgEl = els.chartWrap.querySelector("svg");
  const show = e => {
    const rect = svgEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.min(pts.length - 1, Math.max(0, Math.round((px - pad.l) / (W - pad.l - pad.r) * (pts.length - 1))));
    const cx = x(i), cy = y(pts[i].value);
    guide.setAttribute("x1", cx); guide.setAttribute("x2", cx); guide.setAttribute("visibility", "visible");
    dot.setAttribute("cx", cx); dot.setAttribute("cy", cy); dot.setAttribute("visibility", "visible");
    els.tooltip.textContent = `${fmtDay(pts[i].date)}: ${fmtRate(pts[i].value)} ${state.to}`;
    els.tooltip.hidden = false;
    const tw = els.tooltip.offsetWidth;
    const wrapTop = els.chartWrap.offsetTop, wrapLeft = els.chartWrap.offsetLeft;
    els.tooltip.style.left = Math.min(Math.max(wrapLeft + cx - tw / 2, wrapLeft), wrapLeft + W - tw) + "px";
    els.tooltip.style.top = Math.max(wrapTop + cy - 44, wrapTop) + "px";
  };
  const hide = () => {
    guide.setAttribute("visibility", "hidden");
    dot.setAttribute("visibility", "hidden");
    els.tooltip.hidden = true;
  };
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", hide);

  // статистика
  const change = (pts[pts.length - 1].value - pts[0].value) / pts[0].value * 100;
  const sign = change >= 0 ? "+" : "";
  els.chartStats.innerHTML =
    `<div><span>Минимум</span><b>${fmtRate(realMin)}</b></div>` +
    `<div><span>Максимум</span><b>${fmtRate(realMax)}</b></div>` +
    `<div><span>Изменение</span><b class="${change >= 0 ? "up" : "down"}">${sign}${change.toFixed(2).replace(".", ",")}%</b></div>`;
}

els.seg.forEach(btn => btn.addEventListener("click", () => {
  state.days = Number(btn.dataset.days);
  markPeriod();
  saveState();
  loadChart();
}));
function markPeriod() {
  els.seg.forEach(b => b.classList.toggle("active", Number(b.dataset.days) === state.days));
}

let resizeFrame;
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(drawChart);
});

// ===== События =====
function afterPairChange() {
  saveState();
  renderControls();
  update();
  renderFavorites();
  loadChart();
}

els.amount.addEventListener("input", () => {
  state.amount = els.amount.value;
  saveState();
  update();
});
els.amount.addEventListener("keydown", e => { if (e.key === "Enter") convertAndSave(); });
els.from.addEventListener("change", () => { state.from = els.from.value; afterPairChange(); });
els.to.addEventListener("change", () => { state.to = els.to.value; afterPairChange(); });
els.swap.addEventListener("click", () => {
  [state.from, state.to] = [state.to, state.from];
  afterPairChange();
});
els.favFrom.addEventListener("click", () => toggleFav(state.from));
els.favTo.addEventListener("click", () => toggleFav(state.to));
els.convert.addEventListener("click", convertAndSave);
els.retry.addEventListener("click", init);

// ===== Старт =====
async function init() {
  try {
    showStatus("Загрузка курсов…");
    state.latest = await loadRates("latest");
    hideStatus();
    state.available = new Set(CURRENCIES.map(c => c[0]).filter(c => getRate(state.latest.rates, c)));
    if (!state.available.has(state.from)) state.from = "USD";
    if (!state.available.has(state.to)) state.to = state.from === "EUR" ? "USD" : "EUR";
    afterPairChange();
  } catch {
    showStatus("Не удалось загрузить курсы. Проверьте интернет.", true, true);
  }
}

document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = svg(el.dataset.icon); });
els.amount.value = state.amount;
markPeriod();
renderControls();
renderFavorites();
renderHistory();
update();
init();
