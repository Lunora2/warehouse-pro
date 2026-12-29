const API = window.WAREHOUSE_API_BASE || "/api/v1";
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const state = {
  token: localStorage.getItem("wh_token") || "",
  me: null,
  parts: [],
  works: [],
  orders: [],
  report: null,
  revenue: null,
  revenueDays: 14,
  order: null,
  filter: "",
  orderQuery: "",
};

let modalSubmit = null;
let toastTimer = null;

const statusLabels = {
  draft: "Черновик",
  confirmed: "Подтверждён",
  in_progress: "В работе",
  ready: "Готов",
  paid: "Оплачен",
  cancelled: "Отменён",
};

const methodLabels = { cash: "Наличные", card: "Карта", transfer: "Перевод" };

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));

const asNumber = (value) => Number(value ?? 0);
const money = (value) => asNumber(value).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₽";
const quantity = (value) => asNumber(value).toLocaleString("ru-RU", { maximumFractionDigits: 3 });
const statusBadge = (status) => `<span class="badge ${escapeHtml(status)}">${escapeHtml(statusLabels[status] || status)}</span>`;
const formatDate = (value) => (value ? new Date(value).toLocaleString("ru-RU") : "—");

const can = (...roles) => roles.includes(state.me?.role);
const canManage = () => can("admin", "manager");
const canStock = () => can("admin", "warehouse");
const canPay = () => can("admin", "cashier");

function showToast(message, isError = false) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3500);
}

async function api(path, options = {}) {
  const config = { ...options, headers: new Headers(options.headers || {}) };
  if (state.token) config.headers.set("Authorization", `Bearer ${state.token}`);
  if (config.body && typeof config.body !== "string") {
    config.headers.set("Content-Type", "application/json");
    config.body = JSON.stringify(config.body);
  }
  const response = await fetch(API + path, config);
  if (response.status === 401) {
    logout();
    throw new Error("Сессия истекла, войди снова");
  }
  const isJson = (response.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await response.json() : null;
  if (!response.ok) {
    let detail = data?.detail ?? `Ошибка ${response.status}`;
    if (Array.isArray(detail)) detail = detail.map((item) => item.msg || JSON.stringify(item)).join("; ");
    throw new Error(detail);
  }
  return data;
}

async function login(email, password) {
  const response = await fetch(API + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: email, password }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Неверный email или пароль");
  state.token = data.access_token;
  localStorage.setItem("wh_token", state.token);
}

function showLogin() {
  $("#app-view").classList.add("hidden");
  $("#login-view").classList.remove("hidden");
}

function showApp() {
  $("#login-view").classList.add("hidden");
  $("#app-view").classList.remove("hidden");
}

function openDrawer() {
  $("#order-drawer").classList.add("open");
  $("#order-drawer").setAttribute("aria-hidden", "false");
  $("#drawer-backdrop").classList.remove("hidden");
  document.body.classList.add("no-scroll");
}

function hideDrawer() {
  $("#order-drawer").classList.remove("open");
  $("#order-drawer").setAttribute("aria-hidden", "true");
  $("#drawer-backdrop").classList.add("hidden");
  document.body.classList.remove("no-scroll");
}

function closeOrderDrawer() {
  state.order = null;
  renderOrderDetail();
  hideDrawer();
  activateTab("orders");
  history.replaceState(null, "", "#orders");
}

function logout() {
  state.token = "";
  state.me = null;
  state.order = null;
  localStorage.removeItem("wh_token");
  hideDrawer();
  history.replaceState(null, "", location.pathname);
  showLogin();
}

async function loadSession() {
  state.me = await api("/auth/me");
  $("#user-label").textContent = `${state.me.email} · ${state.me.role}`;
}

async function loadAll() {
  const [parts, works, orders, report, revenue] = await Promise.all([
    api("/parts?limit=100&offset=0"),
    api("/works"),
    api("/orders?limit=100&offset=0"),
    api("/reports/stock"),
    api(`/reports/revenue?days=${state.revenueDays}`),
  ]);
  state.parts = parts.items ?? parts;
  state.works = works;
  state.orders = orders.items ?? orders;
  state.report = report;
  state.revenue = revenue;
  renderAll();
}

function renderAll() {
  renderStats();
  renderParts();
  renderWorks();
  renderOrders();
  renderReports();
  renderOrderDetail();
}

function renderStats() {
  const openOrders = state.orders.filter((order) => !["paid", "cancelled"].includes(order.status)).length;
  const low = state.report?.low_stock_count ?? 0;
  $("#stats").innerHTML = `
    <div class="stat"><div class="label">Деталей</div><div class="value">${state.parts.length}</div></div>
    <div class="stat"><div class="label">Стоимость склада</div><div class="value accent">${money(state.report?.stock_value)}</div></div>
    <div class="stat"><div class="label">В резерве</div><div class="value">${money(state.report?.reserved_value)}</div></div>
    <div class="stat"><div class="label">Низкий остаток</div><div class="value ${low ? "danger" : ""}">${low}</div></div>
    <div class="stat"><div class="label">Открытых заказов</div><div class="value">${openOrders}</div></div>
  `;
}

function renderReports() {
  const revenue = state.revenue;
  if (!revenue) return;
  const daysSelect = $("#revenue-days");
  if (daysSelect) daysSelect.value = String(state.revenueDays);
  const total = asNumber(revenue.total_revenue);
  const cards = [
    ["Выручка за период", money(revenue.total_revenue), "accent"],
    ["Платежей", String(revenue.payments_count ?? 0), ""],
    ["Средний платёж", money(revenue.average_payment), ""],
    ["Оплачено заказов", String(revenue.paid_orders_count ?? 0), ""],
    ["Ожидает оплаты", money(revenue.outstanding), ""],
  ];
  $("#revenue-cards").innerHTML = cards.map(([label, value, cls]) => `
    <div class="stat">
      <div class="label">${escapeHtml(label)}</div>
      <div class="value ${cls}">${escapeHtml(value)}</div>
    </div>`).join("");

  const daily = revenue.daily || [];
  const max = Math.max(1, ...daily.map((d) => asNumber(d.total)));
  const showEvery = daily.length > 14 ? Math.ceil(daily.length / 14) : 1;
  $("#revenue-chart").innerHTML = daily.map((d, idx) => {
    const dayTotal = asNumber(d.total);
    const height = dayTotal ? Math.max(3, Math.round((dayTotal / max) * 100)) : 0;
    const segments = ["cash", "card", "transfer"]
      .filter((method) => asNumber(d[method]) > 0)
      .map((method) => `<span class="seg ${method}" style="height:${(asNumber(d[method]) / dayTotal * 100).toFixed(2)}%"></span>`)
      .join("");
    const date = new Date(`${d.date}T00:00:00Z`);
    const label = date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
    const labelHtml = (idx % showEvery === 0 || idx === daily.length - 1)
      ? `<div class="bar-label">${escapeHtml(label)}</div>` : `<div class="bar-label">&nbsp;</div>`;
    return `
      <div class="bar" title="${escapeHtml(label)}: ${escapeHtml(money(dayTotal))}">
        <div class="bar-area">
          <div class="bar-stack" style="height:${height}%">${segments}</div>
        </div>
        ${labelHtml}
      </div>`;
  }).join("") || `<div class="empty">Нет данных</div>`;

  const methods = [["cash", "Наличные"], ["card", "Карта"], ["transfer", "Перевод"]];
  $("#revenue-methods").innerHTML = methods.map(([key, title]) => {
    const value = asNumber(revenue.by_method?.[key]);
    const pct = total > 0 ? Math.round((value / total) * 100) : 0;
    return `
      <div class="method-row">
        <div class="method-line">
          <span class="method-name"><span class="dot ${key}"></span>${title}</span>
          <span class="method-value">${escapeHtml(money(value))} <span class="muted">${pct}%</span></span>
        </div>
        <div class="method-bar"><span class="${key}" style="width:${pct}%"></span></div>
      </div>`;
  }).join("");

  const stock = state.report || {};
  const lowParts = state.parts.filter((part) => asNumber(part.available) <= asNumber(part.min_qty));
  $("#stock-report").innerHTML = `
    <div class="stock-cards">
      <div class="stat"><div class="label">Деталей</div><div class="value">${stock.parts_count ?? state.parts.length}</div></div>
      <div class="stat"><div class="label">Стоимость склада</div><div class="value accent">${money(stock.stock_value)}</div></div>
      <div class="stat"><div class="label">В резерве</div><div class="value">${money(stock.reserved_value)}</div></div>
      <div class="stat"><div class="label">Низкий остаток</div><div class="value ${lowParts.length ? "danger" : ""}">${stock.low_stock_count ?? lowParts.length}</div></div>
    </div>
    <div class="low-list">
      ${lowParts.length
        ? lowParts.map((part) => `
            <span class="low-chip">
              ${escapeHtml(part.sku)} · ${escapeHtml(part.name)}
              <b>${quantity(part.available)} / мин. ${quantity(part.min_qty)} ${escapeHtml(part.unit)}</b>
            </span>`).join("")
        : `<span class="muted">Низких остатков нет</span>`}
    </div>
  `;
}

function renderParts() {
  $("#part-create").classList.toggle("hidden", !canManage());
  const query = $("#parts-search").value.trim().toLowerCase();
  const parts = state.parts.filter((part) =>
    !query || part.sku.toLowerCase().includes(query) || part.name.toLowerCase().includes(query));
  $("#parts-body").innerHTML = parts.map((part) => {
    const available = asNumber(part.available);
    const low = available <= asNumber(part.min_qty);
    const actions = canStock()
      ? `<button class="btn tiny" data-action="receipt" data-id="${part.id}">Приход</button>
         <button class="btn tiny ghost" data-action="adjust" data-id="${part.id}">Инвентаризация</button>`
      : "";
    return `
      <tr>
        <td>${escapeHtml(part.sku)}</td>
        <td>${escapeHtml(part.name)}</td>
        <td>${quantity(part.stock_qty)} ${escapeHtml(part.unit)}</td>
        <td>${quantity(part.reserved_qty)}</td>
        <td>${low ? `<span class="badge low">${quantity(part.available)}</span>` : quantity(part.available)}</td>
        <td>${money(part.sale_price)}</td>
        <td><div class="row-actions">${actions}</div></td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="7" class="empty">Нет деталей</td></tr>`;
}

function renderWorks() {
  $("#work-create").classList.toggle("hidden", !canManage());
  $("#works-body").innerHTML = state.works.map((work) => `
    <tr>
      <td>${escapeHtml(work.name)}</td>
      <td>${money(work.price)}</td>
      <td></td>
    </tr>
  `).join("") || `<tr><td colspan="3" class="empty">Нет работ</td></tr>`;
}

function renderOrders() {
  $("#order-create").classList.toggle("hidden", !canManage());
  $("#orders-filter").value = state.filter;
  const query = state.orderQuery.trim().toLowerCase();
  const orders = state.orders.filter((order) =>
    (!state.filter || order.status === state.filter)
    && (!query
      || (order.number || "").toLowerCase().includes(query)
      || (order.customer_name || "").toLowerCase().includes(query)));
  const listNote = query || state.filter ? `Показано ${orders.length} из ${state.orders.length}` : "";
  $("#orders-body").innerHTML = orders.map((order) => `
    <tr class="clickable" data-order="${order.id}" title="Открыть заказ">
      <td>${escapeHtml(order.number)}</td>
      <td>${escapeHtml(order.customer_name || "—")}</td>
      <td>${statusBadge(order.status)}</td>
      <td>${money(order.total)}</td>
      <td>${money(order.paid)}</td>
      <td>${money(order.balance)}</td>
      <td><div class="row-actions"><button class="btn tiny" data-action="open-order" data-id="${order.id}">Открыть</button></div></td>
    </tr>
  `).join("") || `<tr><td colspan="7" class="empty">${listNote || "Нет заказов"}</td></tr>`;
}

function orderActionButtons(order) {
  const buttons = [];
  const paid = asNumber(order.paid);
  const balance = asNumber(order.balance);

  if (canManage()) {
    if (order.status === "draft") {
      buttons.push(`<button class="btn primary" data-action="status" data-id="${order.id}" data-status="confirmed">Подтвердить</button>`);
      buttons.push(`<button class="btn danger" data-action="status" data-id="${order.id}" data-status="cancelled">Отменить</button>`);
    }
    if (order.status === "confirmed") {
      buttons.push(`<button class="btn primary" data-action="status" data-id="${order.id}" data-status="in_progress">В работу</button>`);
      if (paid === 0) buttons.push(`<button class="btn danger" data-action="status" data-id="${order.id}" data-status="cancelled">Отменить</button>`);
    }
    if (order.status === "in_progress") {
      buttons.push(`<button class="btn primary" data-action="status" data-id="${order.id}" data-status="ready">Готово</button>`);
      if (paid === 0) buttons.push(`<button class="btn danger" data-action="status" data-id="${order.id}" data-status="cancelled">Отменить</button>`);
    }
    if (order.status === "ready" && balance <= 0) {
      buttons.push(`<button class="btn primary" data-action="status" data-id="${order.id}" data-status="paid">Закрыть</button>`);
    }
  }

  if (canPay() && ["confirmed", "in_progress", "ready"].includes(order.status)) {
    buttons.push(`<button class="btn primary" data-action="payment" data-id="${order.id}">Оплатить</button>`);
  }
  return buttons.join("");
}

function renderOrderDetail() {
  const detail = $("#order-detail");
  const order = state.order;
  $("#drawer-title").textContent = order?.number || "—";
  if (!order) {
    detail.innerHTML = "";
    return;
  }

  const items = order.items.map((item) => `
    <tr>
      <td>${item.kind === "part" ? "Деталь" : "Работа"}</td>
      <td>${escapeHtml(item.name)}</td>
      <td>${quantity(item.qty)}</td>
      <td>${money(item.unit_price)}</td>
      <td>${money(item.total)}</td>
      <td><div class="row-actions">${canManage() && order.status === "draft"
        ? `<button class="btn tiny danger" data-action="remove-item" data-item="${item.id}" data-id="${order.id}">Удалить</button>`
        : ""}</div></td>
    </tr>
  `).join("") || `<tr><td colspan="6" class="empty">Позиций нет</td></tr>`;

  const payments = order.payments.map((payment) => `
    <tr>
      <td>${formatDate(payment.created_at)}</td>
      <td>${money(payment.amount)}</td>
      <td>${escapeHtml(methodLabels[payment.method] || payment.method)}</td>
    </tr>
  `).join("") || `<tr><td colspan="3" class="empty">Оплат нет</td></tr>`;

  const history = order.status_history.map((row) => `
    <div class="history-row">
      <span>${escapeHtml(statusLabels[row.from_status] || row.from_status)}</span>
      <span class="arrow">→</span>
      <span>${escapeHtml(statusLabels[row.to_status] || row.to_status)}</span>
      <span class="muted">${formatDate(row.created_at)}</span>
      ${row.comment ? `<span class="muted">${escapeHtml(row.comment)}</span>` : ""}
    </div>
  `).join("") || `<div class="empty">История пуста</div>`;

  const canAdd = canManage() && !["paid", "cancelled"].includes(order.status);
  const partsAllowed = canAdd && order.status !== "ready";
  const partOptions = state.parts.map((part) =>
    `<option value="${part.id}">${escapeHtml(part.sku)} — ${escapeHtml(part.name)} (доступно ${quantity(part.available)})</option>`).join("");
  const workOptions = state.works.map((work) =>
    `<option value="${work.id}">${escapeHtml(work.name)} — ${money(work.price)}</option>`).join("");
  const kindOptions = `${partsAllowed ? '<option value="part">Деталь</option>' : ""}<option value="work">Работа</option>`;
  const addNote = order.status === "draft"
    ? ""
    : order.status === "ready"
      ? "Детали уже списаны — можно добавить только работу."
      : "Деталь будет зарезервирована на складе.";
  const addForm = canAdd ? `
    <div class="add-item">
      <div class="add-item-head">Добавить позицию</div>
      <form id="add-item-form" data-order="${order.id}">
        <div class="add-item-grid">
          <label class="add-type">Тип<select name="kind" id="add-kind">${kindOptions}</select></label>
          <div id="add-part-field" class="${partsAllowed ? "" : "hidden"}">
            <label>Деталь<select name="part_id">${partOptions || '<option value="">Нет деталей</option>'}</select></label>
          </div>
          <div id="add-work-field" class="${partsAllowed ? "hidden" : ""}">
            <label>Работа<select name="work_id">${workOptions || '<option value="">Нет работ</option>'}</select></label>
          </div>
          <label class="add-qty">Кол-во<input name="qty" value="1" inputmode="decimal"></label>
          <label class="add-price">Цена<input name="unit_price" placeholder="из справочника"></label>
          <button class="btn primary add-submit" type="submit">Добавить</button>
        </div>
        ${addNote ? `<div class="add-item-note">${escapeHtml(addNote)}</div>` : ""}
      </form>
    </div>
  ` : "";

  detail.innerHTML = `
    <div class="order-head">
      <div>
        <div class="order-customer">${escapeHtml(order.customer_name || "Без клиента")}</div>
        <div class="muted">${escapeHtml(order.customer_phone || "—")}</div>
      </div>
      <div>${statusBadge(order.status)}</div>
    </div>

    <div class="order-summary">
      <div class="summary-cell"><div class="label">Детали</div><div class="value">${money(order.total_parts)}</div></div>
      <div class="summary-cell"><div class="label">Работы</div><div class="value">${money(order.total_works)}</div></div>
      <div class="summary-cell"><div class="label">Итого</div><div class="value">${money(order.total)}</div></div>
      <div class="summary-cell"><div class="label">Оплачено / остаток</div><div class="value">${money(order.paid)} / ${money(order.balance)}</div></div>
    </div>

    <div class="actions">${orderActionButtons(order)}</div>

    <div class="section-title">Позиции</div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Тип</th><th>Название</th><th>Кол-во</th><th>Цена</th><th>Сумма</th><th></th></tr></thead>
        <tbody>${items}</tbody>
      </table>
    </div>
    ${addForm}

    <div class="section-title">Оплаты</div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Дата</th><th>Сумма</th><th>Способ</th></tr></thead>
        <tbody>${payments}</tbody>
      </table>
    </div>

    <div class="section-title">История</div>
    <div class="history">${history}</div>
  `;
}

async function openOrder(orderId, scroll = true) {
  state.order = await api(`/orders/${orderId}`);
  renderOrderDetail();
  activateTab("orders");
  openDrawer();
  history.replaceState(null, "", `#order-${orderId}`);
  if (scroll) $("#order-detail").scrollTop = 0;
}

function readForm(source) {
  const data = {};
  const formData = source instanceof FormData ? source : new FormData(source);
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") data[key] = value.trim();
  }
  return data;
}

function openModal(title, body, onSubmit, options = {}) {
  $("#modal-title").textContent = title;
  $("#modal-body").innerHTML = body;
  $("#modal-submit").textContent = options.submitLabel || "Сохранить";
  modalSubmit = onSubmit;
  $("#modal").showModal();
  if (options.onOpen) options.onOpen();
}

function toggleItemFields(kind) {
  $("#item-part").classList.toggle("hidden", kind !== "part");
  $("#item-work").classList.toggle("hidden", kind !== "work");
}

function openPartCreate() {
  openModal("Новая деталь", `
    <div class="form-row">
      <label>SKU<input name="sku" required></label>
      <label>Название<input name="name" required></label>
    </div>
    <div class="form-row">
      <label>Ед.<input name="unit" value="шт"></label>
      <label>Ячейка<input name="location"></label>
    </div>
    <div class="form-row">
      <label>Закупка<input name="purchase_price" value="0"></label>
      <label>Продажа<input name="sale_price" value="0"></label>
    </div>
    <div class="form-row">
      <label>Начальный остаток<input name="stock_qty" value="0"></label>
      <label>Мин. остаток<input name="min_qty" value="0"></label>
    </div>
  `, async (form) => {
    await api("/parts", { method: "POST", body: readForm(form) });
    showToast("Деталь создана");
    await loadAll();
  });
}

function openReceipt(partId) {
  openModal("Приход на склад", `
    <label>Количество<input name="qty" value="1" required></label>
    <label>Цена закупки<input name="unit_cost" value="0"></label>
    <label>Комментарий<input name="comment"></label>
  `, async (form) => {
    await api(`/parts/${partId}/receipt`, { method: "POST", body: readForm(form) });
    showToast("Приход оформлен");
    await loadAll();
  });
}

function openAdjust(partId) {
  openModal("Инвентаризация", `
    <label>Новое количество на складе<input name="qty" value="0" required></label>
    <label>Комментарий<input name="comment"></label>
  `, async (form) => {
    await api(`/parts/${partId}/adjust`, { method: "POST", body: readForm(form) });
    showToast("Остаток обновлён");
    await loadAll();
  });
}

function openWorkCreate() {
  openModal("Новая работа", `
    <label>Название<input name="name" required></label>
    <label>Цена<input name="price" value="0"></label>
  `, async (form) => {
    await api("/works", { method: "POST", body: readForm(form) });
    showToast("Работа добавлена");
    await loadAll();
  });
}

function openOrderCreate() {
  openModal("Новый заказ", `
    <div class="form-row">
      <label>Клиент<input name="customer_name"></label>
      <label>Телефон<input name="customer_phone"></label>
    </div>
    <label>Комментарий<textarea name="notes" rows="2"></textarea></label>
  `, async (form) => {
    const order = await api("/orders", { method: "POST", body: readForm(form) });
    showToast("Заказ создан");
    await loadAll();
    await openOrder(order.id);
  });
}

function openAddItem(orderId) {
  const partOptions = state.parts.map((part) =>
    `<option value="${part.id}">${escapeHtml(part.sku)} — ${escapeHtml(part.name)} (доступно ${quantity(part.available)})</option>`).join("");
  const workOptions = state.works.map((work) =>
    `<option value="${work.id}">${escapeHtml(work.name)} — ${money(work.price)}</option>`).join("");

  openModal("Добавить позицию", `
    <label>Тип<select name="kind" id="item-kind">
      <option value="part">Деталь</option>
      <option value="work">Работа</option>
    </select></label>
    <div id="item-part"><label>Деталь<select name="part_id">${partOptions}</select></label></div>
    <div id="item-work" class="hidden"><label>Работа<select name="work_id">${workOptions}</select></label></div>
    <div class="form-row">
      <label>Количество<input name="qty" value="1" required></label>
      <label>Цена (пусто — из справочника)<input name="unit_price"></label>
    </div>
  `, async (form) => {
    const data = readForm(form);
    const payload = { kind: data.kind, qty: data.qty };
    if (data.kind === "part") payload.part_id = Number(data.part_id);
    else payload.work_id = Number(data.work_id);
    if (data.unit_price) payload.unit_price = data.unit_price;
    await api(`/orders/${orderId}/items`, { method: "POST", body: payload });
    showToast("Позиция добавлена");
    await loadAll();
    await openOrder(orderId, false);
  }, {
    onOpen: () => {
      const kind = $("#item-kind");
      kind.addEventListener("change", () => toggleItemFields(kind.value));
      toggleItemFields(kind.value);
    },
  });
}

function openPayment(orderId) {
  const key = window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Date.now());
  openModal("Оплата", `
    <label>Сумма<input name="amount" required></label>
    <label>Способ<select name="method">
      <option value="cash">Наличные</option>
      <option value="card">Карта</option>
      <option value="transfer">Перевод</option>
    </select></label>
    <input type="hidden" name="idempotency_key" value="${key}">
    <p class="muted">Ключ идемпотентности: ${key.slice(0, 8)}…</p>
  `, async (form) => {
    const data = readForm(form);
    await api(`/orders/${orderId}/payments`, { method: "POST", body: data });
    showToast("Оплата добавлена");
    await loadAll();
    await openOrder(orderId, false);
  });
}

async function changeStatus(orderId, status) {
  if (status === "cancelled" && !window.confirm("Отменить заказ?")) return;
  await api(`/orders/${orderId}/status`, { method: "POST", body: { status } });
  showToast(`Статус: ${statusLabels[status] || status}`);
  await loadAll();
  await openOrder(orderId, false);
}

async function removeItem(orderId, itemId) {
  if (!window.confirm("Удалить позицию?")) return;
  await api(`/orders/${orderId}/items/${itemId}`, { method: "DELETE" });
  showToast("Позиция удалена");
  await loadAll();
  await openOrder(orderId, false);
}

function activateTab(name) {
  $$(".tab").forEach((item) => item.classList.toggle("active", item.dataset.tab === name));
  $$(".tab-panel").forEach((panel) => panel.classList.add("hidden"));
  const panel = $(`#tab-${name}`);
  if (panel) panel.classList.remove("hidden");
}

async function handleHash() {
  const hash = location.hash.replace(/^#/, "");
  if (!hash) {
    hideDrawer();
    activateTab("orders");
    history.replaceState(null, "", "#orders");
    return;
  }
  if (hash.startsWith("order-")) {
    activateTab("orders");
    const orderId = Number(hash.split("-")[1]);
    if (Number.isFinite(orderId)) {
      try {
        await openOrder(orderId, false);
      } catch (error) {
        showToast(error.message, true);
      }
    }
    return;
  }
  hideDrawer();
  activateTab(["stock", "orders", "works", "reports"].includes(hash) ? hash : "stock");
}

async function boot() {
  if (!state.token) {
    showLogin();
    return;
  }
  try {
    await loadSession();
    showApp();
    await loadAll();
    await handleHash();
  } catch (error) {
    logout();
    $("#login-error").textContent = error.message;
  }
}

$("#demo-login").addEventListener("click", () => {
  $("#login-email").value = "admin@demo.local";
  $("#login-password").value = "secret123";
  $("#login-form").requestSubmit();
});

$("#revenue-days").addEventListener("change", async (event) => {
  state.revenueDays = Number(event.target.value) || 14;
  try {
    state.revenue = await api(`/reports/revenue?days=${state.revenueDays}`);
    renderReports();
  } catch (error) {
    showToast(error.message, true);
  }
});

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#login-error").textContent = "";
  try {
    await login($("#login-email").value.trim(), $("#login-password").value);
    await boot();
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
});

$("#logout").addEventListener("click", logout);
$("#drawer-close").addEventListener("click", closeOrderDrawer);
$("#drawer-backdrop").addEventListener("click", closeOrderDrawer);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#modal").open && $("#order-drawer").classList.contains("open")) {
    closeOrderDrawer();
  }
});

$$(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    hideDrawer();
    activateTab(button.dataset.tab);
    history.replaceState(null, "", `#${button.dataset.tab}`);
  });
});

window.addEventListener("hashchange", handleHash);

$("#parts-search").addEventListener("input", renderParts);
$("#orders-filter").addEventListener("change", (event) => {
  state.filter = event.target.value;
  renderOrders();
});
$("#orders-search").addEventListener("input", (event) => {
  state.orderQuery = event.target.value;
  renderOrders();
});

$("#part-create").addEventListener("click", openPartCreate);
$("#work-create").addEventListener("click", openWorkCreate);
$("#order-create").addEventListener("click", openOrderCreate);
$("#modal-cancel").addEventListener("click", () => $("#modal").close());
$("#modal").addEventListener("close", () => { modalSubmit = null; });

$("#modal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!modalSubmit) return;
  const submit = $("#modal-submit");
  submit.disabled = true;
  try {
    await modalSubmit(event.currentTarget);
    $("#modal").close();
    modalSubmit = null;
  } catch (error) {
    showToast(error.message, true);
  } finally {
    submit.disabled = false;
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id !== "add-item-form") return;
  event.preventDefault();
  const form = event.target;
  const orderId = Number(form.dataset.order);
  const data = readForm(form);
  const payload = { kind: data.kind, qty: data.qty };
  if (data.kind === "part") payload.part_id = Number(data.part_id);
  else payload.work_id = Number(data.work_id);
  if (data.unit_price) payload.unit_price = data.unit_price;
  try {
    await api(`/orders/${orderId}/items`, { method: "POST", body: payload });
    showToast("Позиция добавлена");
    await loadAll();
    await openOrder(orderId, false);
  } catch (error) {
    showToast(error.message, true);
  }
});

document.addEventListener("change", (event) => {
  if (event.target.id !== "add-kind") return;
  const kind = event.target.value;
  $("#add-part-field")?.classList.toggle("hidden", kind !== "part");
  $("#add-work-field")?.classList.toggle("hidden", kind !== "work");
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const id = Number(button.dataset.id);
  try {
    if (button.dataset.action === "receipt") openReceipt(id);
    if (button.dataset.action === "adjust") openAdjust(id);
    if (button.dataset.action === "open-order") await openOrder(id);
    if (button.dataset.action === "add-item") openAddItem(id);
    if (button.dataset.action === "payment") openPayment(id);
    if (button.dataset.action === "status") await changeStatus(id, button.dataset.status);
    if (button.dataset.action === "remove-item") await removeItem(id, Number(button.dataset.item));
  } catch (error) {
    showToast(error.message, true);
  }
});

document.addEventListener("click", async (event) => {
  if (event.target.closest("[data-action], button, a")) return;
  const row = event.target.closest("tr[data-order]");
  if (!row) return;
  try {
    await openOrder(Number(row.dataset.order));
  } catch (error) {
    showToast(error.message, true);
  }
});

boot();
