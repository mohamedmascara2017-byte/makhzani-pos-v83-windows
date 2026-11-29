import { db, getSetting, setSetting } from "./database";

const TABLES: Record<string,string> = {
  products:"products", sales:"sales", sale_items:"sale_items", purchases:"purchases",
  purchase_items:"purchase_items", returns:"returns", return_items:"return_items", expenses:"expenses"
};

function stableId(table:string,id:number|string):string {
  const sqlTable=TABLES[table];
  if(!sqlTable) return String(id);
  const existing=db.getFirstSync<{external_id:string|null}>("SELECT external_id FROM "+sqlTable+" WHERE id=?",[id]);
  if(existing?.external_id) return existing.external_id;
  let device=getSetting("sync_device_id","");
  if(!device){device="android-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,9);setSetting("sync_device_id",device);}
  const external=device+":"+sqlTable+":"+String(id);
  db.runSync("UPDATE "+sqlTable+" SET external_id=? WHERE id=?",[external,id]);
  return external;
}
const oldUnit=(value:string)=>value==="kg"?"كغ":value==="liter"?"لتر":value==="pack"?"حزمة":value||"قطعة";
const newUnit=(value:string)=>{const u=String(value||"").toLowerCase();if(u==="kg"||u.includes("كغ")||u.includes("كيلو"))return "kg";if(u==="liter"||u.includes("لتر"))return "liter";if(u==="pack"||u.includes("حزمة")||u.includes("علبة"))return "pack";return "piece";};

export function buildCloudPayload(){
 const localProducts=db.getAllSync<any>("SELECT * FROM products WHERE is_active=1 ORDER BY id");
 const productIds=new Map<number,string>();
 const products=localProducts.map(p=>{
  const id=stableId("products",p.id);productIds.set(Number(p.id),id);
  const codes=db.getAllSync<any>("SELECT barcode FROM barcodes WHERE product_id=? ORDER BY barcode",[p.id]).map(x=>String(x.barcode));
  const barcode=String(p.barcode||codes[0]||"");
  return {id,name:String(p.name||""),variantName:String(p.variant_name||""),barcode,sharedBarcode:String(p.shared_barcode||""),
   alternateBarcodes:codes.filter(x=>x&&x!==barcode),purchasePrice:Number(p.cost||0)/100,salePrice:Number(p.price||0)/100,
   offerQuantity:Number(p.offer_quantity||0),offerPrice:Number(p.offer_price||0)/100,quantity:Number(p.quantity||0),
   minQuantity:Number(p.min_quantity||0),unit:oldUnit(p.unit),category:String(p.category||""),supplier:String(p.supplier||""),imageUri:String(p.image_uri||"")||undefined};
 });
 const sales=db.getAllSync<any>("SELECT * FROM sales ORDER BY id DESC").map(sale=>{
  const lines=db.getAllSync<any>("SELECT * FROM sale_items WHERE sale_id=? ORDER BY id",[sale.id]);
  const items=lines.map(line=>{
   const qty=Number(line.quantity||0),original=Number(line.unit_price||0)/100;
   const total=Number(line.line_total||qty*Number(line.unit_price||0));
   return {id:stableId("sale_items",line.id),productId:productIds.get(Number(line.product_id))||stableId("products",line.product_id),
    productName:String(db.getFirstSync<any>("SELECT name FROM products WHERE id=?",[line.product_id])?.name||"منتج"),
    quantity:qty,salePrice:qty>0?total/qty/100:original,originalSalePrice:original,purchasePrice:Number(line.cost_price||0)/100};
  });
  const subtotal=items.reduce((sum,item)=>sum+item.quantity*Number(item.originalSalePrice??item.salePrice),0);
  return {id:stableId("sales",sale.id),createdAt:String(sale.created_at),subtotal,discount:Math.max(0,subtotal-Number(sale.total||0)/100),
   discountAllocated:true,total:Number(sale.total||0)/100,paymentMethod:String(sale.payment_method||"غير محدد"),
   employeeId:String(sale.employee_id||""),employeeName:String(sale.employee_name||""),items};
 });
 const purchases=db.getAllSync<any>("SELECT * FROM purchases ORDER BY id DESC").map(p=>{
  const items=db.getAllSync<any>("SELECT * FROM purchase_items WHERE purchase_id=? ORDER BY id",[p.id]).map(line=>({
   id:stableId("purchase_items",line.id),productId:productIds.get(Number(line.product_id))||stableId("products",line.product_id),
   productName:String(db.getFirstSync<any>("SELECT name FROM products WHERE id=?",[line.product_id])?.name||"منتج"),
   quantity:Number(line.quantity||0),purchasePrice:Number(line.unit_cost||0)/100}));
  return {id:stableId("purchases",p.id),createdAt:String(p.created_at),supplier:String(p.supplier||""),total:Number(p.total||0)/100,items};
 });
 const saleItemIds=new Map<number,string>();
 for(const item of db.getAllSync<any>("SELECT id FROM sale_items"))saleItemIds.set(Number(item.id),stableId("sale_items",item.id));
 const returns=db.getAllSync<any>("SELECT * FROM returns ORDER BY id DESC").map(r=>{
  const items=db.getAllSync<any>("SELECT * FROM return_items WHERE return_id=? ORDER BY id",[r.id]).map(line=>({
   saleItemId:saleItemIds.get(Number(line.sale_item_id))||"",productId:productIds.get(Number(line.product_id))||stableId("products",line.product_id),
   quantity:Number(line.quantity||0),price:Number(line.unit_price||0)/100}));
  return {id:stableId("returns",r.id),createdAt:String(r.created_at),saleId:r.sale_id?stableId("sales",r.sale_id):"",
   total:Number(r.total||0)/100,employeeName:String(r.employee_name||""),items};
 });
 const expenses=db.getAllSync<any>("SELECT * FROM expenses ORDER BY id DESC").map(e=>({
  id:stableId("expenses",e.id),createdAt:String(e.created_at),title:String(e.category||"مصروف"),amount:Number(e.amount||0)/100,
  note:String(e.note||""),employeeName:String(e.employee_name||"")}));
 const employees=db.getAllSync<any>("SELECT id,name,username,role,active FROM employees ORDER BY id").map(e=>({
  id:String(e.id),name:String(e.name),username:String(e.username),role:e.role==="owner"?"owner":"employee",active:!!e.active
 }));
 const counts=db.getAllSync<any>("SELECT * FROM inventory_counts ORDER BY created_at DESC").map(c=>({
  id:String(c.id),createdAt:String(c.created_at),employeeName:String(c.employee_name||""),notes:String(c.notes||""),
  items:db.getAllSync<any>("SELECT * FROM inventory_count_items WHERE count_id=? ORDER BY id",[c.id]).map(i=>({
   productId:productIds.get(Number(i.product_id))||stableId("products",i.product_id),productName:String(i.product_name||""),
   oldQuantity:Number(i.old_quantity||0),countedQuantity:Number(i.counted_quantity||0),difference:Number(i.difference||0)}))
 }));
 const audit=db.getAllSync<any>("SELECT * FROM audit_log ORDER BY created_at DESC").map(a=>({
  id:String(a.id),createdAt:String(a.created_at),employeeName:String(a.employee_name||""),action:String(a.action||""),details:String(a.details||"")}));
 let quickShortcutIds:string[]=[];let quickShortcutKeys:Record<string,string>={};
 try{quickShortcutIds=JSON.parse(getSetting("quick_shortcut_ids","[]"));}catch{}
 try{quickShortcutKeys=JSON.parse(getSetting("quick_shortcut_keys","{}"));}catch{}
 return {format:"makhzani-pos-backup-v1",app:"Makhzani POS",exportedAt:new Date().toISOString(),
  products,employees,sales,purchases,returns,counts,audit,expenses,quickShortcutIds,quickShortcutKeys};
}

export function isCompleteCloudPayload(payload:any):boolean{
 return !!payload&&typeof payload==="object"&&payload.format==="makhzani-pos-backup-v1"&&
  ["products","employees","sales","purchases","returns","counts","audit","expenses"].every(k=>Array.isArray(payload[k]));
}
export function cloudPayloadHasBusinessData(payload:any):boolean{
 return ["products","sales","purchases","returns","counts","expenses"].some(k=>Array.isArray(payload?.[k])&&payload[k].length>0);
}

export function applyCloudPayload(payload:any){
 if(!isCompleteCloudPayload(payload))throw new Error("النسخة السحابية غير مكتملة أو غير متوافقة");
 const oldEmployees=db.getAllSync<any>("SELECT * FROM employees");
 const pins=new Map<string,string>(),pinsByUser=new Map<string,string>();
 for(const e of oldEmployees){pins.set(String(e.id),String(e.pin||""));pinsByUser.set(String(e.username||"").toLowerCase(),String(e.pin||""));}
 const previousCurrent=getSetting("current_employee_id","");
 const productIds=new Map<string,number>(),saleIds=new Map<string,number>(),saleItemIds=new Map<string,number>();
 db.withTransactionSync(()=>{
  db.execSync("PRAGMA defer_foreign_keys = ON;");
  for(const t of ["inventory_count_items","inventory_counts","return_items","returns","sale_items","sales","purchase_items","purchases","expenses","audit_log","barcodes","products","employees"])db.runSync("DELETE FROM "+t);
  for(const p of payload.products){
   const ext=String(p.id||("cloud-product-"+Date.now()+Math.random()));
   const codes=Array.from(new Set([String(p.barcode||""),...(Array.isArray(p.alternateBarcodes)?p.alternateBarcodes.map(String):[])].filter(Boolean)));
   const result=db.runSync("INSERT INTO products(external_id,name,variant_name,barcode,shared_barcode,image_uri,price,cost,quantity,unit,category,supplier,min_quantity,offer_quantity,offer_price,is_active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
    [ext,String(p.name||"منتج"),String(p.variantName||""),codes[0]||null,String(p.sharedBarcode||""),String(p.imageUri||""),
     Math.round(Number(p.salePrice||0)*100),Math.round(Number(p.purchasePrice||0)*100),Number(p.quantity||0),newUnit(p.unit),
     String(p.category||""),String(p.supplier||""),Number(p.minQuantity||0),Number(p.offerQuantity||0),Math.round(Number(p.offerPrice||0)*100)]);
   const localId=Number(result.lastInsertRowId);productIds.set(ext,localId);
   for(const code of codes)db.runSync("INSERT OR IGNORE INTO barcodes(barcode,product_id) VALUES(?,?)",[code,localId]);
  }
  let hasOwner=false;
  for(const e of payload.employees){
   const id=String(e.id||("cloud-employee-"+Math.random())),username=String(e.username||id),role=e.role==="owner"?"owner":"employee";
   const pin=pins.get(id)??pinsByUser.get(username.toLowerCase())??(role==="owner"?"1234":"");
   const active=e.active===false?0:1;if(role==="owner"&&active)hasOwner=true;
   db.runSync("INSERT OR IGNORE INTO employees(id,name,username,pin,role,active) VALUES(?,?,?,?,?,?)",
    [id,String(e.name||username),username,pin,role,active]);
  }
  if(!hasOwner){const p=pins.get("owner-default")||"1234";db.runSync("INSERT OR IGNORE INTO employees(id,name,username,pin,role,active) VALUES('owner-default','المالك','owner',?,'owner',1)",[p]);}
  for(const sale of payload.sales){
   const ext=String(sale.id||("cloud-sale-"+Math.random())),lines=Array.isArray(sale.items)?sale.items:[];
   const profit=lines.reduce((sum:number,l:any)=>sum+(Number(l.salePrice||0)-Number(l.purchasePrice||0))*Number(l.quantity||0),0);
   const result=db.runSync("INSERT INTO sales(external_id,created_at,total,invoice_number,returned_total,profit,payment_method,cart_name,employee_id,employee_name) VALUES(?,?,?,?,0,?,?,?,?,?)",
    [ext,String(sale.createdAt||new Date().toISOString()),Math.round(Number(sale.total||0)*100),"CLOUD-"+ext.slice(-12),
     Math.round(profit*100),String(sale.paymentMethod||"غير محدد"),"سحابي",String(sale.employeeId||""),String(sale.employeeName||"")]);
   const saleId=Number(result.lastInsertRowId);saleIds.set(ext,saleId);
   lines.forEach((line:any,index:number)=>{
    const productId=productIds.get(String(line.productId));if(!productId)return;
    const q=Number(line.quantity||0),original=Number(line.originalSalePrice??line.salePrice??0),effective=Number(line.salePrice??original);
    const item=db.runSync("INSERT INTO sale_items(external_id,sale_id,product_id,quantity,unit_price,cost_price,line_total,returned_quantity) VALUES(?,?,?,?,?,?,?,0)",
     [String(line.id||("cloud-sale-item-"+ext+"-"+index)),saleId,productId,q,Math.round(original*100),Math.round(Number(line.purchasePrice||0)*100),Math.round(effective*q*100)]);
    saleItemIds.set(String(line.id),Number(item.lastInsertRowId));
   });
  }
  for(const purchase of payload.purchases){
   const ext=String(purchase.id||("cloud-purchase-"+Math.random()));
   const result=db.runSync("INSERT INTO purchases(external_id,created_at,total,supplier,employee_name) VALUES(?,?,?,?,?)",
    [ext,String(purchase.createdAt||new Date().toISOString()),Math.round(Number(purchase.total||0)*100),String(purchase.supplier||""),String(purchase.employeeName||"")]);
   const purchaseId=Number(result.lastInsertRowId);
   (Array.isArray(purchase.items)?purchase.items:[]).forEach((line:any,index:number)=>{
    const productId=productIds.get(String(line.productId));if(!productId)return;
    const q=Number(line.quantity||0),price=Number(line.purchasePrice||0);
    db.runSync("INSERT INTO purchase_items(external_id,purchase_id,product_id,quantity,unit_cost,line_total) VALUES(?,?,?,?,?,?)",
     [String(line.id||("cloud-purchase-item-"+ext+"-"+index)),purchaseId,productId,q,Math.round(price*100),Math.round(q*price*100)]);
   });
  }
  for(const record of payload.returns){
   const ext=String(record.id||("cloud-return-"+Math.random())),saleId=saleIds.get(String(record.saleId));
   const result=db.runSync("INSERT INTO returns(external_id,sale_id,created_at,total,note,employee_name) VALUES(?,?,?,?,?,?)",
    [ext,saleId||null,String(record.createdAt||new Date().toISOString()),Math.round(Number(record.total||0)*100),"",String(record.employeeName||"")]);
   const returnId=Number(result.lastInsertRowId);let total=0;
   (Array.isArray(record.items)?record.items:[]).forEach((line:any,index:number)=>{
    const saleItemId=saleItemIds.get(String(line.saleItemId)),productId=productIds.get(String(line.productId));if(!saleItemId||!productId)return;
    const q=Number(line.quantity||0),price=Number(line.price||0);
    const cost=Number(db.getFirstSync<any>("SELECT cost_price FROM sale_items WHERE id=?",[saleItemId])?.cost_price||0);
    db.runSync("INSERT INTO return_items(external_id,return_id,sale_item_id,product_id,quantity,unit_price,cost_price) VALUES(?,?,?,?,?,?,?)",
     ["cloud-return-item-"+ext+"-"+index,returnId,saleItemId,productId,q,Math.round(price*100),cost]);
    db.runSync("UPDATE sale_items SET returned_quantity=returned_quantity+? WHERE id=?",[q,saleItemId]);total+=q*price;
   });
   if(saleId)db.runSync("UPDATE sales SET returned_total=returned_total+? WHERE id=?",[Math.round(total*100),saleId]);
  }
  for(const e of payload.expenses){
   db.runSync("INSERT INTO expenses(external_id,created_at,amount,note,category,employee_name) VALUES(?,?,?,?,?,?)",
    [String(e.id||("cloud-expense-"+Math.random())),String(e.createdAt||new Date().toISOString()),Math.round(Number(e.amount||0)*100),
     String(e.note||""),String(e.title||"عام"),String(e.employeeName||"")]);
  }
  for(const count of payload.counts){
   const id=String(count.id||("cloud-count-"+Math.random()));
   db.runSync("INSERT INTO inventory_counts(id,created_at,employee_name,notes) VALUES(?,?,?,?)",
    [id,String(count.createdAt||new Date().toISOString()),String(count.employeeName||""),String(count.notes||"")]);
   (Array.isArray(count.items)?count.items:[]).forEach((line:any)=>{
    const productId=productIds.get(String(line.productId));if(!productId)return;
    db.runSync("INSERT INTO inventory_count_items(count_id,product_id,product_name,old_quantity,counted_quantity,difference) VALUES(?,?,?,?,?,?)",
     [id,productId,String(line.productName||""),Number(line.oldQuantity||0),Number(line.countedQuantity||0),Number(line.difference||0)]);
   });
  }
  for(const a of payload.audit)db.runSync("INSERT OR IGNORE INTO audit_log(id,created_at,employee_name,action,details) VALUES(?,?,?,?,?)",
   [String(a.id||("cloud-audit-"+Math.random())),String(a.createdAt||new Date().toISOString()),String(a.employeeName||""),String(a.action||""),String(a.details||"")]);
  const stillExists=db.getFirstSync<any>("SELECT id FROM employees WHERE id=? AND active=1",[previousCurrent]);
  if(!stillExists){const owner=db.getFirstSync<any>("SELECT id FROM employees WHERE role='owner' AND active=1 LIMIT 1");setSetting("current_employee_id",owner?.id||"");}
  setSetting("open_carts","[]");
  setSetting("quick_shortcut_ids",JSON.stringify(Array.isArray(payload.quickShortcutIds)?payload.quickShortcutIds:[]));
  setSetting("quick_shortcut_keys",JSON.stringify(payload.quickShortcutKeys&&typeof payload.quickShortcutKeys==="object"?payload.quickShortcutKeys:{}));
 });
}
