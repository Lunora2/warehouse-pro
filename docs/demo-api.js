(() => {
  const KEY = "warehouse_demo_v1";
  const realFetch = window.fetch.bind(window);
  const now = () => new Date().toISOString();
  const money = (value) => Math.round(Number(value || 0) * 100) / 100;
  const quantity = (value) => Math.round(Number(value || 0) * 1000) / 1000;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const seedCreated = "2026-12-13T18:16:00";

  function seed() {
    return {
      parts: [
        {
          id: 1, sku: "BRAKE-001", name: "Колодка тормозная", unit: "шт",
          purchase_price: 800, sale_price: 1500, stock_qty: 8, reserved_qty: 2,
          min_qty: 3, location: "A-1", created_at: seedCreated, updated_at: seedCreated,
        },
        {
          id: 2, sku: "OIL-001", name: "Фильтр масляный", unit: "шт",
          purchase_price: 300, sale_price: 600, stock_qty: 2, reserved_qty: 0,
          min_qty: 5, location: "A-2", created_at: seedCreated, updated_at: seedCreated,
        },
      ],
      works: [
        { id: 1, name: "Замена колодок", price: 1000, is_active: true, created_at: seedCreated },
      ],
      orders: [
        {
          id: 1, number: "ORD-4C8D7EC72A", customer_name: "Иван Петров",
          customer_phone: "+7 900 000-00-00", status: "confirmed", notes: "",
          total_parts: 3000, total_works: 1000, total: 4000, paid: 0,
          created_at: seedCreated, updated_at: seedCreated,
          items: [
            { id: 1, kind: "part", part_id: 1, work_id: null, name: "Колодка тормозная", qty: 2, unit_price: 1500, total: 3000 },
            { id: 2, kind: "work", part_id: null, work_id: 1, name: "Замена колодок", qty: 1, unit_price: 1000, total: 1000 },
          ],
          payments: [],
          status_history: [
            { from_status: "draft", to_status: "confirmed", comment: "", created_at: seedCreated },
          ],
        },
        {
          id: 2, number: "ORD-7D25CAE419", customer_name: "Анна Смирнова",
          customer_phone: "", status: "draft", notes: "",
          total_parts: 600, total_works: 0, total: 600, paid: 0,
          created_at: seedCreated, updated_at: seedCreated,
          items: [
            { id: 3, kind: "part", part_id: 2, work_id: null, name: "Фильтр масляный", qty: 1, unit_price: 600, total: 600 },
          ],
          payments: [],
          status_history: [],
        },
        {
          id: 3, number: "ORD-4BFD3D2246", customer_name: "Сергей Козлов",
          customer_phone: "", status: "paid", notes: "",
          total_parts: 3000, total_works: 1000, total: 4000, paid: 4000,
          created_at: seedCreated, updated_at: seedCreated,
          items: [
            { id: 4, kind: "part", part_id: 1, work_id: null, name: "Колодка тормозная", qty: 2, unit_price: 1500, total: 3000 },
            { id: 5, kind: "work", part_id: null, work_id: 1, name: "Замена колодок", qty: 1, unit_price: 1000, total: 1000 },
          ],
          payments: [
            { id: 1, amount: 4000, method: "card", idempotency_key: "seed-paid", created_at: seedCreated },
          ],
          status_history: [
            { from_status: "draft", to_status: "confirmed", comment: "", created_at: seedCreated },
            { from_status: "confirmed", to_status: "in_progress", comment: "", created_at: seedCreated },
            { from_status: "in_progress", to_status: "ready", comment: "", created_at: seedCreated },
            { from_status: "ready", to_status: "paid", comment: "paid in full", created_at: seedCreated },
          ],
        },
      ],
      nextPart: 3,
      nextWork: 2,
      nextOrder: 4,
      nextItem: 6,
      nextPayment: 2,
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
      const amount = money(body?.amount);
      if (amount <= 0) return fail(422, "amount must be positive", "validation_error");
      if (money(order.paid + amount) > order.total) {
        return fail(400, "Payment exceeds order total", "overpayment");
      }
      order.payments.push({
        id: db.nextPayment++, amount, method: body?.method || "cash",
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
