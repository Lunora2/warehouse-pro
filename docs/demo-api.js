(() => {
  const KEY = "warehouse_demo_v2";
  const realFetch = window.fetch.bind(window);
  const now = () => new Date().toISOString();
  const money = (value) => Math.round(Number(value || 0) * 100) / 100;
  const quantity = (value) => Math.round(Number(value || 0) * 1000) / 1000;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const seedCreated = "2026-12-13T18:16:00";

  function seed() {
    const day = 86400000;
    const at = (daysAgo, hour = 10, minute = 0) => {
      const d = new Date(Date.now() - daysAgo * day);
      d.setUTCHours(hour, minute, 0, 0);
      return d.toISOString();
    };

    const partSpec = [
      // sku, name, unit, location, purchase, sale, stock, min
      ["BRAKE-001", "Колодка тормозная", "шт", "A-1", 800, 1500, 16, 4],
      ["OIL-001", "Фильтр масляный", "шт", "A-2", 300, 600, 3, 5],
      ["OIL-002", "Масло моторное 5W-30", "л", "A-3", 450, 900, 24, 6],
      ["SPARK-001", "Свеча зажигания", "шт", "B-1", 250, 500, 28, 10],
      ["BELT-001", "Ремень ГРМ", "шт", "B-2", 1800, 3200, 5, 2],
      ["BAT-001", "Аккумулятор 60Ah", "шт", "C-1", 5200, 8500, 4, 2],
      ["DISC-001", "Тормозной диск", "шт", "A-4", 2200, 3800, 6, 2],
      ["COOL-001", "Антифриз 5 л", "шт", "C-2", 700, 1300, 1, 3],
    ];
    const parts = partSpec.map(([sku, name, unit, location, purchase, sale, stock, min], idx) => ({
      id: idx + 1, sku, name, unit, location,
      purchase_price: purchase, sale_price: sale,
      stock_qty: stock, reserved_qty: 0, min_qty: min,
      created_at: at(30), updated_at: at(30),
    }));

    const workSpec = [
      ["Замена колодок", 1000],
      ["Замена масла", 500],
      ["Диагностика подвески", 800],
      ["Шиномонтаж", 1500],
      ["Ремонт двигателя", 12000],
    ];
    const works = workSpec.map(([name, price], idx) => ({
      id: idx + 1, name, price, is_active: true, created_at: at(30),
    }));

    let nextItem = 1;
    let nextPayment = 1;
    const partById = (id) => parts.find((part) => part.id === id);
    const workById = (id) => works.find((work) => work.id === id);

    function item(kind, refId, qty) {
      const ref = kind === "part" ? partById(refId) : workById(refId);
      const price = kind === "part" ? ref.sale_price : ref.price;
      return {
        id: nextItem++, kind,
        part_id: kind === "part" ? refId : null,
        work_id: kind === "work" ? refId : null,
        name: ref.name, qty, unit_price: price, total: money(price * qty),
      };
    }
    function payment(amount, method, daysAgo, key) {
      return {
        id: nextPayment++, amount, method,
        idempotency_key: key, created_at: at(daysAgo, 12),
      };
    }
    function hist(from, to, daysAgo, comment = "") {
      return { from_status: from, to_status: to, comment, created_at: at(daysAgo, 11) };
    }

    function makeOrder(spec) {
      const order = {
        id: spec.id, number: spec.number, customer_name: spec.customer,
        customer_phone: spec.phone || "", status: spec.status, notes: spec.notes || "",
        total_parts: 0, total_works: 0, total: 0, paid: 0,
        created_at: at(spec.daysAgo), updated_at: at(spec.daysAgo),
        items: spec.items, payments: spec.payments || [],
        status_history: spec.history || [],
      };
      const partsSum = order.items.filter((row) => row.kind === "part")
        .reduce((sum, row) => sum + row.total, 0);
      const worksSum = order.items.filter((row) => row.kind === "work")
        .reduce((sum, row) => sum + row.total, 0);
      order.total_parts = money(partsSum);
      order.total_works = money(worksSum);
      order.total = money(partsSum + worksSum);
      order.paid = money(order.payments.reduce((sum, row) => sum + row.amount, 0));
      return order;
    }

    const orders = [
      makeOrder({
        id: 1, number: "ORD-4C8D7EC72A", customer: "Анна Смирнова",
        phone: "+7 900 111-22-33", status: "draft", daysAgo: 0,
        items: [item("part", 2, 1)],
        history: [],
      }),
      makeOrder({
        id: 2, number: "ORD-9F31D0A6B4", customer: "Олег Соколов",
        status: "draft", daysAgo: 0,
        items: [item("part", 4, 2), item("work", 2, 1)],
        history: [],
      }),
      makeOrder({
        id: 3, number: "ORD-4C18A6D0E2", customer: "Иван Петров",
        phone: "+7 900 000-00-00", status: "confirmed", daysAgo: 1,
        items: [item("part", 1, 2), item("work", 1, 1)],
        history: [hist("draft", "confirmed", 1)],
      }),
      makeOrder({
        id: 4, number: "ORD-2A7B9C41D0", customer: "Мария Лебедева",
        phone: "+7 921 555-10-20", status: "confirmed", daysAgo: 2,
        items: [item("part", 6, 1)],
        history: [hist("draft", "confirmed", 2)],
      }),
      makeOrder({
        id: 5, number: "ORD-6BE4F1C9A3", customer: "Сергей Козлов",
        status: "in_progress", daysAgo: 3,
        items: [item("part", 7, 2), item("work", 5, 1)],
        payments: [payment(10000, "cash", 1, "seed-advance-5")],
        history: [hist("draft", "confirmed", 3), hist("confirmed", "in_progress", 2)],
      }),
      makeOrder({
        id: 6, number: "ORD-0D5C7E3F92", customer: "Дмитрий Орлов",
        phone: "+7 915 222-33-44", status: "ready", daysAgo: 4,
        items: [item("part", 5, 1), item("work", 4, 1)],
        payments: [payment(4700, "card", 3, "seed-card-6")],
        history: [hist("draft", "confirmed", 4), hist("confirmed", "in_progress", 3),
          hist("in_progress", "ready", 2)],
      }),
      makeOrder({
        id: 7, number: "ORD-7A20B6C4E1", customer: "Елена Волкова",
        status: "paid", daysAgo: 5,
        items: [item("part", 1, 2), item("work", 1, 1)],
        payments: [payment(4000, "card", 4, "seed-card-7")],
        history: [hist("draft", "confirmed", 5), hist("confirmed", "in_progress", 4),
          hist("in_progress", "ready", 3), hist("ready", "paid", 2, "paid in full")],
      }),
      makeOrder({
        id: 8, number: "ORD-3E9F0B1D75", customer: "Павел Громов",
        phone: "+7 903 777-88-99", status: "paid", daysAgo: 7,
        items: [item("part", 3, 1), item("work", 2, 1)],
        payments: [payment(1400, "cash", 6, "seed-cash-8")],
        history: [hist("draft", "confirmed", 7), hist("confirmed", "in_progress", 6),
          hist("in_progress", "ready", 5), hist("ready", "paid", 4, "paid in full")],
      }),
      makeOrder({
        id: 9, number: "ORD-5C6D7E8F90", customer: "Наталья Киселёва",
        status: "paid", daysAgo: 10,
        items: [item("part", 6, 1), item("work", 3, 1)],
        payments: [payment(9300, "transfer", 9, "seed-transfer-9")],
        history: [hist("draft", "confirmed", 10), hist("confirmed", "in_progress", 9),
          hist("in_progress", "ready", 8), hist("ready", "paid", 7, "paid in full")],
      }),
      makeOrder({
        id: 10, number: "ORD-8B1A2C3D4E", customer: "Игорь Мельников",
        status: "paid", daysAgo: 12,
        items: [item("part", 7, 2), item("work", 4, 1)],
        payments: [payment(9100, "card", 11, "seed-card-10")],
        history: [hist("draft", "confirmed", 12), hist("confirmed", "in_progress", 11),
          hist("in_progress", "ready", 10), hist("ready", "paid", 9, "paid in full")],
      }),
      makeOrder({
        id: 11, number: "ORD-1F2E3D4C5B", customer: "Татьяна Белова",
        status: "paid", daysAgo: 14,
        items: [item("part", 8, 1)],
        payments: [payment(1300, "cash", 13, "seed-cash-11")],
        history: [hist("draft", "confirmed", 14), hist("confirmed", "in_progress", 13),
          hist("in_progress", "ready", 12), hist("ready", "paid", 12, "paid in full")],
      }),
      makeOrder({
        id: 12, number: "ORD-4D5E6F7A8B", customer: "Виктор Егоров",
        status: "cancelled", daysAgo: 6,
        items: [item("part", 2, 1)],
        history: [hist("draft", "cancelled", 6, "клиент отказался")],
      }),
    ];

    // резервы — по активным заказам (confirmed / in_progress)
    for (const order of orders) {
      if (!["confirmed", "in_progress"].includes(order.status)) continue;
      for (const row of order.items.filter((r) => r.kind === "part")) {
        const part = partById(row.part_id);
        part.reserved_qty = quantity(part.reserved_qty + row.qty);
      }
    }

    return {
      parts, works, orders,
      nextPart: parts.length + 1,
      nextWork: works.length + 1,
      nextOrder: orders.length + 1,
      nextItem,
      nextPayment,
    };
  }

  function save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (error) {
      return;
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.parts && parsed.works && parsed.orders) return parsed;
      }
    } catch (error) {
      return seed();
    }
    const data = seed();
    save(data);
    return data;
  }

  let db = load();

  const ok = (status, payload) => new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
  const fail = (status, detail, code) => ok(status, { detail, code });

  const findPart = (id) => db.parts.find((part) => part.id === Number(id));
  const findWork = (id) => db.works.find((work) => work.id === Number(id));
  const findOrder = (id) => db.orders.find((order) => order.id === Number(id));

  const decoratePart = (part) => ({ ...clone(part), available: money(part.stock_qty - part.reserved_qty) });
  const decorateOrder = (order) => ({ ...clone(order), balance: money(order.total - order.paid) });

  function recalc(order) {
    const parts = order.items.filter((item) => item.kind === "part").reduce((sum, item) => sum + item.total, 0);
    const works = order.items.filter((item) => item.kind === "work").reduce((sum, item) => sum + item.total, 0);
    order.total_parts = money(parts);
    order.total_works = money(works);
    order.total = money(parts + works);
  }

  function addHistory(order, fromStatus, toStatus, comment = "") {
    order.status_history.push({
      from_status: fromStatus,
      to_status: toStatus,
      comment,
      created_at: now(),
    });
  }

  function parseBody(init) {
    if (!init.body) return null;
    if (init.body instanceof URLSearchParams) return Object.fromEntries(init.body.entries());
    if (init.body instanceof FormData) return Object.fromEntries(init.body.entries());
    if (typeof init.body !== "string") return init.body;
    const headers = init.headers instanceof Headers ? init.headers : new Headers(init.headers || {});
    const type = headers.get("content-type") || "";
    if (type.includes("application/x-www-form-urlencoded")) {
      return Object.fromEntries(new URLSearchParams(init.body));
    }
    try {
      return JSON.parse(init.body);
    } catch (error) {
      return null;
    }
  }

  function handle(path, method, body, params) {
    const parts = path.split("/").filter(Boolean);

    if (parts[0] === "auth" && parts[1] === "login" && method === "POST") {
      if (body?.username === "admin@demo.local" && body?.password === "secret123") {
        return ok(200, { access_token: "demo-token", token_type: "bearer" });
      }
      return fail(401, "Invalid email or password", "unauthorized");
    }

    if (parts[0] === "auth" && parts[1] === "me") {
      return ok(200, {
        id: 1, email: "admin@demo.local", role: "admin", is_active: true, created_at: seedCreated,
      });
    }

    if (parts[0] === "parts" && parts.length === 1 && method === "GET") {
      const query = (params.get("query") || "").toLowerCase();
      const limit = Math.max(1, Math.min(100, Number(params.get("limit") || 100)));
      const offset = Math.max(0, Number(params.get("offset") || 0));
      const filtered = db.parts.filter((part) =>
        !query || part.sku.toLowerCase().includes(query) || part.name.toLowerCase().includes(query));
      return ok(200, {
        items: filtered.slice(offset, offset + limit).map(decoratePart),
        total: filtered.length,
        limit,
        offset,
      });
    }

    if (parts[0] === "parts" && parts.length === 1 && method === "POST") {
      if (!body?.sku || !body?.name || body.sku.length < 2 || body.name.length < 2) {
        return fail(422, "sku and name are required", "validation_error");
      }
      if (db.parts.some((part) => part.sku === body.sku)) {
        return fail(409, "SKU already exists", "sku_exists");
      }
      const part = {
        id: db.nextPart++,
        sku: body.sku.trim(),
        name: body.name.trim(),
        unit: body.unit || "шт",
        purchase_price: money(body.purchase_price),
        sale_price: money(body.sale_price),
        stock_qty: quantity(body.stock_qty),
        reserved_qty: 0,
        min_qty: quantity(body.min_qty),
        location: body.location || "",
        created_at: now(),
        updated_at: now(),
      };
      db.parts.push(part);
      save(db);
      return ok(201, decoratePart(part));
    }

    if (parts[0] === "parts" && parts[1] === "low-stock" && method === "GET") {
      return ok(200, db.parts
        .filter((part) => part.stock_qty - part.reserved_qty <= part.min_qty)
        .map(decoratePart));
    }

    if (parts[0] === "parts" && parts.length === 2 && method === "GET") {
      const part = findPart(parts[1]);
      return part ? ok(200, decoratePart(part)) : fail(404, "Part not found", "not_found");
    }

    if (parts[0] === "parts" && parts[2] === "receipt" && method === "POST") {
      const part = findPart(parts[1]);
      if (!part) return fail(404, "Part not found", "not_found");
      part.stock_qty = quantity(part.stock_qty + quantity(body.qty));
      part.updated_at = now();
      save(db);
      return ok(200, decoratePart(part));
    }

    if (parts[0] === "parts" && parts[2] === "adjust" && method === "POST") {
      const part = findPart(parts[1]);
      if (!part) return fail(404, "Part not found", "not_found");
      const nextQty = quantity(body.qty);
      if (nextQty < part.reserved_qty) {
        return fail(409, "Stock cannot be below reserved quantity", "reserved_conflict");
      }
      part.stock_qty = nextQty;
      part.updated_at = now();
      save(db);
      return ok(200, decoratePart(part));
    }

    if (parts[0] === "works" && parts.length === 1 && method === "GET") {
      return ok(200, db.works);
    }

    if (parts[0] === "works" && parts.length === 1 && method === "POST") {
      if (!body?.name || body.name.length < 2) {
        return fail(422, "name is required", "validation_error");
      }
      const work = {
        id: db.nextWork++,
        name: body.name.trim(),
        price: money(body.price),
        is_active: true,
        created_at: now(),
      };
      db.works.push(work);
      save(db);
      return ok(201, work);
    }

    if (parts[0] === "orders" && parts.length === 1 && method === "GET") {
      const status = params.get("status");
      const limit = Math.max(1, Math.min(100, Number(params.get("limit") || 100)));
      const offset = Math.max(0, Number(params.get("offset") || 0));
      const filtered = db.orders.filter((order) => !status || order.status === status);
      return ok(200, {
        items: filtered.slice(offset, offset + limit).map(decorateOrder),
        total: filtered.length,
        limit,
        offset,
      });
    }

    if (parts[0] === "orders" && parts.length === 1 && method === "POST") {
      const order = {
        id: db.nextOrder++,
        number: `ORD-${Math.random().toString(16).slice(2, 12).toUpperCase()}`,
        customer_name: body?.customer_name || "",
        customer_phone: body?.customer_phone || "",
        status: "draft",
        notes: body?.notes || "",
        total_parts: 0,
        total_works: 0,
        total: 0,
        paid: 0,
        created_at: now(),
        updated_at: now(),
        items: [],
        payments: [],
        status_history: [],
      };
      db.orders.push(order);
      save(db);
      return ok(201, decorateOrder(order));
    }

    if (parts[0] === "orders" && parts.length === 2 && method === "GET") {
      const order = findOrder(parts[1]);
      return order ? ok(200, decorateOrder(order)) : fail(404, "Order not found", "not_found");
    }

    if (parts[0] === "orders" && parts[2] === "items" && parts.length === 3 && method === "POST") {
      const order = findOrder(parts[1]);
      if (!order) return fail(404, "Order not found", "not_found");
      if (["paid", "cancelled"].includes(order.status)) {
        return fail(409, "Items cannot be changed in this status", "items_locked");
      }
      if (order.status === "ready" && body?.kind === "part") {
        return fail(409, "Parts are already issued; add only work", "items_locked");
      }
      const amount = quantity(body?.qty);
      let item;
      if (body?.kind === "part") {
        const part = findPart(body.part_id);
        if (!part) return fail(404, "Part not found", "not_found");
        if (["confirmed", "in_progress"].includes(order.status) &&
            money(part.stock_qty - part.reserved_qty) < amount) {
          return fail(409, "Not enough available stock", "insufficient_stock");
        }
        const unitPrice = body.unit_price != null ? money(body.unit_price) : money(part.sale_price);
        item = {
          id: db.nextItem++, kind: "part", part_id: part.id, work_id: null,
          name: part.name, qty: amount, unit_price: unitPrice, total: money(unitPrice * amount),
        };
        if (["confirmed", "in_progress"].includes(order.status)) {
          part.reserved_qty = quantity(part.reserved_qty + amount);
        }
      } else {
        const work = findWork(body?.work_id);
        if (!work) return fail(404, "Work not found", "not_found");
        const unitPrice = body.unit_price != null ? money(body.unit_price) : money(work.price);
        item = {
          id: db.nextItem++, kind: "work", part_id: null, work_id: work.id,
          name: work.name, qty: amount, unit_price: unitPrice, total: money(unitPrice * amount),
        };
      }
      order.items.push(item);
      recalc(order);
      order.updated_at = now();
      save(db);
      return ok(200, decorateOrder(order));
    }

    if (parts[0] === "orders" && parts[2] === "items" && parts.length === 4 && method === "DELETE") {
      const order = findOrder(parts[1]);
      if (!order) return fail(404, "Order not found", "not_found");
      if (order.status !== "draft") {
        return fail(409, "Items can be changed only in draft", "items_locked");
      }
      order.items = order.items.filter((item) => item.id !== Number(parts[3]));
      recalc(order);
      order.updated_at = now();
      save(db);
      return ok(200, decorateOrder(order));
    }

    if (parts[0] === "orders" && parts[2] === "status" && method === "POST") {
      const order = findOrder(parts[1]);
      if (!order) return fail(404, "Order not found", "not_found");
      const target = body?.status;
      const previous = order.status;
      if (target === previous) return ok(200, decorateOrder(order));
      if (target === "cancelled" && previous === "paid") {
        return fail(409, "Paid order cannot be cancelled", "paid_order");
      }
      const allowed = {
        draft: ["confirmed", "cancelled"],
        confirmed: ["in_progress", "cancelled"],
        in_progress: ["ready", "cancelled"],
        ready: ["paid", "cancelled"],
        paid: [],
        cancelled: [],
      };
      if (!allowed[previous].includes(target)) {
        return fail(409, `Cannot change status ${previous} -> ${target}`, "invalid_transition");
      }
      if (target === "confirmed") {
        if (!order.items.length) return fail(400, "Order has no items", "empty_order");
        for (const item of order.items.filter((row) => row.kind === "part")) {
          const part = findPart(item.part_id);
          if (money(part.stock_qty - part.reserved_qty) < item.qty) {
            return fail(409, `Not enough available stock for ${part.sku}`, "insufficient_stock");
          }
        }
        for (const item of order.items.filter((row) => row.kind === "part")) {
          const part = findPart(item.part_id);
          part.reserved_qty = quantity(part.reserved_qty + item.qty);
        }
        order.status = "confirmed";
      } else if (target === "ready") {
        for (const item of order.items.filter((row) => row.kind === "part")) {
          const part = findPart(item.part_id);
          if (part.reserved_qty < item.qty) {
            return fail(409, "Reserved quantity is less than order quantity", "reservation_mismatch");
          }
          part.reserved_qty = quantity(part.reserved_qty - item.qty);
          part.stock_qty = quantity(part.stock_qty - item.qty);
        }
        order.status = "ready";
      } else if (target === "cancelled") {
        if (order.paid > 0) return fail(409, "Refund required before cancellation", "refund_required");
        if (["confirmed", "in_progress"].includes(previous)) {
          for (const item of order.items.filter((row) => row.kind === "part")) {
            const part = findPart(item.part_id);
            part.reserved_qty = quantity(part.reserved_qty - item.qty);
          }
        } else if (previous === "ready") {
          for (const item of order.items.filter((row) => row.kind === "part")) {
            const part = findPart(item.part_id);
            part.stock_qty = quantity(part.stock_qty + item.qty);
          }
        }
        order.status = "cancelled";
      } else if (target === "paid") {
        if (order.paid < order.total) return fail(409, "Order is not fully paid", "not_paid");
        order.status = "paid";
      } else {
        order.status = target;
      }
      addHistory(order, previous, order.status, body?.comment || "");
      order.updated_at = now();
      save(db);
      return ok(200, decorateOrder(order));
    }

    if (parts[0] === "orders" && parts[2] === "payments" && method === "POST") {
      const order = findOrder(parts[1]);
      if (!order) return fail(404, "Order not found", "not_found");
      const key = body?.idempotency_key;
      if (key) {
        const existing = order.payments.find((payment) => payment.idempotency_key === key);
        if (existing) return ok(200, decorateOrder(order));
      }
      if (!["confirmed", "in_progress", "ready"].includes(order.status)) {
        return fail(409, "Payment is not allowed in this status", "payment_not_allowed");
      }
      const method = body?.method || "cash";
      if (!["cash", "card", "transfer"].includes(method)) {
        return fail(422, "method must be cash, card or transfer", "validation_error");
      }
      const amount = money(body?.amount);
      if (amount <= 0) return fail(422, "amount must be positive", "validation_error");
      if (money(order.paid + amount) > order.total) {
        return fail(400, "Payment exceeds order total", "overpayment");
      }
      order.payments.push({
        id: db.nextPayment++, amount, method,
        idempotency_key: key || null, created_at: now(),
      });
      order.paid = money(order.paid + amount);
      if (order.status === "ready" && order.paid >= order.total) {
        addHistory(order, "ready", "paid", "paid in full");
        order.status = "paid";
      }
      order.updated_at = now();
      save(db);
      return ok(200, decorateOrder(order));
    }

    if (parts[0] === "reports" && parts[1] === "revenue" && method === "GET") {
      const days = Math.max(1, Math.min(90, Number(params.get("days") || 14)));
      const dayKey = (value) => new Date(value).toISOString().slice(0, 10);
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const dayList = [];
      for (let offset = days - 1; offset >= 0; offset -= 1) {
        const d = new Date(today.getTime() - offset * 86400000);
        dayList.push(d.toISOString().slice(0, 10));
      }
      const startKey = dayList[0];
      const methods = ["cash", "card", "transfer"];
      const byMethod = { cash: 0, card: 0, transfer: 0 };
      const dailyMap = new Map(dayList.map((key) => [key, { cash: 0, card: 0, transfer: 0 }]));
      let paymentsCount = 0;
      for (const order of db.orders) {
        for (const pay of order.payments || []) {
          const key = dayKey(pay.created_at);
          if (key < startKey || !dailyMap.has(key)) continue;
          paymentsCount += 1;
          const bucket = methods.includes(pay.method) ? pay.method : "cash";
          byMethod[bucket] = money(byMethod[bucket] + pay.amount);
          dailyMap.get(key)[bucket] = money(dailyMap.get(key)[bucket] + pay.amount);
        }
      }
      const daily = dayList.map((key) => {
        const row = dailyMap.get(key);
        return { date: key, ...row, total: money(row.cash + row.card + row.transfer) };
      });
      const totalRevenue = money(byMethod.cash + byMethod.card + byMethod.transfer);
      const paidOrdersCount = db.orders.filter((order) => order.status === "paid").length;
      const outstanding = db.orders
        .filter((order) => !["paid", "cancelled"].includes(order.status))
        .reduce((sum, order) => sum + (order.total - order.paid), 0);
      return ok(200, {
        total_revenue: totalRevenue,
        payments_count: paymentsCount,
        average_payment: money(paymentsCount ? totalRevenue / paymentsCount : 0),
        paid_orders_count: paidOrdersCount,
        outstanding: money(outstanding),
        by_method: byMethod,
        daily,
      });
    }

    if (parts[0] === "reports" && parts[1] === "stock" && method === "GET") {
      const stockValue = db.parts.reduce((sum, part) => sum + part.stock_qty * part.purchase_price, 0);
      const reservedValue = db.parts.reduce((sum, part) => sum + part.reserved_qty * part.purchase_price, 0);
      const low = db.parts.filter((part) => part.stock_qty - part.reserved_qty <= part.min_qty).length;
      return ok(200, {
        parts_count: db.parts.length,
        stock_value: money(stockValue),
        reserved_value: money(reservedValue),
        low_stock_count: low,
      });
    }

    return fail(404, `Demo route not found: ${method} ${path}`, "not_found");
  }

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const marker = "/demo-api";
    const index = url.pathname.indexOf(marker);
    if (index === -1) return realFetch(input, init);
    const path = url.pathname.slice(index + marker.length);
    try {
      return handle(path, (init.method || "GET").toUpperCase(), parseBody(init), url.searchParams);
    } catch (error) {
      return fail(500, String(error), "demo_error");
    }
  };

  document.addEventListener("click", (event) => {
    if (event.target.id !== "demo-reset") return;
    try {
      localStorage.removeItem(KEY);
    } catch (error) {
      return;
    }
    location.reload();
  });
})();
