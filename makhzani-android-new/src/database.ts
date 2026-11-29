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

  db.execSync(
    "UPDATE sale_items SET line_total = quantity * unit_price WHERE line_total = 0 AND quantity > 0;"
  );
  db.execSync(
    "UPDATE sales SET invoice_number = 'INV-' || id WHERE invoice_number IS NULL OR invoice_number = '';"
  );
  db.execSync(
    "INSERT OR IGNORE INTO barcodes(barcode, product_id) SELECT barcode, id FROM products WHERE barcode IS NOT NULL AND barcode <> '';"
  );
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
      "WHERE p.is_active=1 AND (p.name LIKE ? OR p.category LIKE ? OR p.barcode LIKE ? OR b.barcode LIKE ?) " +
      "ORDER BY p.name COLLATE NOCASE LIMIT 150",
    [term, term, term, term]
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
        "UPDATE products SET name=?,price=?,cost=?,quantity=?,unit=?,category=?,min_quantity=?,offer_quantity=?,offer_price=?,barcode=? WHERE id=?",
        [name, input.price, input.cost, input.quantity, input.unit, input.category, input.min_quantity, input.offer_quantity, input.offer_price, codes[0] || null, productId]
      );
      db.runSync("DELETE FROM barcodes WHERE product_id=?", [productId]);
    } else {
      const result = db.runSync(
        "INSERT INTO products(name,price,cost,quantity,unit,category,min_quantity,offer_quantity,offer_price,barcode) VALUES(?,?,?,?,?,?,?,?,?,?)",
        [name, input.price, input.cost, input.quantity, input.unit, input.category, input.min_quantity, input.offer_quantity, input.offer_price, codes[0] || null]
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
  });
  return productId;
}

export function removeProduct(id: number) {
  db.runSync("UPDATE products SET is_active=0 WHERE id=?", [id]);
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

export function createSale(items: CartLineInput[], paymentMethod: string, cartName: string) {
  if (!items.length) throw new Error("السلة فارغة");
  let saleId = 0;
  db.withTransactionSync(() => {
    const lines: any[] = [];
    let total = 0;
    let profit = 0;
    for (const input of items) {
      const quantity = Number(input.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("كمية البيع غير صحيحة");
      const product = db.getFirstSync<any>("SELECT * FROM products WHERE id=? AND is_active=1", [input.product_id]);
      if (!product) throw new Error("أحد المنتجات غير موجود");
      if (Number(product.quantity) < quantity) throw new Error("الكمية غير كافية للمنتج: " + product.name);
      const amount = lineTotal(product, quantity);
      const cost = Number(product.cost || 0);
      total += amount;
      profit += amount - cost * quantity;
      lines.push({ product, quantity, amount, cost });
    }
    const sale = db.runSync(
      "INSERT INTO sales(total,profit,payment_method,cart_name) VALUES(?,?,?,?)",
      [total, profit, paymentMethod, cartName]
    );
    saleId = Number(sale.lastInsertRowId);
    const invoice = "MZ-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + String(saleId).padStart(5, "0");
    db.runSync("UPDATE sales SET invoice_number=? WHERE id=?", [invoice, saleId]);
    for (const item of lines) {
      db.runSync(
        "INSERT INTO sale_items(sale_id,product_id,quantity,unit_price,cost_price,line_total) VALUES(?,?,?,?,?,?)",
        [saleId, item.product.id, item.quantity, Number(item.product.price), item.cost, item.amount]
      );
      db.runSync("UPDATE products SET quantity=quantity-? WHERE id=?", [item.quantity, item.product.id]);
    }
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
    const ret = db.runSync("INSERT INTO returns(sale_id,total,note) VALUES(?,?,?)", [saleId, total, note]);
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
  });
  return returnId;
}

export function addPurchase(productId: number, quantity: number, unitCost: number, supplier: string) {
  if (quantity <= 0 || unitCost < 0) throw new Error("تحقق من الكمية وسعر الشراء");
  let purchaseId = 0;
  db.withTransactionSync(() => {
    const product = db.getFirstSync<any>("SELECT * FROM products WHERE id=? AND is_active=1", [productId]);
    if (!product) throw new Error("المنتج غير موجود");
    const total = quantity * unitCost;
    const purchase = db.runSync("INSERT INTO purchases(total,supplier) VALUES(?,?)", [total, supplier.trim()]);
    purchaseId = Number(purchase.lastInsertRowId);
    db.runSync("INSERT INTO purchase_items(purchase_id,product_id,quantity,unit_cost,line_total) VALUES(?,?,?,?,?)", [purchaseId, productId, quantity, unitCost, total]);
    const oldQty = Number(product.quantity);
    const newQty = oldQty + quantity;
    const averageCost = newQty > 0 ? ((oldQty * Number(product.cost)) + total) / newQty : unitCost;
    db.runSync("UPDATE products SET quantity=?,cost=? WHERE id=?", [newQty, averageCost, productId]);
  });
  return purchaseId;
}

export function addExpense(amount: number, note: string, category: string) {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("أدخل مبلغاً صحيحاً");
  db.runSync("INSERT INTO expenses(amount,note,category) VALUES(?,?,?)", [amount, note.trim(), category.trim() || "عام"]);
}

export function getExpenses(limit = 100) {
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
      "COALESCE((SELECT SUM(profit) FROM sales WHERE date(created_at)=date('now','localtime')),0) - " +
      "COALESCE((SELECT SUM((ri.unit_price-ri.cost_price)*ri.quantity) FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE date(r.created_at,'localtime')=date('now','localtime')),0) AS profit_today"
  );
}

export function getReportSummary(period: "today" | "month" | "all" = "today") {
  const condition = period === "today"
    ? "date(created_at)=date('now','localtime')"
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

export function getSetting(key: string, fallback = "") {
  const row = db.getFirstSync<{ value: string }>("SELECT value FROM app_settings WHERE key=?", [key]);
  return row?.value ?? fallback;
}

export function setSetting(key: string, value: string) {
  db.runSync("INSERT OR REPLACE INTO app_settings(key,value) VALUES(?,?)", [key, value]);
}


const BACKUP_TABLES = ["products","barcodes","sales","sale_items","returns","return_items","expenses","purchases","purchase_items","app_settings"] as const;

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
  });
}
