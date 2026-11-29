import * as SQLite from "expo-sqlite";

export const db = SQLite.openDatabaseSync("makhzani.db");

export type ProductInput = {
  id?: number;
  name: string;
  price: number;
  cost: number;
  quantity: number;
  unit: string;
  category: string;
  min_quantity: number;
  barcodes: string[];
  offer_quantity: number;
  offer_price: number;
  variant_name?: string;
  shared_barcode?: string;
  supplier?: string;
  image_uri?: string;
};

export type CartLineInput = { product_id: number; quantity: number };

export type SaleItemRecord = {
  id: number;
  product_id: number;
  name: string;
  quantity: number;
  returned_quantity: number;
  unit_price: number;
  cost_price: number;
  line_total: number;
};

function ensureColumn(table: string, column: string, definition: string) {
  const columns = db.getAllSync<{ name: string }>("PRAGMA table_info(" + table + ")");
  if (!columns.some((item) => item.name === column)) {
    db.execSync("ALTER TABLE " + table + " ADD COLUMN " + column + " " + definition);
  }
}

export function initializeDatabase() {
  db.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.execSync(
    "CREATE TABLE IF NOT EXISTS products (" +
      "id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, barcode TEXT, " +
      "price REAL NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, quantity REAL NOT NULL DEFAULT 0, " +
      "created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, unit TEXT NOT NULL DEFAULT 'piece', " +
      "category TEXT NOT NULL DEFAULT '', min_quantity REAL NOT NULL DEFAULT 0, " +
      "offer_quantity REAL NOT NULL DEFAULT 0, offer_price REAL NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS barcodes (barcode TEXT PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS sales (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, " +
      "total REAL NOT NULL DEFAULT 0, invoice_number TEXT, returned_total REAL NOT NULL DEFAULT 0, " +
      "profit REAL NOT NULL DEFAULT 0, payment_method TEXT NOT NULL DEFAULT 'cash', cart_name TEXT NOT NULL DEFAULT 'السلة 1');"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS sale_items (id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL REFERENCES sales(id), " +
      "product_id INTEGER NOT NULL REFERENCES products(id), quantity REAL NOT NULL, unit_price REAL NOT NULL, " +
      "cost_price REAL NOT NULL DEFAULT 0, line_total REAL NOT NULL DEFAULT 0, returned_quantity REAL NOT NULL DEFAULT 0);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS returns (id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER, " +
      "created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, total REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS return_items (id INTEGER PRIMARY KEY AUTOINCREMENT, return_id INTEGER NOT NULL REFERENCES returns(id), " +
      "sale_item_id INTEGER NOT NULL REFERENCES sale_items(id), product_id INTEGER NOT NULL REFERENCES products(id), " +
      "quantity REAL NOT NULL, unit_price REAL NOT NULL, cost_price REAL NOT NULL);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, " +
      "amount REAL NOT NULL, note TEXT, category TEXT NOT NULL DEFAULT 'عام');"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, " +
      "total REAL NOT NULL DEFAULT 0, supplier TEXT NOT NULL DEFAULT '');"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS purchase_items (id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_id INTEGER NOT NULL REFERENCES purchases(id), " +
      "product_id INTEGER NOT NULL REFERENCES products(id), quantity REAL NOT NULL, unit_cost REAL NOT NULL, line_total REAL NOT NULL);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);"
  );

  // Additive migrations preserve the product test record and all existing local data.
  ensureColumn("products", "unit", "TEXT NOT NULL DEFAULT 'piece'");
  ensureColumn("products", "category", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "min_quantity", "REAL NOT NULL DEFAULT 0");
  ensureColumn("products", "offer_quantity", "REAL NOT NULL DEFAULT 0");
  ensureColumn("products", "offer_price", "REAL NOT NULL DEFAULT 0");
  ensureColumn("products", "is_active", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("sales", "discount", "REAL NOT NULL DEFAULT 0");
  ensureColumn("sales", "invoice_number", "TEXT");
  ensureColumn("sales", "returned_total", "REAL NOT NULL DEFAULT 0");
  ensureColumn("sales", "profit", "REAL NOT NULL DEFAULT 0");
  ensureColumn("sales", "payment_method", "TEXT NOT NULL DEFAULT 'cash'");
  ensureColumn("sales", "cart_name", "TEXT NOT NULL DEFAULT 'السلة 1'");
  ensureColumn("sale_items", "line_total", "REAL NOT NULL DEFAULT 0");
  ensureColumn("sale_items", "returned_quantity", "REAL NOT NULL DEFAULT 0");
  ensureColumn("returns", "note", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("expenses", "category", "TEXT NOT NULL DEFAULT 'عام'");
  ensureColumn("purchases", "supplier", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "external_id", "TEXT");
  ensureColumn("products", "variant_name", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "shared_barcode", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "supplier", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "image_uri", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("sales", "external_id", "TEXT");
  ensureColumn("sales", "employee_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("sales", "employee_name", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("sale_items", "external_id", "TEXT");
  ensureColumn("purchases", "external_id", "TEXT");
  ensureColumn("purchases", "employee_name", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("purchase_items", "external_id", "TEXT");
  ensureColumn("returns", "external_id", "TEXT");
  ensureColumn("returns", "employee_name", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("return_items", "external_id", "TEXT");
  ensureColumn("expenses", "external_id", "TEXT");
  ensureColumn("expenses", "employee_name", "TEXT NOT NULL DEFAULT ''");

  db.execSync(
    "UPDATE sale_items SET line_total = quantity * unit_price WHERE line_total = 0 AND quantity > 0;"
  );
  db.execSync(
    "UPDATE sales SET invoice_number = 'INV-' || id WHERE invoice_number IS NULL OR invoice_number = '';"
  );
  db.execSync(
    "INSERT OR IGNORE INTO barcodes(barcode, product_id) SELECT barcode, id FROM products WHERE barcode IS NOT NULL AND barcode <> '';"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS employees (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, pin TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'employee', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS inventory_counts (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, employee_name TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '');"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS inventory_count_items (id INTEGER PRIMARY KEY AUTOINCREMENT, count_id TEXT NOT NULL REFERENCES inventory_counts(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id), product_name TEXT NOT NULL, old_quantity REAL NOT NULL, counted_quantity REAL NOT NULL, difference REAL NOT NULL);"
  );
  db.execSync(
    "CREATE TABLE IF NOT EXISTS audit_log (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, employee_name TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, details TEXT NOT NULL DEFAULT '');"
  );
  const owner = db.getFirstSync<{ id: string }>("SELECT id FROM employees WHERE role='owner' AND active=1 LIMIT 1");
  if (!owner) {
    const anyEmployee = db.getFirstSync<{ id: string }>("SELECT id FROM employees LIMIT 1");
    if (!anyEmployee) {
      db.runSync("INSERT INTO employees(id,name,username,pin,role,active) VALUES('owner-default','المالك','owner','1234','owner',1)");
    }
  }
  db.execSync("CREATE INDEX IF NOT EXISTS idx_inventory_count_date ON inventory_counts(created_at);");
  db.execSync("CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_log(created_at);");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_products_external_id ON products(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_external_id ON sales(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_sale_items_external_id ON sale_items(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_external_id ON purchases(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_items_external_id ON purchase_items(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_external_id ON returns(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_return_items_external_id ON return_items(external_id) WHERE external_id IS NOT NULL;");
  db.execSync("CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_external_id ON expenses(external_id) WHERE external_id IS NOT NULL;");

  db.execSync("CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);");
  db.execSync("CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);");
  db.execSync("CREATE INDEX IF NOT EXISTS idx_barcodes_product ON barcodes(product_id);");
}

export function getProducts() {
  return db.getAllSync<any>(
    "SELECT p.*, COALESCE((SELECT GROUP_CONCAT(b.barcode, ', ') FROM barcodes b WHERE b.product_id=p.id), p.barcode, '') AS barcodes_text " +
      "FROM products p WHERE p.is_active=1 ORDER BY p.name COLLATE NOCASE"
  );
}

export function searchProducts(query: string) {
  const term = "%" + query.trim() + "%";
  return db.getAllSync<any>(
    "SELECT DISTINCT p.*, COALESCE((SELECT GROUP_CONCAT(b.barcode, ', ') FROM barcodes b WHERE b.product_id=p.id), p.barcode, '') AS barcodes_text " +
      "FROM products p LEFT JOIN barcodes b ON b.product_id=p.id " +
      "WHERE p.is_active=1 AND (p.name LIKE ? OR p.category LIKE ? OR p.barcode LIKE ? OR b.barcode LIKE ? OR p.shared_barcode LIKE ? OR p.variant_name LIKE ?) " +
      "ORDER BY p.name COLLATE NOCASE LIMIT 150",
    [term, term, term, term, term, term]
  );
}

export function saveProduct(input: ProductInput) {
  const name = input.name.trim();
  if (!name) throw new Error("أدخل اسم المنتج");
  if (!Number.isFinite(input.price) || input.price < 0 || input.cost < 0 || input.quantity < 0) {
    throw new Error("تحقق من السعر والكمية");
  }
  const codes = Array.from(new Set(input.barcodes.map((value) => value.trim()).filter(Boolean)));
  let productId = input.id || 0;
  db.withTransactionSync(() => {
    if (productId) {
      db.runSync(
        "UPDATE products SET name=?,price=?,cost=?,quantity=?,unit=?,category=?,min_quantity=?,offer_quantity=?,offer_price=?,barcode=?,variant_name=?,shared_barcode=?,supplier=?,image_uri=? WHERE id=?",
        [name, input.price, input.cost, input.quantity, input.unit, input.category, input.min_quantity, input.offer_quantity, input.offer_price, codes[0] || null, input.variant_name || "", input.shared_barcode || "", input.supplier || "", input.image_uri || "", productId]
      );
      db.runSync("DELETE FROM barcodes WHERE product_id=?", [productId]);
    } else {
      const result = db.runSync(
        "INSERT INTO products(name,price,cost,quantity,unit,category,min_quantity,offer_quantity,offer_price,barcode,variant_name,shared_barcode,supplier,image_uri) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [name, input.price, input.cost, input.quantity, input.unit, input.category, input.min_quantity, input.offer_quantity, input.offer_price, codes[0] || null, input.variant_name || "", input.shared_barcode || "", input.supplier || "", input.image_uri || ""]
      );
      productId = Number(result.lastInsertRowId);
    }
    for (const code of codes) {
      const existing = db.getFirstSync<{ product_id: number }>("SELECT product_id FROM barcodes WHERE barcode=?", [code]);
      if (existing && existing.product_id !== productId) {
        throw new Error("الباركود " + code + " مرتبط بمنتج آخر");
      }
      db.runSync("INSERT OR REPLACE INTO barcodes(barcode,product_id) VALUES(?,?)", [code, productId]);
    }
    writeAudit(getCurrentEmployee()?.name || "النظام", input.id ? "تعديل منتج" : "إضافة منتج", name);
  });
  return productId;
}

export function removeProduct(id: number) {
  const product = db.getFirstSync<any>("SELECT name FROM products WHERE id=? AND is_active=1", [id]);
  if (!product) throw new Error("المنتج غير موجود");
  const usedInSales = db.getFirstSync<any>("SELECT id FROM sale_items WHERE product_id=? LIMIT 1", [id]);
  const usedInPurchases = db.getFirstSync<any>("SELECT id FROM purchase_items WHERE product_id=? LIMIT 1", [id]);
  if (usedInSales || usedInPurchases) {
    throw new Error("لا يمكن حذف منتج مرتبط بفواتير أو مشتريات سابقة. اتركه في القائمة أو أوقف بيعه لاحقاً.");
  }
  db.runSync("UPDATE products SET is_active=0 WHERE id=?", [id]);
  writeAudit(getCurrentEmployee()?.name || "النظام", "حذف منتج", product.name);
}

export function generateInternalBarcode() {
  const row = db.getFirstSync<{ max_code: number | null }>(
    "SELECT MAX(CAST(SUBSTR(barcode, 2, 11) AS INTEGER)) AS max_code FROM barcodes WHERE barcode LIKE '2%'"
  );
  const serial = Math.max(1, Number(row?.max_code || 0) + 1);
  const base = "2" + String(serial).padStart(11, "0").slice(-11);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return base + String(check);
}

function lineTotal(product: any, quantity: number) {
  const offerQty = Number(product.offer_quantity || 0);
  const offerPrice = Number(product.offer_price || 0);
  if (offerQty > 0 && offerPrice > 0 && quantity >= offerQty) {
    const bundles = Math.floor(quantity / offerQty);
    const rest = quantity - bundles * offerQty;
    return bundles * offerPrice + rest * Number(product.price);
  }
  return quantity * Number(product.price);
}

export function createSale(items: CartLineInput[], paymentMethod: string, cartName: string, discountAmount = 0) {
  if (!items.length) throw new Error("السلة فارغة");
  let saleId = 0;
  db.withTransactionSync(() => {
    const lines: any[] = [];
    let subtotal = 0;
    let totalCost = 0;
    for (const input of items) {
      const quantity = Number(input.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("كمية البيع غير صحيحة");
      const product = db.getFirstSync<any>("SELECT * FROM products WHERE id=? AND is_active=1", [input.product_id]);
      if (!product) throw new Error("أحد المنتجات غير موجود");
      if (Number(product.quantity) < quantity) throw new Error("الكمية غير كافية للمنتج: " + product.name);
      const amount = lineTotal(product, quantity);
      const cost = Number(product.cost || 0) * quantity;
      subtotal += amount;
      totalCost += cost;
      lines.push({ product, quantity, amount, cost });
    }
    const discount = Number(discountAmount || 0);
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal + 0.000001) {
      throw new Error("قيمة الخصم أكبر من إجمالي الفاتورة أو غير صحيحة");
    }
    const total = Math.max(0, subtotal - discount);
    let allocatedDiscount = 0;
    let profit = 0;
    const finalLines = lines.map((item, index) => {
      const share = index === lines.length - 1
        ? discount - allocatedDiscount
        : subtotal > 0 ? discount * item.amount / subtotal : 0;
      allocatedDiscount += share;
      const finalAmount = Math.max(0, item.amount - share);
      profit += finalAmount - item.cost;
      return { ...item, finalAmount };
    });
    const sale = db.runSync(
      "INSERT INTO sales(total,discount,profit,payment_method,cart_name,employee_id,employee_name) VALUES(?,?,?,?,?,?,?)",
      [total, discount, profit, paymentMethod, cartName, getCurrentEmployee()?.id || "", getCurrentEmployee()?.name || "النظام"]
    );
    saleId = Number(sale.lastInsertRowId);
    const invoice = "MZ-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + String(saleId).padStart(5, "0");
    db.runSync("UPDATE sales SET invoice_number=? WHERE id=?", [invoice, saleId]);
    for (const item of finalLines) {
      db.runSync(
        "INSERT INTO sale_items(sale_id,product_id,quantity,unit_price,cost_price,line_total) VALUES(?,?,?,?,?,?)",
        [saleId, item.product.id, item.quantity, Number(item.product.price), Number(item.product.cost || 0), item.finalAmount]
      );
      db.runSync("UPDATE products SET quantity=quantity-? WHERE id=?", [item.quantity, item.product.id]);
    }
    writeAudit(getCurrentEmployee()?.name || "النظام", "إتمام بيع", "فاتورة " + invoice + " · " + total + " · خصم " + discount);
  });
  return saleId;
}

export function getSales(limit = 100) {
  return db.getAllSync<any>(
    "SELECT s.*, (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id=s.id) AS item_count FROM sales s ORDER BY s.id DESC LIMIT ?",
    [limit]
  );
}

export function getSaleDetails(saleId: number): SaleItemRecord[] {
  return db.getAllSync<SaleItemRecord>(
    "SELECT si.id,si.product_id,p.name,si.quantity,si.returned_quantity,si.unit_price,si.cost_price,si.line_total " +
      "FROM sale_items si JOIN products p ON p.id=si.product_id WHERE si.sale_id=? ORDER BY si.id",
    [saleId]
  );
}

export function createReturn(saleId: number, entries: { sale_item_id: number; quantity: number }[], note = "") {
  const selected = entries.filter((entry) => Number(entry.quantity) > 0);
  if (!selected.length) throw new Error("أدخل كمية الإرجاع");
  let returnId = 0;
  db.withTransactionSync(() => {
    const checked: any[] = [];
    let total = 0;
    for (const entry of selected) {
      const item = db.getFirstSync<any>(
        "SELECT si.*,p.name FROM sale_items si JOIN products p ON p.id=si.product_id WHERE si.id=? AND si.sale_id=?",
        [entry.sale_item_id, saleId]
      );
      if (!item) throw new Error("الصنف غير موجود في الفاتورة");
      const remaining = Number(item.quantity) - Number(item.returned_quantity);
      if (entry.quantity > remaining + 0.000001) throw new Error("كمية الإرجاع أكبر من الكمية المباعة: " + item.name);
      const effectivePrice = Number(item.line_total) / Number(item.quantity);
      total += effectivePrice * entry.quantity;
      checked.push({ item, quantity: entry.quantity, effectivePrice });
    }
    const ret = db.runSync("INSERT INTO returns(sale_id,total,note,employee_name) VALUES(?,?,?,?)", [saleId, total, note, getCurrentEmployee()?.name || "النظام"]);
    returnId = Number(ret.lastInsertRowId);
    for (const item of checked) {
      db.runSync(
        "INSERT INTO return_items(return_id,sale_item_id,product_id,quantity,unit_price,cost_price) VALUES(?,?,?,?,?,?)",
        [returnId, item.item.id, item.item.product_id, item.quantity, item.effectivePrice, item.item.cost_price]
      );
      db.runSync("UPDATE sale_items SET returned_quantity=returned_quantity+? WHERE id=?", [item.quantity, item.item.id]);
      db.runSync("UPDATE products SET quantity=quantity+? WHERE id=?", [item.quantity, item.item.product_id]);
    }
    db.runSync("UPDATE sales SET returned_total=returned_total+? WHERE id=?", [total, saleId]);
    writeAudit(getCurrentEmployee()?.name || "النظام", "مرتجع بيع", "فاتورة " + saleId + " · " + total);
  });
  return returnId;
}

export function addPurchaseBatch(lines: { product_id: number; quantity: number; unit_cost: number }[], supplier: string) {
  const selected = lines.filter((line) => Number(line.quantity) > 0);
  if (!selected.length) throw new Error("أدخل كمية صنف واحد على الأقل");
  for (const line of selected) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.unit_cost) || line.unit_cost < 0) {
      throw new Error("تحقق من الكميات وأسعار الشراء");
    }
  }
  let purchaseId = 0;
  db.withTransactionSync(() => {
    const checked = selected.map((line) => {
      const product = db.getFirstSync<any>("SELECT * FROM products WHERE id=? AND is_active=1", [line.product_id]);
      if (!product) throw new Error("أحد المنتجات غير موجود");
      return { ...line, product, line_total: Number(line.quantity) * Number(line.unit_cost) };
    });
    const total = checked.reduce((sum, line) => sum + line.line_total, 0);
    const employeeName = getCurrentEmployee()?.name || "النظام";
    const purchase = db.runSync(
      "INSERT INTO purchases(total,supplier,employee_name) VALUES(?,?,?)",
      [total, supplier.trim(), employeeName]
    );
    purchaseId = Number(purchase.lastInsertRowId);
    for (const line of checked) {
      db.runSync(
        "INSERT INTO purchase_items(purchase_id,product_id,quantity,unit_cost,line_total) VALUES(?,?,?,?,?)",
        [purchaseId, line.product.id, line.quantity, line.unit_cost, line.line_total]
      );
      const oldQty = Number(line.product.quantity);
      const newQty = oldQty + Number(line.quantity);
      const averageCost = newQty > 0
        ? ((oldQty * Number(line.product.cost || 0)) + line.line_total) / newQty
        : Number(line.unit_cost);
      db.runSync("UPDATE products SET quantity=?,cost=? WHERE id=?", [newQty, averageCost, line.product.id]);
    }
    writeAudit(employeeName, "تسجيل مشتريات", checked.length + " صنف · " + total);
  });
  return purchaseId;
}

export function addPurchase(productId: number, quantity: number, unitCost: number, supplier: string) {
  return addPurchaseBatch([{ product_id: productId, quantity, unit_cost: unitCost }], supplier);
}

export function addExpense(amount: number, note: string, category: string) {\n  if (!Number.isFinite(amount) || amount <= 0) throw new Error("أدخل مبلغاً صحيحاً للمصروف");\n  db.runSync("INSERT INTO expenses (amount,note,category) VALUES (?,?,?)", [amount, note || "", category || "عام"]);\n}\n\nexport function getExpenses(limit = 100) {
  return db.getAllSync<any>("SELECT * FROM expenses ORDER BY id DESC LIMIT ?", [limit]);
}

export function getPurchases(limit = 100) {
  return db.getAllSync<any>("SELECT * FROM purchases ORDER BY id DESC LIMIT ?", [limit]);
}

export function getDashboard() {
  return db.getFirstSync<any>(
    "SELECT " +
      "(SELECT COUNT(*) FROM products WHERE is_active=1) AS product_count, " +
      "(SELECT COUNT(*) FROM products WHERE is_active=1 AND quantity<=min_quantity) AS low_stock, " +
      "COALESCE((SELECT SUM(total) FROM sales WHERE date(created_at,'localtime')=date('now','localtime')),0) AS gross_today, " +
      "COALESCE((SELECT SUM(total) FROM returns WHERE date(created_at,'localtime')=date('now','localtime')),0) AS returns_today, " +
      "COALESCE((SELECT SUM(profit) FROM sales WHERE date(created_at,'localtime')=date('now','localtime')),0) - " +
      "COALESCE((SELECT SUM((ri.unit_price-ri.cost_price)*ri.quantity) FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE date(r.created_at,'localtime')=date('now','localtime')),0) - " +
      "COALESCE((SELECT SUM(amount) FROM expenses WHERE date(created_at,'localtime')=date('now','localtime')),0) AS profit_today"
  );
}

export function getReportSummary(period: "today" | "month" | "all" = "today") {
  const condition = period === "today"
    ? "date(created_at,'localtime')=date('now','localtime')"
    : period === "month"
      ? "datetime(created_at,'localtime') >= datetime('now','localtime','start of month')"
      : "1=1";
  const sales = db.getFirstSync<any>(
    "SELECT COALESCE(SUM(total),0) AS gross, COALESCE(SUM(profit),0) AS profit, COUNT(*) AS count FROM sales WHERE " + condition
  );
  const returns = db.getFirstSync<any>(
    "SELECT COALESCE(SUM(total),0) AS total FROM returns WHERE " + condition
  );
  const returnProfit = db.getFirstSync<any>(
    "SELECT COALESCE(SUM((ri.unit_price-ri.cost_price)*ri.quantity),0) AS amount FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE " +
      (period === "today" ? "date(r.created_at,'localtime')=date('now','localtime')" : period === "month" ? "datetime(r.created_at,'localtime') >= datetime('now','localtime','start of month')" : "1=1")
  );
  const expenses = db.getFirstSync<any>("SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE " + condition);
  const gross = Number(sales?.gross || 0);
  const returned = Number(returns?.total || 0);
  const profit = Number(sales?.profit || 0) - Number(returnProfit?.amount || 0);
  const expenseTotal = Number(expenses?.total || 0);
  return {
    gross,
    returns: returned,
    netSales: gross - returned,
    profit,
    expenses: expenseTotal,
    netProfit: profit - expenseTotal,
    salesCount: Number(sales?.count || 0),
  };
}

export function getTopProfitableProducts(period: "today" | "month" | "all" = "today", limit = 10) {
  const condition = period === "today"
    ? "date(s.created_at,'localtime')=date('now','localtime')"
    : period === "month"
      ? "datetime(s.created_at,'localtime') >= datetime('now','localtime','start of month')"
      : "1=1";
  return db.getAllSync<any>(
    "SELECT p.id,p.name," +
      "COALESCE(SUM(si.quantity-si.returned_quantity),0) AS sold_quantity," +
      "COALESCE(SUM(si.line_total-COALESCE((SELECT SUM(ri.quantity*ri.unit_price) FROM return_items ri WHERE ri.sale_item_id=si.id),0)),0) AS net_sales," +
      "COALESCE(SUM(si.cost_price*(si.quantity-si.returned_quantity)),0) AS net_cost," +
      "COALESCE(SUM((si.line_total-COALESCE((SELECT SUM(ri.quantity*ri.unit_price) FROM return_items ri WHERE ri.sale_item_id=si.id),0))-(si.cost_price*(si.quantity-si.returned_quantity))),0) AS profit " +
      "FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id " +
      "WHERE " + condition + " GROUP BY p.id,p.name ORDER BY profit DESC LIMIT ?",
    [limit]
  );
}

export function getTopSellingProducts(period: "today" | "month" | "all" = "today", limit = 10) {
  const condition = period === "today"
    ? "date(s.created_at,'localtime')=date('now','localtime')"
    : period === "month"
      ? "datetime(s.created_at,'localtime') >= datetime('now','localtime','start of month')"
      : "1=1";
  return db.getAllSync<any>(
    "SELECT p.id,p.name,COALESCE(SUM(si.quantity-si.returned_quantity),0) AS sold_quantity," +
      "COALESCE(SUM(si.line_total),0) AS sales_total " +
      "FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id " +
      "WHERE " + condition + " GROUP BY p.id,p.name ORDER BY sold_quantity DESC LIMIT ?",
    [limit]
  );
}

export function getSetting(key: string, fallback = "") {
  const row = db.getFirstSync<{ value: string }>("SELECT value FROM app_settings WHERE key=?", [key]);
  return row?.value ?? fallback;
}

export function setSetting(key: string, value: string) {
  db.runSync("INSERT OR REPLACE INTO app_settings(key,value) VALUES(?,?)", [key, value]);
}


const BACKUP_TABLES = ["products","barcodes","sales","sale_items","returns","return_items","expenses","purchases","purchase_items","inventory_counts","inventory_count_items","audit_log","employees","app_settings"] as const;

export function exportBackupData() {
  const data: Record<string, any[]> = {};
  for (const table of BACKUP_TABLES) {
    data[table] = db.getAllSync<any>("SELECT * FROM " + table);
  }
  return { app: "makhzani-pos", version: 1, createdAt: new Date().toISOString(), data };
}

export function restoreBackupData(backup: any) {
  if (!backup || backup.app !== "makhzani-pos" || backup.version !== 1 || !backup.data) {
    throw new Error("ملف النسخة الاحتياطية غير صالح أو لا يخص مخزني");
  }
  for (const table of BACKUP_TABLES) {
    if (backup.data[table] === undefined) backup.data[table] = [];
    if (!Array.isArray(backup.data[table])) throw new Error("النسخة الاحتياطية ناقصة: " + table);
  }
  db.withTransactionSync(() => {
    db.execSync("PRAGMA defer_foreign_keys = ON;");
    for (const table of [...BACKUP_TABLES].reverse()) {
      db.runSync("DELETE FROM " + table);
    }
    for (const table of BACKUP_TABLES) {
      const allowed = db.getAllSync<{ name: string }>("PRAGMA table_info(" + table + ")").map((column) => column.name);
      for (const row of backup.data[table]) {
        const columns = Object.keys(row).filter((key) => allowed.includes(key));
        if (!columns.length) continue;
        const placeholders = columns.map(() => "?").join(",");
        const names = columns.join(",");
        db.runSync(
          "INSERT INTO " + table + " (" + names + ") VALUES (" + placeholders + ")",
          columns.map((key) => row[key] === undefined ? null : row[key])
        );
      }
    }
    const employeeCount = db.getFirstSync<{ count: number }>("SELECT COUNT(*) AS count FROM employees");
    if (Number(employeeCount?.count || 0) === 0) {
      db.runSync("INSERT INTO employees(id,name,username,pin,role,active) VALUES('owner-default','المالك','owner','1234','owner',1)");
      db.runSync("INSERT OR REPLACE INTO app_settings(key,value) VALUES('current_employee_id','')");
    }
  });
}


export type LocalEmployee = { id: string; name: string; username: string; role: "owner" | "employee"; active: boolean };

export function getEmployees(): LocalEmployee[] {
  return db.getAllSync<LocalEmployee>(
    "SELECT id,name,username,role,active FROM employees ORDER BY role DESC,name COLLATE NOCASE"
  );
}

export function getCurrentEmployee(): LocalEmployee | null {
  const id = getSetting("current_employee_id", "");
  if (!id) return null;
  return db.getFirstSync<LocalEmployee>(
    "SELECT id,name,username,role,active FROM employees WHERE id=? AND active=1",
    [id]
  ) ?? null;
}

export function loginByPin(pin: string): LocalEmployee | null {
  const employee = db.getFirstSync<LocalEmployee>(
    "SELECT id,name,username,role,active FROM employees WHERE pin=? AND active=1 LIMIT 1",
    [pin]
  );
  if (!employee) return null;
  setSetting("current_employee_id", employee.id);
  return employee;
}

export function logoutEmployee() {
  setSetting("current_employee_id", "");
}

function writeAudit(employeeName: string, action: string, details: string) {
  const id = "audit-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  db.runSync(
    "INSERT INTO audit_log(id,employee_name,action,details) VALUES(?,?,?,?)",
    [id, employeeName || "النظام", action, details]
  );
}

export function addEmployee(name: string, username: string, pin: string, role: "owner" | "employee" = "employee") {
  const cleanName = name.trim();
  const cleanUser = username.trim().toLowerCase();
  if (!cleanName || !cleanUser) throw new Error("أدخل اسم الموظف واسم المستخدم");
  if (!/^\d{4,8}$/.test(pin)) throw new Error("رمز PIN يجب أن يتكون من 4 إلى 8 أرقام");
  if (db.getFirstSync("SELECT id FROM employees WHERE username=?", [cleanUser])) {
    throw new Error("اسم المستخدم مستخدم بالفعل");
  }
  if (db.getFirstSync("SELECT id FROM employees WHERE pin=? AND active=1", [pin])) {
    throw new Error("رمز PIN مستخدم من موظف آخر");
  }

  const id = "emp-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
  db.runSync(
    "INSERT INTO employees(id,name,username,pin,role,active) VALUES(?,?,?,?,?,1)",
    [id, cleanName, cleanUser, pin, role]
  );
  writeAudit(getCurrentEmployee()?.name || "النظام", "إضافة مستخدم", cleanName + " (" + role + ")");
  return id;
}

export function setEmployeeActive(id: string, active: boolean) {
  const current = getCurrentEmployee();
  const target = db.getFirstSync<any>("SELECT * FROM employees WHERE id=?", [id]);
  if (!target) throw new Error("الموظف غير موجود");
  if (!active && current?.id === id) throw new Error("لا يمكنك إيقاف حسابك الحالي");
  if (!active && target.role === "owner") {
    const owners = db.getFirstSync<{ count: number }>("SELECT COUNT(*) AS count FROM employees WHERE role='owner' AND active=1");
    if (Number(owners?.count || 0) <= 1) throw new Error("يجب أن يبقى مالك واحد نشط على الأقل");
  }
  db.runSync("UPDATE employees SET active=? WHERE id=?", [active ? 1 : 0, id]);
  writeAudit(current?.name || "النظام", active ? "تفعيل موظف" : "إيقاف موظف", target.name);
}

export function changeEmployeePin(oldPin: string, newPin: string) {
  const current = getCurrentEmployee();
  if (!current) throw new Error("سجّل الدخول أولاً");
  if (!/^\d{4,8}$/.test(newPin)) throw new Error("رمز PIN الجديد يجب أن يكون من 4 إلى 8 أرقام");
  if (db.getFirstSync("SELECT id FROM employees WHERE pin=? AND id<>? AND active=1", [newPin, current.id])) {
    throw new Error("رمز PIN الجديد مستخدم من موظف آخر");
  }
  const row = db.getFirstSync<{ id: string }>("SELECT id FROM employees WHERE id=? AND pin=?", [current.id, oldPin]);
  if (!row) throw new Error("رمز PIN الحالي غير صحيح");
  db.runSync("UPDATE employees SET pin=? WHERE id=?", [newPin, current.id]);
  writeAudit(current.name, "تغيير PIN", current.name);
}

export function saveInventoryCount(entries: { product_id: number; counted_quantity: number }[], notes: string) {
  if (!entries.length) throw new Error("لا توجد منتجات للجرد");
  const employee = getCurrentEmployee();
  const id = "count-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  db.withTransactionSync(() => {
    db.runSync(
      "INSERT INTO inventory_counts(id,employee_name,notes) VALUES(?,?,?)",
      [id, employee?.name || "النظام", notes.trim()]
    );
    for (const entry of entries) {
      if (!Number.isFinite(entry.counted_quantity) || entry.counted_quantity < 0) {
        throw new Error("توجد كمية جرد غير صحيحة");
      }
      const product = db.getFirstSync<any>("SELECT * FROM products WHERE id=? AND is_active=1", [entry.product_id]);
      if (!product) throw new Error("أحد المنتجات لم يعد موجوداً");
      const difference = entry.counted_quantity - Number(product.quantity);
      db.runSync(
        "INSERT INTO inventory_count_items(count_id,product_id,product_name,old_quantity,counted_quantity,difference) VALUES(?,?,?,?,?,?)",
        [id, product.id, product.name, Number(product.quantity), entry.counted_quantity, difference]
      );
      db.runSync("UPDATE products SET quantity=? WHERE id=?", [entry.counted_quantity, product.id]);
    }
    writeAudit(employee?.name || "النظام", "جرد المخزون", entries.length + " منتج");
  });
  return id;
}

export function getInventoryCounts(limit = 50) {
  return db.getAllSync<any>("SELECT * FROM inventory_counts ORDER BY created_at DESC LIMIT ?", [limit]);
}

export function getAuditLog(limit = 200) {
  return db.getAllSync<any>("SELECT * FROM audit_log ORDER BY created_at DESC,id DESC LIMIT ?", [limit]);
}


export function bulkImportProducts(inputs: ProductInput[]) {
  let imported = 0;
  let skipped = 0;
  for (const input of inputs) {
    const name = String(input.name || "").trim();
    if (!name) { skipped += 1; continue; }
    try {
      let existing: { id: number } | null = null;
      const codes = Array.from(new Set((input.barcodes || []).map((code) => code.trim()).filter(Boolean)));
      for (const code of codes) {
        existing = db.getFirstSync<{ id: number }>(
          "SELECT p.id FROM products p LEFT JOIN barcodes b ON b.product_id=p.id " +
          "WHERE p.is_active=1 AND (p.barcode=? OR b.barcode=?) LIMIT 1",
          [code, code]
        );
        if (existing) break;
      }
      if (!existing) {
        existing = db.getFirstSync<{ id: number }>(
          "SELECT id FROM products WHERE is_active=1 AND name=? AND COALESCE(variant_name,'')=? ORDER BY id LIMIT 1",
          [name, String(input.variant_name || "").trim()]
        );
      }
      saveProduct({ ...input, id: existing?.id, name });
      imported += 1;
    } catch {
      skipped += 1;
    }
  }
  if (imported) writeAudit(getCurrentEmployee()?.name || "النظام", "استيراد منتجات", imported + " منتج");
  return { imported, skipped };
}
