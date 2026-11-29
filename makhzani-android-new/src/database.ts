import * as SQLite from "expo-sqlite";
export const db=SQLite.openDatabaseSync("makhzani.db");
export function initializeDatabase(){
 db.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
 db.execSync(`CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,barcode TEXT,price REAL NOT NULL DEFAULT 0,cost REAL NOT NULL DEFAULT 0,quantity REAL NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS barcodes(barcode TEXT PRIMARY KEY,product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,total REAL NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS sale_items(id INTEGER PRIMARY KEY AUTOINCREMENT,sale_id INTEGER NOT NULL REFERENCES sales(id),product_id INTEGER NOT NULL REFERENCES products(id),quantity REAL NOT NULL,unit_price REAL NOT NULL,cost_price REAL NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS returns(id INTEGER PRIMARY KEY AUTOINCREMENT,sale_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,total REAL NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,amount REAL NOT NULL,note TEXT);
 CREATE TABLE IF NOT EXISTS purchases(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,total REAL NOT NULL DEFAULT 0);`);
}
export function addProduct(name:string,price:number,quantity:number){
 db.withTransactionSync(()=>{db.runSync("INSERT INTO products(name,price,quantity) VALUES(?,?,?)",[name,price,quantity]);});
}
export function getProducts(){return db.getAllSync<{id:number,name:string,price:number,quantity:number}>("SELECT id,name,price,quantity FROM products ORDER BY id DESC");}
export function removeProduct(id:number){db.runSync("DELETE FROM products WHERE id=?",[id]);}
