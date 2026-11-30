import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { signIn as cloudSignIn, signOut as cloudSignOut, currentCloudEmail, getLinkedStore, fetchCloudSnapshot, saveCloudSnapshot } from "./src/supabaseSync";
import { getBaseline, saveBaseline, getConflict, saveConflict, clearConflict, saveSafetyBackup, samePayload } from "./src/autoSync";
import { buildCloudPayload, applyCloudPayload, isCompleteCloudPayload, cloudPayloadHasBusinessData } from "./src/cloudData";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as XLSX from "xlsx";
import * as Print from "expo-print";
import { addExpense, addPurchaseBatch, bulkImportProducts, createReturn, createSale, generateInternalBarcode, getDashboard, getExpenses, getProducts, getPurchases, getReportSummary, getSaleDetails, getSales, getSetting, initializeDatabase, removeProduct, saveProduct, searchProducts, setSetting, exportBackupData, restoreBackupData, getEmployees, getCurrentEmployee, loginByPin, logoutEmployee, addEmployee, setEmployeeActive, changeEmployeePin, saveInventoryCount, getInventoryCounts, getAuditLog, getTopProfitableProducts } from "./src/database";

type Screen = "home"|"sell"|"products"|"purchases"|"expenses"|"returns"|"reports"|"inventory"|"employees"|"audit"|"settings"|"more";
type CartLine = { product_id:number; quantity:number };
type Cart = { id:string; name:string; items:CartLine[]; discount?:number };
const nav:{key:Screen;label:string}[]=[
 {key:"home",label:"الرئيسية"},{key:"sell",label:"بيع"},{key:"products",label:"المنتجات"},{key:"reports",label:"التقارير"},{key:"more",label:"المزيد"}
];
const val=(v:string)=>Number(String(v).replace(",","."))||0;
const money=(v:number)=>(Number(v||0)/100).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" دج";
const unit=(u:string)=>u==="kg"?"كغ":u==="liter"?"لتر":u==="pack"?"حزمة":"قطعة";


const EAN_L=["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
const EAN_G=["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
const EAN_R=["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
const EAN_PARITY=["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
function ean13Svg(code:string){
 const digits=code.split("").map(Number);if(digits.length!==13||digits.some(x=>!Number.isFinite(x)))throw new Error("الباركود يجب أن يكون 13 رقماً");
 let bits="101";const parity=EAN_PARITY[digits[0]];
 for(let i=1;i<=6;i++)bits+=(parity[i-1]==="L"?EAN_L[digits[i]]:EAN_G[digits[i]]);
 bits+="01010";for(let i=7;i<=12;i++)bits+=EAN_R[digits[i]];bits+="101";
 let bars="";for(let i=0;i<bits.length;i++){if(bits[i]==="1")bars+='<rect x="'+i+'" y="0" width="1" height="32" fill="#000"/>';}
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 95 34" width="38mm" height="13.5mm" preserveAspectRatio="none">'+bars+'</svg>';
}

function Btn({title,onPress,light=false,disabled=false}:any){return <Pressable disabled={disabled} onPress={onPress} style={[s.btn,light&&s.btnLight,disabled&&{opacity:.4}]}><Text style={[s.btnText,light&&{color:"#111"}]}>{title}</Text></Pressable>}
function Field({label,value,onChangeText,keyboardType="default",placeholder,secureTextEntry=false,onSubmitEditing}:any){return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput style={s.input} value={value} onChangeText={onChangeText} keyboardType={keyboardType} placeholder={placeholder||label} placeholderTextColor="#999" textAlign="right" secureTextEntry={secureTextEntry} onSubmitEditing={onSubmitEditing} returnKeyType={onSubmitEditing?"search":"done"}/></View>}
function Panel({title,children}:any){return <View style={s.panel}>{title?<Text style={s.panelTitle}>{title}</Text>:null}{children}</View>}
function Choice({label,active,onPress}:any){return <Pressable onPress={onPress} style={[s.choice,active&&s.choiceOn]}><Text style={[s.choiceLabel,active&&{color:"#fff"}]}>{label}</Text></Pressable>}
function Empty({label}:any){return <Text style={s.empty}>{label}</Text>}

export default function App(){
 const [ready,setReady]=useState(false),[screen,setScreen]=useState<Screen>("home");
 const [employee,setEmployee]=useState<any>(null),[employees,setEmployees]=useState<any[]>([]),[pin,setPin]=useState(""),[employeeForm,setEmployeeForm]=useState({name:"",username:"",pin:"",role:"employee" as "employee"|"owner"});
 const [inventoryCounts,setInventoryCounts]=useState<Record<number,string>>({}),[auditRows,setAuditRows]=useState<any[]>([]),[countNotes,setCountNotes]=useState("");
 const [oldPin,setOldPin]=useState(""),[newPin,setNewPin]=useState("");
 const [cloudEmail,setCloudEmail]=useState(""),[cloudPassword,setCloudPassword]=useState("");
 const [cloudStoreId,setCloudStoreId]=useState(""),[cloudRole,setCloudRole]=useState("");
 const [cloudStatus,setCloudStatus]=useState("لم يتم ربط الحساب السحابي بعد");
 const [cloudBusy,setCloudBusy]=useState(false),[cloudHasData,setCloudHasData]=useState(false);
 const [cloudConflict,setCloudConflict]=useState<any>(null);
 const cloudBusyRef=useRef(false);

 const [products,setProducts]=useState<any[]>([]),[sales,setSales]=useState<any[]>([]),[purchases,setPurchases]=useState<any[]>([]),[expenses,setExpenses]=useState<any[]>([]);
 const [dash,setDash]=useState<any>({}),[period,setPeriod]=useState<"today"|"month"|"all">("today"),[report,setReport]=useState<any>({});
 const [store,setStore]=useState("مخزني"),[search,setSearch]=useState(""),[scan,setScan]=useState("");
 const [amountProduct,setAmountProduct]=useState(0),[amountToSell,setAmountToSell]=useState("");
 const [sellExtras,setSellExtras]=useState(false),[cartListOpen,setCartListOpen]=useState(false);
 const [carts,setCarts]=useState<Cart[]>([{id:"1",name:"السلة 1",items:[]}]),[activeId,setActiveId]=useState("1"),[payment,setPayment]=useState("cash");
 const [modal,setModal]=useState<"product"|"purchase"|"expense"|"return"|"excel"|null>(null),[edit,setEdit]=useState<any>(null);
 const [pf,setPf]=useState<any>({name:"",variant:"",supplier:"",sharedBarcode:"",imageUri:"",price:"",cost:"",quantity:"",unit:"piece",category:"",min:"0",codes:"",offerQty:"0",offerPrice:"0"});
 const [buy,setBuy]=useState<any>({pid:0,qty:"",cost:"",supplier:""}),[exp,setExp]=useState<any>({amount:"",note:"",category:"عام"});
 const [excelRows,setExcelRows]=useState<any[]>([]),[excelFileName,setExcelFileName]=useState(""),[excelBusy,setExcelBusy]=useState(false);
 const [returnSale,setReturnSale]=useState<any>(null),[returnValues,setReturnValues]=useState<Record<number,string>>({}),[returnNote,setReturnNote]=useState("");
 const [cameraPermission,requestCameraPermission]=useCameraPermissions();
 const [cameraOpen,setCameraOpen]=useState(false),[cameraTarget,setCameraTarget]=useState<"sell"|"product"|"shared">("sell"),[cameraMounted,setCameraMounted]=useState(false),[cameraReady,setCameraReady]=useState(false);

 const refresh=()=>{setProducts(getProducts());setSales(getSales());setPurchases(getPurchases());setExpenses(getExpenses());setDash(getDashboard());setReport(getReportSummary(period));setEmployees(getEmployees());setEmployee(getCurrentEmployee());setAuditRows(getAuditLog(200));};
 useEffect(()=>{try{initializeDatabase();setStore(getSetting("store_name","مخزني"));const raw=getSetting("open_carts","");if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed)&&parsed.length){setCarts(parsed);setActiveId(parsed[0].id);}}setProducts(getProducts());setSales(getSales());setPurchases(getPurchases());setExpenses(getExpenses());setDash(getDashboard());setReport(getReportSummary("today"));setEmployees(getEmployees());setEmployee(getCurrentEmployee());setAuditRows(getAuditLog(200));setReady(true);}catch(e:any){Alert.alert("خطأ",e?.message||"تعذر فتح قاعدة البيانات");}},[]);
 useEffect(()=>{if(ready)setReport(getReportSummary(period));},[period,ready]);

 useEffect(()=>{
  if(!ready)return;
  let mounted=true;
  (async()=>{
   const email=await currentCloudEmail();if(!email||!mounted)return;
   setCloudEmail(email);
   const linked=await getLinkedStore();if(!mounted)return;
   setCloudStoreId(linked.storeId);setCloudRole(linked.role);
   const snapshot=await fetchCloudSnapshot(linked.storeId);if(!mounted)return;
   setCloudHasData(cloudPayloadHasBusinessData(snapshot.payload));
   const conflict=await getConflict(linked.storeId);if(mounted)setCloudConflict(conflict);
   setCloudStatus("متصل بالسحابة · "+(linked.role==="owner"?"مالك":"موظف")+" · المراجعة "+snapshot.revision);
  })().catch((error:any)=>{if(mounted)setCloudStatus("تعذر الاتصال: "+(error?.message||"تحقق من الإنترنت والحساب"));});
  return()=>{mounted=false;};
 },[ready]);
 useEffect(()=>{
  if(!ready||!employee)return;
  let mounted=true,busy=false;
  const syncOnce=async()=>{
   if(!mounted||busy||cloudBusyRef.current||AppState.currentState!=="active")return;
   busy=true;
   try{
    if(!(await currentCloudEmail()))return;
    const linked=await getLinkedStore();
    const baseline=await getBaseline(linked.storeId);
    const pendingConflict=await getConflict(linked.storeId);
    if(!baseline){
      if(pendingConflict){if(mounted)setCloudConflict(pendingConflict);return;}
      const localFirst=buildCloudPayload();
      const remoteFirst=await fetchCloudSnapshot(linked.storeId);
      const localHas=cloudPayloadHasBusinessData(localFirst);
      const remoteHas=isCompleteCloudPayload(remoteFirst.payload)&&cloudPayloadHasBusinessData(remoteFirst.payload);
      if(remoteHas&&localHas){
        const conflict={cloudRevision:remoteFirst.revision,baseRevision:0,localPayload:localFirst,cloudPayload:remoteFirst.payload,reason:"لا يوجد خط أساس، والبيانات موجودة على الهاتف والسحابة. لم يتم استبدال أي بيانات."};
        await saveConflict(linked.storeId,conflict);if(mounted){setCloudConflict(conflict);setCloudStatus("حماية البيانات: يوجد محتوى على الجهازين؛ يلزم حسم أول اتصال.");}return;
      }
      if(remoteHas&&!localHas){
        const backup=exportBackupData();await saveSafetyBackup(linked.storeId,backup);setSetting("pre_cloud_restore_backup",JSON.stringify(backup));
        applyCloudPayload(remoteFirst.payload);await saveBaseline(linked.storeId,remoteFirst.revision,remoteFirst.payload);
        if(mounted){refresh();setCloudHasData(true);setCloudStatus("تمت تهيئة المزامنة واستقبال بيانات السحابة بأمان.");}return;
      }
      if(!remoteHas&&localHas&&linked.role==="owner"){
        const revision=await saveCloudSnapshot(linked.storeId,localFirst,remoteFirst.revision);await saveBaseline(linked.storeId,revision,localFirst);
        if(mounted){setCloudHasData(true);setCloudStatus("تم إنشاء خط الأساس تلقائياً وحفظ بيانات الهاتف.");}return;
      }
      if(!remoteHas&&localHas&&linked.role!=="owner"){
        const conflict={cloudRevision:remoteFirst.revision,baseRevision:0,localPayload:localFirst,cloudPayload:remoteFirst.payload,reason:"بيانات الهاتف محفوظة، لكن إنشاء خط الأساس يتطلب حساب المالك."};
        await saveConflict(linked.storeId,conflict);if(mounted){setCloudConflict(conflict);setCloudStatus("يلزم حساب المالك لإنشاء خط الأساس دون فقد البيانات.");}return;
      }
      await saveBaseline(linked.storeId,remoteFirst.revision,localFirst);if(mounted)setCloudStatus("تم تهيئة المزامنة تلقائياً.");return;
    }

    if(pendingConflict){if(mounted)setCloudConflict(pendingConflict);return;}
    const local=buildCloudPayload();
    const remote=await fetchCloudSnapshot(linked.storeId);
    const localChanged=!samePayload(local,baseline.payload);
    const cloudChanged=remote.revision!==baseline.revision;
    if(!cloudChanged){
     if(localChanged){
      if(linked.role!=="owner"){if(mounted)setCloudStatus("توجد تغييرات محلية؛ يلزم حساب مالك لرفع لقطة البيانات.");return;}
      const revision=await saveCloudSnapshot(linked.storeId,local,baseline.revision);
      await saveBaseline(linked.storeId,revision,local);
      if(mounted){setCloudStatus("تم رفع التغييرات تلقائياً");setCloudHasData(cloudPayloadHasBusinessData(local));}
     }
     return;
    }
    if(!localChanged&&isCompleteCloudPayload(remote.payload)&&cloudPayloadHasBusinessData(remote.payload)){
     const backup=exportBackupData();
     await saveSafetyBackup(linked.storeId,backup);
     setSetting("pre_cloud_restore_backup",JSON.stringify(backup));
     applyCloudPayload(remote.payload);
     await saveBaseline(linked.storeId,remote.revision,remote.payload);
     if(mounted){refresh();setCloudStatus("تم استقبال تحديثات Windows تلقائياً");setCloudHasData(true);}
     return;
    }
    if(!localChanged&&!cloudPayloadHasBusinessData(remote.payload)){
     const conflict={cloudRevision:remote.revision,baseRevision:baseline.revision,localPayload:local,cloudPayload:remote.payload,reason:"السحابة فارغة بينما يحتوي الهاتف على بيانات"};
     await saveConflict(linked.storeId,conflict);if(mounted){setCloudConflict(conflict);setCloudStatus("تعارض: النسخة السحابية فارغة؛ بيانات الهاتف محفوظة.");}return;
    }
    if(samePayload(local,remote.payload)){
     await saveBaseline(linked.storeId,remote.revision,local);return;
    }
    const conflict={cloudRevision:remote.revision,baseRevision:baseline.revision,localPayload:local,cloudPayload:remote.payload,reason:"تم تعديل الهاتف والسحابة منذ آخر مزامنة"};
    await saveConflict(linked.storeId,conflict);
    if(mounted){setCloudConflict(conflict);setCloudStatus("تعارض يحتاج اختيار النسخة المعتمدة");}
   }catch(error:any){
    if(mounted)setCloudStatus("المزامنة متوقفة مؤقتاً: "+(error?.message||"سيعاد المحاولة عند عودة الاتصال"));
   }finally{busy=false;}
  };
  void syncOnce();
  const timer=setInterval(()=>{void syncOnce();},2500);
  const subscription=AppState.addEventListener("change",(state)=>{if(state==="active")void syncOnce();});
  return()=>{mounted=false;clearInterval(timer);subscription.remove();};
 },[ready,employee?.id]);

 const active=carts.find(c=>c.id===activeId)||carts[0];
 const persist=(next:Cart[])=>{setCarts(next);setSetting("open_carts",JSON.stringify(next));};
 const mutateCart=(next:Cart)=>persist(carts.map(c=>c.id===next.id?next:c));
 const amountFor=(p:any,q:number)=>{const n=Number(p.offer_quantity||0),v=Number(p.offer_price||0);return n>0&&v>0&&q>=n?Math.floor(q/n)*v+(q%n)*Number(p.price):q*Number(p.price);};
 const subtotal=(active?.items||[]).reduce((sum,l)=>{const p=products.find(x=>x.id===l.product_id);return sum+(p?amountFor(p,l.quantity):0);},0);
 const total=Math.max(0,subtotal-Number(active?.discount||0));
 const changeQty=(pid:number,d:number)=>{const p=products.find(x=>x.id===pid);if(!p||!active)return;const old=active.items.find(x=>x.product_id===pid);const q=Math.max(0,(old?.quantity||0)+d);if(q>Number(p.quantity)){Alert.alert("المخزون غير كافٍ","المتوفر "+p.quantity+" من "+p.name);return;}let items=active.items.filter(x=>x.product_id!==pid);if(q)items.push({product_id:pid,quantity:q});mutateCart({...active,items});};
 const setCartQuantity=(pid:number,q:number)=>{if(!active||!Number.isFinite(q)||q<0)return;const p=products.find(x=>x.id===pid);if(!p)return;if(q>Number(p.quantity)){Alert.alert("المخزون غير كافٍ","المتوفر "+p.quantity+" من "+p.name);return;}const items=active.items.filter(x=>x.product_id!==pid);if(q>0)items.push({product_id:pid,quantity:q});mutateCart({...active,items});};
 const addByAmount=()=>{const p=products.find(x=>x.id===amountProduct);const amount=val(amountToSell);if(!p||amount<=0){Alert.alert("بيانات ناقصة","اختر منتجاً وأدخل مبلغاً صحيحاً بالسنتيم");return;}if(!(p.unit==="kg"||p.unit==="liter")){Alert.alert("وحدة غير مناسبة","اختر منتجاً يباع بالكيلوغرام أو اللتر");return;}if(Number(p.price)<=0){Alert.alert("السعر غير صحيح","حدد سعر الوحدة أولاً");return;}const q=amount/Number(p.price);const old=active?.items.find(x=>x.product_id===p.id)?.quantity||0;if(old+q>Number(p.quantity)){Alert.alert("المخزون غير كافٍ","الكمية المطلوبة أكبر من المتوفر");return;}const items=(active?.items||[]).filter(x=>x.product_id!==p.id);items.push({product_id:p.id,quantity:old+q});mutateCart({...active,items});setAmountToSell("");Alert.alert("تمت الإضافة","الكمية التقريبية "+q.toFixed(3)+" "+unit(p.unit));};
 const addToCart=(p:any)=>{changeQty(p.id,1);setScan("");};
 const openProduct=(p?:any)=>{setEdit(p||null);setPf(p?{name:p.name,variant:p.variant_name||"",supplier:p.supplier||"",sharedBarcode:p.shared_barcode||"",imageUri:p.image_uri||"",price:String(p.price),cost:String(p.cost),quantity:String(p.quantity),unit:p.unit||"piece",category:p.category||"",min:String(p.min_quantity||0),codes:p.barcodes_text||p.barcode||"",offerQty:String(p.offer_quantity||0),offerPrice:String(p.offer_price||0)}:{name:"",variant:"",supplier:"",sharedBarcode:"",imageUri:"",price:"",cost:"",quantity:"",unit:"piece",category:"",min:"0",codes:"",offerQty:"0",offerPrice:"0"});setModal("product");};
 const saveProductForm=()=>{try{saveProduct({id:edit?.id,name:pf.name,variant_name:pf.variant,shared_barcode:pf.sharedBarcode,supplier:pf.supplier,image_uri:pf.imageUri,price:val(pf.price),cost:val(pf.cost),quantity:val(pf.quantity),unit:pf.unit,category:pf.category,min_quantity:val(pf.min),barcodes:pf.codes.split(/[,،\\n]/),offer_quantity:val(pf.offerQty),offer_price:val(pf.offerPrice)});setModal(null);refresh();Alert.alert("تم الحفظ","تم حفظ بيانات المنتج");}catch(e:any){Alert.alert("تعذر الحفظ",e?.message||"راجع البيانات");}};
 const finishSale=()=>{try{if(!active?.items.length)throw new Error("السلة فارغة");const finalTotal=total;const id=createSale(active.items,payment,active.name,Number(active.discount||0));persist(carts.map(c=>c.id===active.id?{...c,items:[],discount:0}:c));refresh();Alert.alert("تم البيع","تم حفظ الفاتورة رقم "+id+" بقيمة "+money(finalTotal));}catch(e:any){Alert.alert("لم تتم العملية",e?.message||"راجع المخزون والخصم");}};
 const openBuy=()=>{setBuy({supplier:"",quantities:{},costs:{}});setModal("purchase");};
 const saveBuy=()=>{try{const lines=products.map(p=>({product_id:p.id,quantity:val(buy.quantities?.[p.id]||"0"),unit_cost:val(buy.costs?.[p.id]??String(p.cost||0))})).filter(x=>x.quantity>0);const id=addPurchaseBatch(lines,buy.supplier||"");setModal(null);refresh();Alert.alert("تم التسجيل","تم حفظ فاتورة المشتريات رقم "+id+" وتحديث مخزون "+lines.length+" صنفاً");}catch(e:any){Alert.alert("تعذر التسجيل",e?.message||"أدخل كميات وأسعار صحيحة");}};
 const saveExpense=()=>{try{addExpense(val(exp.amount),exp.note,exp.category);setModal(null);refresh();Alert.alert("تم الحفظ","تم تسجيل المصروف");}catch(e:any){Alert.alert("تعذر الحفظ",e?.message||"راجع المبلغ");}};
 const openReturn=(sale:any)=>{setReturnSale(sale);setReturnValues({});setReturnNote("");setModal("return");};
 const saveReturn=()=>{try{const entries=getSaleDetails(returnSale.id).map((x:any)=>({sale_item_id:x.id,quantity:val(returnValues[x.id]||"0")})).filter((x:any)=>x.quantity>0);createReturn(returnSale.id,entries,returnNote);setModal(null);refresh();Alert.alert("تم تسجيل المرتجع","أعيدت الكمية للمخزون واحتسبت قيمة المرتجع");}catch(e:any){Alert.alert("تعذر الإرجاع",e?.message||"راجع الكميات");}};
 const openCamera=async(target:"sell"|"product"|"shared")=>{try{setCameraTarget(target);let granted=cameraPermission?.granted===true;if(!granted){const result=await requestCameraPermission();granted=result.granted;}if(!granted){Alert.alert("إذن الكاميرا","اسمح لمخزني باستخدام الكاميرا لقراءة الباركود");return;}setCameraReady(false);setCameraMounted(false);setCameraOpen(true);}catch(e:any){Alert.alert("تعذر فتح الكاميرا",e?.message||"حاول مرة أخرى");}};
 useEffect(()=>{if(!cameraOpen)return;setCameraMounted(false);setCameraReady(false);const timer=setTimeout(()=>setCameraMounted(true),350);return()=>clearTimeout(timer);},[cameraOpen]);
 const takeProductPhoto=async()=>{try{const permission=await ImagePicker.requestCameraPermissionsAsync();if(!permission.granted){Alert.alert("إذن الكاميرا مطلوب","اسمح للتطبيق بتصوير المنتج");return;}const result=await ImagePicker.launchCameraAsync({mediaTypes:["images"],quality:0.75,allowsEditing:true});if(!result.canceled&&result.assets[0]?.uri){const destination=(FileSystem.documentDirectory||"")+"product_"+(edit?.id||Date.now())+".jpg";await FileSystem.copyAsync({from:result.assets[0].uri,to:destination});setPf((old:any)=>({...old,imageUri:destination}));}}catch(e:any){Alert.alert("تعذر تصوير المنتج",e?.message||"حاول مرة أخرى");}};
 const chooseProductPhoto=async()=>{try{const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();if(!permission.granted){Alert.alert("إذن الصور مطلوب","اسمح لمخزني باختيار صورة المنتج من الهاتف");return;}const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:0.75,allowsEditing:true});if(!result.canceled&&result.assets[0]?.uri){const destination=(FileSystem.documentDirectory||"")+"product_"+(edit?.id||Date.now())+".jpg";await FileSystem.copyAsync({from:result.assets[0].uri,to:destination});setPf((old:any)=>({...old,imageUri:destination}));}}catch(e:any){Alert.alert("تعذر اختيار الصورة",e?.message||"حاول مرة أخرى");}};
 const handleBarcode=(result:any)=>{if(!result?.data||!cameraReady)return;const code=String(result.data).trim();setCameraOpen(false);if(cameraTarget==="product"){setPf((old:any)=>({...old,codes:[old.codes,code].filter(Boolean).join(", ")}));return;}if(cameraTarget==="shared"){setPf((old:any)=>({...old,sharedBarcode:code}));return;}const matches=searchProducts(code).filter((p:any)=>(p.barcodes_text||"").split(", ").includes(code)||p.barcode===code||p.shared_barcode===code);const individual=matches.filter((p:any)=>p.barcode===code||(p.barcodes_text||"").split(", ").includes(code));if(individual.length===1){addToCart(individual[0]);Alert.alert("تمت الإضافة",individual[0].name);return;}if(matches.length){setScan(code);Alert.alert("باركود مشترك","اختر النوع الصحيح من قائمة النتائج");return;}setScan(code);Alert.alert("باركود غير مسجل","أضف هذا الباركود إلى المنتج أولاً: "+code);};
 const backupExport=async()=>{try{const json=JSON.stringify(exportBackupData(),null,2);const uri=(FileSystem.documentDirectory||"")+"makhzani_backup_"+new Date().toISOString().slice(0,10)+".json";await FileSystem.writeAsStringAsync(uri,json,{encoding:FileSystem.EncodingType.UTF8});if(await Sharing.isAvailableAsync()){await Sharing.shareAsync(uri,{mimeType:"application/json",dialogTitle:"حفظ نسخة مخزني"});}else{Alert.alert("تم إنشاء النسخة","ملف النسخة الاحتياطية: "+uri);}}catch(e:any){Alert.alert("تعذر إنشاء النسخة",e?.message||"حدث خطأ");}};
 const backupRestore=async()=>{try{const picked=await DocumentPicker.getDocumentAsync({type:["application/json","text/json"],copyToCacheDirectory:true});if(picked.canceled||!picked.assets?.length)return;const json=await FileSystem.readAsStringAsync(picked.assets[0].uri,{encoding:FileSystem.EncodingType.UTF8});const parsed=JSON.parse(json);Alert.alert("تأكيد الاستعادة","سيتم استبدال بيانات هذا الجهاز بمحتويات النسخة المختارة. لا يمكن التراجع عن ذلك.",[{text:"إلغاء",style:"cancel"},{text:"استعادة",style:"destructive",onPress:()=>{try{restoreBackupData(parsed);refresh();Alert.alert("تمت الاستعادة","تم استرجاع بيانات النسخة الاحتياطية");}catch(e:any){Alert.alert("فشلت الاستعادة",e?.message||"الملف غير صالح");}}}]);}catch(e:any){Alert.alert("تعذر قراءة النسخة",e?.message||"حدث خطأ");}};
 const restoreSafetyBackup=()=>{const raw=getSetting("pre_cloud_restore_backup","");if(!raw){Alert.alert("لا توجد نسخة أمان","لم يتم إنشاء نسخة أمان سحابية سابقة على هذا الجهاز.");return;}Alert.alert("استعادة نسخة الأمان المحلية","سيتم استرجاع البيانات التي كانت على الهاتف قبل آخر تنزيل سحابي.",[{text:"إلغاء",style:"cancel"},{text:"استعادة",style:"destructive",onPress:()=>{try{restoreBackupData(JSON.parse(raw));refresh();Alert.alert("تمت الاستعادة","تمت إعادة بيانات الهاتف من نسخة الأمان.");}catch(e:any){Alert.alert("تعذرت الاستعادة",e?.message||"النسخة غير صالحة");}}}]);};
 const cloudLogin=async()=>{cloudBusyRef.current=true;setCloudBusy(true);try{
  await cloudSignIn(cloudEmail,cloudPassword);const linked=await getLinkedStore();const snapshot=await fetchCloudSnapshot(linked.storeId);
  setCloudStoreId(linked.storeId);setCloudRole(linked.role);setCloudHasData(cloudPayloadHasBusinessData(snapshot.payload));setCloudPassword("");
  const conflict=await getConflict(linked.storeId);setCloudConflict(conflict);
  setCloudStatus("تم الاتصال · "+(linked.role==="owner"?"مالك":"موظف")+" · المراجعة "+snapshot.revision);
 }catch(e:any){Alert.alert("تعذر تسجيل الدخول السحابي",e?.message||"تحقق من البريد وكلمة المرور")}finally{cloudBusyRef.current=false;setCloudBusy(false);}};
 const cloudLogout=async()=>{try{await cloudSignOut();setCloudStoreId("");setCloudRole("");setCloudConflict(null);setCloudStatus("تم تسجيل الخروج من السحابة");}catch(e:any){Alert.alert("خطأ",e?.message||"تعذر تسجيل الخروج")}};
 const cloudUploadBaseline=async()=>{if(!cloudStoreId)return;cloudBusyRef.current=true;setCloudBusy(true);try{
  const linked=await getLinkedStore();if(linked.role!=="owner")throw new Error("رفع لقطة المتجر متاح لحساب المالك فقط");
  const remote=await fetchCloudSnapshot(cloudStoreId);
  if(remote.revision>0||cloudPayloadHasBusinessData(remote.payload))throw new Error("توجد بيانات سابقة في السحابة. نزّلها إلى الهاتف أولاً حتى لا تستبدل بيانات Windows.");
  const local=buildCloudPayload();const revision=await saveCloudSnapshot(cloudStoreId,local,remote.revision);
  await saveBaseline(cloudStoreId,revision,local);setCloudHasData(cloudPayloadHasBusinessData(local));setCloudStatus("تم إنشاء خط الأساس بنجاح · متابعة تلقائية للتغييرات كل 2.5 ثانية");
  Alert.alert("تم الربط","أصبح للهاتف خط أساس للمزامنة مع Windows");
 }catch(e:any){Alert.alert("لم يتم رفع البيانات",e?.message||"حدث خطأ")}finally{cloudBusyRef.current=false;setCloudBusy(false)}};
 const cloudDownload=async()=>{if(!cloudStoreId)return;cloudBusyRef.current=true;setCloudBusy(true);try{
  const remote=await fetchCloudSnapshot(cloudStoreId);
  if(!isCompleteCloudPayload(remote.payload))throw new Error("لا توجد نسخة سحابية كاملة قابلة للاستعادة");
  if(!cloudPayloadHasBusinessData(remote.payload))throw new Error("النسخة السحابية فارغة. لم ألمس بيانات الهاتف.");
  const backup=exportBackupData();await saveSafetyBackup(cloudStoreId,backup);setSetting("pre_cloud_restore_backup",JSON.stringify(backup));
  applyCloudPayload(remote.payload);await saveBaseline(cloudStoreId,remote.revision,remote.payload);await clearConflict(cloudStoreId);
  setCloudConflict(null);setCloudHasData(true);setCloudStatus("تم تنزيل بيانات السحابة وربط خط الأساس");refresh();
  Alert.alert("تم التنزيل","تم استيراد البيانات من السحابة بعد حفظ نسخة أمان محلية.");
 }catch(e:any){Alert.alert("تعذر تنزيل البيانات",e?.message||"حدث خطأ")}finally{cloudBusyRef.current=false;setCloudBusy(false)}};
 const resolveCloudConflict=async(choice:"local"|"cloud")=>{if(!cloudStoreId||!cloudConflict)return;cloudBusyRef.current=true;setCloudBusy(true);try{
  const latest=await fetchCloudSnapshot(cloudStoreId);
  if(choice==="local"){
   const linked=await getLinkedStore();if(linked.role!=="owner")throw new Error("اعتماد نسخة الهاتف متاح لحساب المالك فقط");
   if(latest.revision!==cloudConflict.cloudRevision)throw new Error("تغيرت السحابة مرة أخرى. راجع التعارض الجديد قبل الاختيار.");
   const local=buildCloudPayload();const revision=await saveCloudSnapshot(cloudStoreId,local,latest.revision);await saveBaseline(cloudStoreId,revision,local);
  }else{
   if(!isCompleteCloudPayload(latest.payload)||!cloudPayloadHasBusinessData(latest.payload))throw new Error("النسخة السحابية غير صالحة أو فارغة");
   const backup=exportBackupData();await saveSafetyBackup(cloudStoreId,backup);setSetting("pre_cloud_restore_backup",JSON.stringify(backup));
   applyCloudPayload(latest.payload);await saveBaseline(cloudStoreId,latest.revision,latest.payload);refresh();
  }
  await clearConflict(cloudStoreId);setCloudConflict(null);setCloudStatus(choice==="local"?"تم اعتماد نسخة الهاتف":"تم اعتماد نسخة السحابة");
 }catch(e:any){Alert.alert("لم يُحسم التعارض",e?.message||"حدث خطأ")}finally{cloudBusyRef.current=false;setCloudBusy(false)}};
 const cloudSyncScreen=()=> <View>
  <Panel title="الاتصال بحساب Supabase">
   {cloudStoreId?<View><Text style={s.info}>الحساب: {cloudEmail} · الدور: {cloudRole==="owner"?"مالك":"موظف"}</Text><Text style={s.small}>معرّف المتجر: {cloudStoreId}</Text><Btn title="تسجيل الخروج السحابي" light onPress={cloudLogout}/></View>:
   <View><Field label="البريد الإلكتروني" value={cloudEmail} onChangeText={setCloudEmail} placeholder="البريد المسجل في Supabase"/><Field label="كلمة المرور" value={cloudPassword} onChangeText={setCloudPassword} secureTextEntry/><Btn title="تسجيل الدخول والربط" disabled={!cloudEmail.trim()||!cloudPassword||cloudBusy} onPress={cloudLogin}/></View>}
  </Panel>
  {cloudStoreId?<Panel title="نقل البيانات بين الهاتف وWindows">
   <Text style={s.info}>تستخدم هذه النسخة نفس Supabase وقاعدة المراجعات الخاصة بـ V8.6. لا تُرفع أرقام PIN للموظفين. بعد إنشاء خط الأساس تتابع التغييرات تلقائياً كل 2.5 ثانية أثناء فتح التطبيق، وتعيد المحاولة عند عودة الاتصال.</Text>
   <Text style={s.small}>الحالة: {cloudStatus}</Text>
   <Btn title="تنزيل بيانات Windows إلى الهاتف (مع نسخة أمان)" disabled={cloudBusy} onPress={()=>Alert.alert("تأكيد التنزيل","سيتم استبدال بيانات الهاتف بالنسخة السحابية بعد حفظ نسخة أمان محلية.",[{text:"إلغاء",style:"cancel"},{text:"تنزيل",onPress:cloudDownload}])}/>
   {!cloudHasData?<Btn title="رفع بيانات الهاتف لإنشاء خط الأساس" disabled={cloudBusy||cloudRole!=="owner"} light onPress={cloudUploadBaseline}/>:<Text style={s.small}>توجد بيانات في السحابة؛ التنزيل أولاً يحمي بيانات Windows من الاستبدال.</Text>}
  </Panel>:null}
  {cloudConflict?<Panel title="تعارض بيانات يحتاج إلى حسم"><Text style={s.info}>{cloudConflict.reason||"تغيرت البيانات في الجهازين منذ آخر مزامنة. لا يتم دمج المبيعات والمخزون تلقائياً."}</Text><Btn title="اعتماد نسخة السحابة على الهاتف" disabled={cloudBusy} onPress={()=>resolveCloudConflict("cloud")}/><Btn title="اعتماد نسخة الهاتف ورفعها" light disabled={cloudBusy||cloudRole!=="owner"} onPress={()=>resolveCloudConflict("local")}/></Panel>:null}
 </View>;

 const parseAmountDzd=(value:any)=>{const raw=String(value??"").replace(/دج|DA/gi,"").replace(/\s/g,"").replace(",",".").replace(/[^\d.\-]/g,"");const n=Number(raw);return Number.isFinite(n)?n:0;};
 const excelCell=(row:any,aliases:string[])=>{const wanted=aliases.map(x=>x.toLowerCase().replace(/[\s_\-]/g,""));for(const key of Object.keys(row||{})){const normalized=String(key).replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[\s_\-]/g,"");if(wanted.includes(normalized)){const value=row[key];if(value!==undefined&&value!==null&&String(value).trim()!=="")return String(value).trim();}}return "";};
 const openExcelImport=async()=>{try{const picked=await DocumentPicker.getDocumentAsync({type:["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-excel","text/csv","text/comma-separated-values"],copyToCacheDirectory:true});if(picked.canceled||!picked.assets?.length)return;setExcelBusy(true);const asset=picked.assets[0];const base64=await FileSystem.readAsStringAsync(asset.uri,{encoding:FileSystem.EncodingType.Base64});const workbook=XLSX.read(base64,{type:"base64",cellDates:false});const sheet=workbook.Sheets[workbook.SheetNames[0]];if(!sheet)throw new Error("لم أجد ورقة بيانات في الملف");const rows=XLSX.utils.sheet_to_json<any>(sheet,{defval:"",raw:false});const mapped:any[]=[];for(const row of rows){let name=excelCell(row,["اسم المنتج","المنتج","name","product","product name"]);let barcode=excelCell(row,["الباركود","barcode","code","رقم المنتج","product number","product id"]);let sale=excelCell(row,["سعر البيع","sale price","sale_price","sell","price"]);let cost=excelCell(row,["سعر الشراء","purchase price","purchase_price","buy","cost"]);let quantity=excelCell(row,["الكمية","quantity","qty","stock"]);if(!name){const values=Object.values(row);if(values.length>=5){barcode=barcode||String(values[0]??"").trim();name=String(values[1]??"").trim();sale=sale||String(values[2]??"");cost=cost||String(values[3]??"");quantity=quantity||String(values[4]??"");}}if(!name)continue;const extras=excelCell(row,["الرموز الإضافية","باركود إضافي","additional barcodes"]).split(/[,،;]/).map(x=>x.trim()).filter(Boolean);const codes=Array.from(new Set([barcode,...extras].filter(Boolean)));const unitRaw=excelCell(row,["الوحدة","unit"])||"قطعة";const unitCode=/كغ|كيلو|kg/i.test(unitRaw)?"kg":/لتر|liter/i.test(unitRaw)?"liter":/حزمة|علبة|pack/i.test(unitRaw)?"pack":unitRaw==="قطعة"?"piece":unitRaw; mapped.push({name,variant_name:excelCell(row,["النوع","النسخة","variant","variant name"]),shared_barcode:excelCell(row,["الباركود المشترك","shared barcode","sharedbarcode"]),supplier:excelCell(row,["المورد","supplier"]),category:excelCell(row,["التصنيف","الفئة","category"]),barcodes:codes,price:Math.round(parseAmountDzd(sale)*100),cost:Math.round(parseAmountDzd(cost)*100),quantity:parseAmountDzd(quantity),unit:unitCode,min_quantity:parseAmountDzd(excelCell(row,["الحد الأدنى","minimum","min quantity","min_quantity"])),offer_quantity:parseAmountDzd(excelCell(row,["كمية العرض","offer quantity"])),offer_price:Math.round(parseAmountDzd(excelCell(row,["سعر العرض","offer price"]))*100)});}if(!mapped.length)throw new Error("لم أتعرف على أسماء الأعمدة. استخدم الأعمدة: اسم المنتج، سعر البيع، سعر الشراء، الكمية، الباركود.");setExcelRows(mapped);setExcelFileName(asset.name||"Excel");setModal("excel");}catch(e:any){Alert.alert("تعذر قراءة الملف",e?.message||"تحقق من صيغة Excel أو CSV");}finally{setExcelBusy(false);}};
 const confirmExcelImport=()=>{try{const result=bulkImportProducts(excelRows);setModal(null);setExcelRows([]);refresh();Alert.alert("نتيجة الاستيراد","تم استيراد أو تحديث "+result.imported+" منتج، وتم تخطي "+result.skipped+" صفاً.");}catch(e:any){Alert.alert("تعذر الاستيراد",e?.message||"حدث خطأ");}};
 const exportProductsExcel=async()=>{try{if(!products.length)throw new Error("لا توجد منتجات للتصدير");const rows=products.map(p=>({"اسم المنتج":p.name,"النوع":p.variant_name||"","الباركود":p.barcode||"","الرموز الإضافية":(p.barcodes_text||"").split(", ").filter((x:string)=>x&&x!==p.barcode).join(", "),"الباركود المشترك":p.shared_barcode||"","سعر البيع":Number(p.price||0)/100,"سعر الشراء":Number(p.cost||0)/100,"الكمية":Number(p.quantity||0),"الوحدة":unit(p.unit),"التصنيف":p.category||"","المورد":p.supplier||"","الحد الأدنى":Number(p.min_quantity||0),"كمية العرض":Number(p.offer_quantity||0),"سعر العرض":Number(p.offer_price||0)/100}));const sheet=XLSX.utils.json_to_sheet(rows);sheet["!cols"]=[{wch:24},{wch:16},{wch:17},{wch:22},{wch:17},{wch:14},{wch:14},{wch:10},{wch:12},{wch:16},{wch:18},{wch:12},{wch:12},{wch:12}];const workbook=XLSX.utils.book_new();XLSX.utils.book_append_sheet(workbook,sheet,"المنتجات");const base64=XLSX.write(workbook,{type:"base64",bookType:"xlsx"});const uri=(FileSystem.cacheDirectory||FileSystem.documentDirectory||"")+"makhzani-products.xlsx";await FileSystem.writeAsStringAsync(uri,base64,{encoding:FileSystem.EncodingType.Base64});if(await Sharing.isAvailableAsync())await Sharing.shareAsync(uri,{mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",dialogTitle:"تصدير منتجات مخزني"});else Alert.alert("تم التصدير",uri);}catch(e:any){Alert.alert("تعذر تصدير المنتجات",e?.message||"حدث خطأ");}};
 const printBarcodeLabels=async()=>{
  try{
   const list=getProducts();if(!list.length)throw new Error("لا توجد منتجات للطباعة");
   const labels:string[]=[];
   for(const p of list){
    let codes=String(p.barcodes_text||p.barcode||"").split(/[,،]/).map((x:string)=>x.trim()).filter(Boolean);
    let code=String(p.barcode||codes[0]||"");
    if(!/^\d{13}$/.test(code)){
     code=generateInternalBarcode();codes=Array.from(new Set([...codes,code]));
     saveProduct({id:p.id,name:p.name,variant_name:p.variant_name||"",shared_barcode:p.shared_barcode||"",supplier:p.supplier||"",
      price:Number(p.price),cost:Number(p.cost),quantity:Number(p.quantity),unit:p.unit||"piece",category:p.category||"",
      min_quantity:Number(p.min_quantity||0),barcodes:codes,offer_quantity:Number(p.offer_quantity||0),offer_price:Number(p.offer_price||0)});
    }
    labels.push('<div class="label"><div class="name">'+escapeHtml(p.name)+'</div>'+ean13Svg(code)+'<div class="digits">'+code+'</div></div>');
   }
   const pages:string[]=[];for(let i=0;i<labels.length;i+=44)pages.push('<div class="sheet">'+labels.slice(i,i+44).join("")+'</div>');
   const html='<html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial;color:#000}.sheet{width:210mm;height:297mm;padding:8mm;display:grid;grid-template-columns:repeat(4,48.5mm);grid-template-rows:repeat(11,25.4mm);page-break-after:always;break-after:page}.label{width:48.5mm;height:25.4mm;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding:1mm 1mm 0}.name{font-size:8pt;font-weight:bold;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:100%;height:4mm;line-height:4mm}.digits{font-size:6pt;letter-spacing:1.1px;height:3mm;line-height:3mm}</style></head><body>'+pages.join("")+'</body></html>';
   await Print.printAsync({html});refresh();
  }catch(e:any){Alert.alert("تعذرت طباعة الملصقات",e?.message||"حدث خطأ");}
 };
 const printInvoice=async(sale:any)=>{try{const items=getSaleDetails(sale.id);const rows=items.map((item:any)=>"<tr><td>"+escapeHtml(item.name)+"</td><td>"+item.quantity+"</td><td>"+money(item.unit_price)+"</td><td>"+money(item.line_total)+"</td></tr>").join("");const html="<html><head><meta charset='utf-8'><style>body{font-family:Arial;padding:24px;direction:rtl;color:#111}h1{text-align:center}table{width:100%;border-collapse:collapse;margin-top:20px}td,th{border:1px solid #aaa;padding:9px;text-align:center}.total{font-size:20px;font-weight:bold;margin-top:20px;text-align:left}</style></head><body><h1>"+escapeHtml(store)+"</h1><h3>فاتورة بيع</h3><p>رقم الفاتورة: "+escapeHtml(sale.invoice_number||String(sale.id))+"</p><p>التاريخ: "+escapeHtml(sale.created_at)+"</p><table><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>"+rows+"</table><p class='total'>الإجمالي: "+money(sale.total)+"</p><p>شكراً لزيارتكم</p></body></html>";await Print.printAsync({html});}catch(e:any){Alert.alert("تعذرت طباعة الفاتورة",e?.message||"حدث خطأ");}};
 const doLogin=()=>{const user=loginByPin(pin.trim());if(!user){Alert.alert("تعذر الدخول","رمز PIN غير صحيح أو الحساب موقوف");setPin("");return;}setEmployee(user);setPin("");setScreen("home");refresh();};
 const doLogout=()=>{Alert.alert("تسجيل الخروج","هل تريد الخروج من حسابك؟",[{text:"إلغاء",style:"cancel"},{text:"خروج",onPress:()=>{logoutEmployee();setEmployee(null);setPin("");setScreen("home");}}]);};
 const saveEmployeeForm=()=>{try{if(employee?.role!=="owner")throw new Error("هذه الوظيفة للمالك فقط");addEmployee(employeeForm.name,employeeForm.username,employeeForm.pin,employeeForm.role);setEmployeeForm({name:"",username:"",pin:"",role:"employee"});refresh();Alert.alert("تمت إضافة الموظف","أصبح بإمكانه الدخول برمز PIN الذي حددته");}catch(e:any){Alert.alert("تعذر إضافة الموظف",e?.message||"راجع البيانات");}};
 const toggleEmployee=(item:any)=>{Alert.alert(item.active?"إيقاف الموظف":"تفعيل الموظف",(item.active?"إيقاف ":"تفعيل ")+item.name+"؟",[{text:"إلغاء",style:"cancel"},{text:"متابعة",onPress:()=>{try{setEmployeeActive(item.id,!item.active);refresh();}catch(e:any){Alert.alert("تعذر التعديل",e?.message||"حدث خطأ");}}}]);};
 const submitInventory=()=>{try{const entries=products.map(p=>({product_id:p.id,counted_quantity:val(inventoryCounts[p.id]??String(p.quantity))}));saveInventoryCount(entries,countNotes);setCountNotes("");refresh();Alert.alert("اكتمل الجرد","تم تحديث كميات "+entries.length+" منتج");}catch(e:any){Alert.alert("تعذر حفظ الجرد",e?.message||"راجع الكميات");}};
 const submitPinChange=()=>{try{changeEmployeePin(oldPin,newPin);setOldPin("");setNewPin("");Alert.alert("تم تغيير PIN","تم حفظ رمز الدخول الجديد");}catch(e:any){Alert.alert("تعذر التغيير",e?.message||"راجع الرمز");}};
 const title=nav.find(x=>x.key===screen)?.label|| (screen==="settings"?"الإعدادات":screen==="inventory"?"الجرد":screen==="purchases"?"المشتريات":screen==="expenses"?"المصاريف":screen==="returns"?"المرتجعات":screen==="employees"?"الموظفون":screen==="audit"?"سجل العمليات":"مخزني");

 const home=()=> <View>
  <Text style={s.welcome}>مرحباً بك في {store}</Text>
  <View style={s.grid}>
   {[["مبيعات اليوم",money(dash.gross_today)],["ربح اليوم",money(dash.profit_today)],["المنتجات",String(dash.product_count||0)],["نقص المخزون",String(dash.low_stock||0)]].map((a,i)=><View key={i} style={s.metric}><Text style={s.metricTitle}>{a[0]}</Text><Text style={s.metricValue}>{a[1]}</Text></View>)}
  </View>
  <Panel title="كل وظائف المتجر"><View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between"}}>
   {[["🛒","بيع","sell","#E5F1FF"],["📦","المنتجات","products","#E5F8EC"],["📈","التقارير","reports","#FFF1D9"],["🧾","المشتريات","purchases","#F2E9FF"],["💸","المصاريف","expenses","#FFE9E8"],["↩️","المرتجعات","returns","#E7F8F7"],["📋","الجرد","inventory","#FFF4E5"],["👥","الموظفون","employees","#EAF0FF"],["🕵️","سجل العمليات","audit","#F1F1F1"],["⚙️","الإعدادات والنسخ","settings","#DDEBFF"],["🏷️","ملصقات الباركود","labels","#FFF0F5"],["🔄","تحديث البيانات","refresh","#E7F8EC"]].map(([emoji,label,key,bg])=><Pressable key={key} style={{width:"31%",minHeight:94,backgroundColor:bg,borderRadius:13,marginBottom:10,padding:10,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#ddd"}} onPress={()=>{if(employee?.role!=="owner"&&["purchases","expenses","employees","audit","settings","inventory"].includes(key)){Alert.alert("صلاحية غير متاحة","هذه الوظيفة متاحة للمالك فقط");return;}if(key==="labels"){printBarcodeLabels();return;}if(key==="refresh"){refresh();return;}setScreen(key as Screen);}}><Text style={{fontSize:27,marginBottom:6}}>{emoji}</Text><Text style={{fontSize:12,fontWeight:"900",color:"#111",textAlign:"center"}}>{label}</Text></Pressable>)}
  </View></Panel>
  <Panel title="تنبيهات المخزون">{products.filter(p=>Number(p.quantity)<=Number(p.min_quantity||0)).slice(0,8).map(p=><View key={p.id} style={s.row}><Text style={s.rowMain}>{p.name}</Text><Text style={s.rowInfo}>المتوفر {p.quantity}</Text></View>)}{!products.some(p=>Number(p.quantity)<=Number(p.min_quantity||0))&&<Empty label="لا توجد تنبيهات حالياً"/>}</Panel>
  <Panel title="آخر الفواتير">{sales.slice(0,5).map(x=><View key={x.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{x.invoice_number||"فاتورة "+x.id}</Text><Text style={s.small}>{x.created_at}</Text></View><View style={{alignItems:"flex-end"}}><Text style={s.rowMain}>{money(x.total-x.returned_total)}</Text><Pressable onPress={()=>printInvoice(x)}><Text style={s.small}>طباعة / PDF</Text></Pressable></View></View>)}{!sales.length&&<Empty label="لا توجد مبيعات بعد"/>}</Panel>
 </View>;
 
const sell=()=> <View>
  <Panel title="بيع سريع">
   <Field label="باركود أو اسم المنتج" value={scan} onChangeText={setScan} onSubmitEditing={()=>{const q=scan.trim();const found=searchProducts(q).filter((p:any)=>(p.barcodes_text||"").split(", ").includes(q)||p.barcode===q||p.name.toLowerCase().includes(q.toLowerCase()));if(found.length===1){addToCart(found[0]);setScan("");}else if(found.length===0){Alert.alert("غير موجود","لم نعثر على المنتج.");}}} placeholder="ابحث أو امسح الباركود"/>
   <Btn title="📷 مسح بالكاميرا" light onPress={()=>openCamera("sell")}/>
   {scan?searchProducts(scan).slice(0,5).map(p=><Pressable key={p.id} style={s.row} onPress={()=>{addToCart(p);setScan("");}}><View style={{flex:1}}><Text style={s.rowMain}>{p.name}</Text><Text style={s.small}>متوفر: {p.quantity}</Text></View><Text style={s.rowMain}>{money(p.price)} ＋</Text></Pressable>):null}
  </Panel>
  <Panel title={"السلة الحالية · "+(active?.items?.length||0)}>
   {(active?.items||[]).map(l=>{const p=products.find(x=>x.id===l.product_id);if(!p)return null;return <View key={l.product_id} style={s.cartRow}><View style={{flex:1}}><Text style={s.rowMain}>{p.name}</Text><Text style={s.small}>{money(p.price)} × {l.quantity} {unit(p.unit)}</Text></View><Pressable style={s.qty} onPress={()=>changeQty(p.id,-1)}><Text style={s.qtyText}>−</Text></Pressable><Text style={s.rowMain}>{l.quantity}</Text><Pressable style={s.qty} onPress={()=>changeQty(p.id,1)}><Text style={s.qtyText}>＋</Text></Pressable></View>;})}
   {!active?.items?.length?<Empty label="امسح الباركود لإضافة المنتجات"/>:null}
   <View style={s.totalRow}><Text style={s.totalLabel}>المجموع</Text><Text style={s.total}>{money(total)}</Text></View>
   <Btn title="إتمام البيع" disabled={!active?.items?.length} onPress={finishSale}/>
   <Pressable onPress={()=>setSellExtras(v=>!v)} style={{padding:10,alignItems:"center"}}><Text style={{fontSize:13,fontWeight:"700",color:"#333"}}>{sellExtras?"إخفاء خيارات البيع ▲":"الخصم · الدفع · البيع بالوزن ▼"}</Text></Pressable>
   {sellExtras?<View><Field label="خصم الفاتورة (سنتيم)" value={String(active?.discount||"")} keyboardType="decimal-pad" onChangeText={(v:string)=>{if(active)mutateCart({...active,discount:Math.max(0,val(v))});}}/>
    <Text style={s.label}>طريقة الدفع</Text><View style={s.wrap}><Choice label="نقداً" active={payment==="cash"} onPress={()=>setPayment("cash")}/><Choice label="بريدي موب" active={payment==="baridimob"} onPress={()=>setPayment("baridimob")}/><Choice label="أخرى" active={payment==="other"} onPress={()=>setPayment("other")}/></View>
    <Panel title="بيع بالوزن أو بمبلغ"><View style={s.wrap}>{products.filter(p=>p.unit==="kg"||p.unit==="liter").map(p=><Choice key={p.id} label={p.name} active={amountProduct===p.id} onPress={()=>setAmountProduct(p.id)}/>)}</View><Field label="مبلغ البيع بالسنتيم" value={amountToSell} keyboardType="decimal-pad" onChangeText={setAmountToSell}/><Btn title="أضف حسب المبلغ" onPress={addByAmount}/></Panel>
   </View>:null}
  </Panel>
  <Pressable onPress={()=>setCartListOpen(v=>!v)} style={{padding:12,alignItems:"center",borderWidth:1,borderColor:"#bbb",borderRadius:10,marginBottom:10}}><Text style={{fontWeight:"800",color:"#111"}}>{cartListOpen?"إخفاء السلال ▲":"سلال متعددة / سلة جديدة ▼"}</Text></Pressable>
  {cartListOpen?<Panel title="السلال المفتوحة"><ScrollView horizontal>{carts.map(c=><Choice key={c.id} label={c.name+" ("+c.items.length+")"} active={c.id===activeId} onPress={()=>setActiveId(c.id)}/>)}</ScrollView><Btn title="+ سلة جديدة" light onPress={()=>{const id=String(Date.now());persist([...carts,{id,name:"السلة "+(carts.length+1),items:[]}]);setActiveId(id);}}/></Panel>:null}
 </View>;
 const productScreen=()=>{const list=products.filter(p=>(p.name+" "+(p.variant_name||"")+" "+(p.barcodes_text||"")+" "+(p.shared_barcode||"")+" "+(p.category||"")+" "+(p.supplier||"")).toLowerCase().includes(search.toLowerCase()));return <View>{employee?.role==="owner"?<><Btn title="+ إضافة منتج" onPress={()=>openProduct()}/><Btn title="استيراد منتجات من Excel / CSV" light disabled={excelBusy} onPress={openExcelImport}/><Btn title="تصدير قائمة المنتجات إلى Excel" light onPress={exportProductsExcel}/><Btn title="طباعة ملصقات الباركود A4 · 44 ملصقاً للصفحة" light onPress={printBarcodeLabels}/></>:null}<Field label="بحث في المنتجات" value={search} onChangeText={setSearch}/><Text style={s.small}>عدد المنتجات: {list.length}</Text>{list.map(p=><Panel key={p.id}><View style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{p.name}</Text><Text style={s.small}>{p.category||"بدون تصنيف"} · {p.variant_name||""} · {unit(p.unit)}</Text><Text style={s.small}>المورد: {p.supplier||"غير محدد"}</Text></View><Text style={s.rowMain}>{money(p.price)}</Text></View><View style={s.row}><Text style={s.rowInfo}>التكلفة {money(p.cost)}</Text><Text style={s.rowInfo}>المخزون {p.quantity}</Text></View><Text style={s.small}>الباركود: {p.barcodes_text||"غير متوفر"} · المشترك: {p.shared_barcode||"لا يوجد"}</Text>{employee?.role==="owner"?<View style={s.wrap}><Btn title="تعديل" light onPress={()=>openProduct(p)}/><Btn title="حذف" light onPress={()=>Alert.alert("حذف المنتج","سيختفي من القائمة مع الاحتفاظ بسجلاته.",[{text:"إلغاء",style:"cancel"},{text:"حذف",style:"destructive",onPress:()=>{removeProduct(p.id);refresh();}}])}/></View>:null}</Panel>)}{!list.length&&<Empty label="لا توجد منتجات مطابقة"/>}</View>;};

 const purchaseScreen=()=> <View><Btn title="+ تسجيل شراء" onPress={openBuy}/><Panel title="آخر المشتريات">{purchases.map(x=><View key={x.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{x.supplier||"مورد غير محدد"}</Text><Text style={s.small}>{x.created_at}</Text></View><Text style={s.rowMain}>{money(x.total)}</Text></View>)}{!purchases.length&&<Empty label="لا توجد مشتريات"/>}</Panel><Panel title="تحديث التكلفة"><Text style={s.info}>الشراء يزيد المخزون تلقائياً ويحدّث متوسط تكلفة الوحدة للمنتج.</Text></Panel></View>;
 const expenseScreen=()=> <View><Btn title="+ تسجيل مصروف" onPress={()=>{setExp({amount:"",note:"",category:"عام"});setModal("expense");}}/><Panel title="سجل المصاريف">{expenses.map(x=><View key={x.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{x.note||x.category||"مصروف"}</Text><Text style={s.small}>{x.created_at} · {x.category}</Text></View><Text style={s.rowMain}>{money(x.amount)}</Text></View>)}{!expenses.length&&<Empty label="لا توجد مصاريف مسجلة"/>}</Panel></View>;
 const returnScreen=()=> <Panel title="اختر الفاتورة"><Text style={s.info}>يمكن إرجاع الكمية المباعة فقط، ويعاد إدخالها إلى المخزون.</Text>{sales.map(x=><View key={x.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{x.invoice_number||"فاتورة "+x.id}</Text><Text style={s.small}>{x.created_at} · {money(x.total)}</Text></View><Btn title="إرجاع" light onPress={()=>openReturn(x)}/></View>)}{!sales.length&&<Empty label="لا توجد فواتير"/>}</Panel>;
 const reportScreen=()=> <View><View style={s.wrap}><Choice label="اليوم" active={period==="today"} onPress={()=>setPeriod("today")}/><Choice label="الشهر" active={period==="month"} onPress={()=>setPeriod("month")}/><Choice label="كل المدة" active={period==="all"} onPress={()=>setPeriod("all")}/></View><View style={s.grid}>{[["إجمالي المبيعات",money(report.gross)],["المرتجعات",money(report.returns)],["صافي المبيعات",money(report.netSales)],["الربح بعد المرتجعات",money(report.profit)],["المصاريف",money(report.expenses)],["صافي الربح",money(report.netProfit)]].map((a,i)=><View key={i} style={s.metric}><Text style={s.metricTitle}>{a[0]}</Text><Text style={s.metricValue}>{a[1]}</Text></View>)}</View><Panel title="أكثر المنتجات ربحاً">{getTopProfitableProducts(period,10).map((p:any,i:number)=><View key={p.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{i+1}. {p.name}</Text><Text style={s.small}>الكمية المباعة: {Number(p.sold_quantity||0).toFixed(2)} · المبيعات الصافية: {money(p.net_sales)}</Text></View><Text style={s.rowMain}>{money(p.profit)}</Text></View>)}{!getTopProfitableProducts(period,10).length&&<Empty label="لا توجد بيانات مبيعات لهذه الفترة"/>}</Panel><Panel title="طريقة الحساب"><Text style={s.info}>صافي المبيعات = إجمالي المبيعات ناقص المرتجعات. الربح = هامش البيع بعد طرح تكلفة المنتجات المرتجعة. صافي الربح = الربح ناقص المصاريف.</Text></Panel></View>;

 const employeesScreen=()=> <View>
  <Panel title="المستخدمون الحاليون">{employees.map(item=><View key={item.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{item.name}</Text><Text style={s.small}>{item.username} · {item.role==="owner"?"مالك":"موظف"} · {item.active?"نشط":"موقوف"}</Text></View>{item.id!==employee?.id&&<Btn title={item.active?"إيقاف":"تفعيل"} light onPress={()=>toggleEmployee(item)}/>}</View>)}{!employees.length&&<Empty label="لا يوجد مستخدمون"/>}</Panel>
  <Panel title="إضافة موظف أو مالك"><Field label="الاسم" value={employeeForm.name} onChangeText={(v:string)=>setEmployeeForm({...employeeForm,name:v})}/><Field label="اسم المستخدم" value={employeeForm.username} onChangeText={(v:string)=>setEmployeeForm({...employeeForm,username:v})}/><Field label="رمز PIN من 4 إلى 8 أرقام" value={employeeForm.pin} keyboardType="number-pad" onChangeText={(v:string)=>setEmployeeForm({...employeeForm,pin:v.replace(/\D/g,"").slice(0,8)})}/><View style={s.wrap}><Choice label="موظف" active={employeeForm.role==="employee"} onPress={()=>setEmployeeForm({...employeeForm,role:"employee"})}/><Choice label="مالك" active={employeeForm.role==="owner"} onPress={()=>setEmployeeForm({...employeeForm,role:"owner"})}/></View><Btn title="إضافة المستخدم" disabled={!employeeForm.name.trim()||!employeeForm.username.trim()||employeeForm.pin.length<4} onPress={saveEmployeeForm}/></Panel>
 </View>;
 const inventoryScreen=()=> <View><Panel title="جرد المخزون"><Text style={s.info}>أدخل الكمية الفعلية لكل منتج. عند الاعتماد تُسجل الفروقات ويُحدّث المخزون.</Text>{products.map(p=><View key={p.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{p.name}</Text><Text style={s.small}>المسجل: {p.quantity} {unit(p.unit)}</Text></View><View style={{width:95}}><TextInput style={s.input} keyboardType="decimal-pad" textAlign="center" value={inventoryCounts[p.id]??String(p.quantity)} onChangeText={v=>setInventoryCounts({...inventoryCounts,[p.id]:v})}/></View></View>)}{!products.length&&<Empty label="أضف منتجات قبل الجرد"/>}<Field label="ملاحظات الجرد" value={countNotes} onChangeText={setCountNotes}/><Btn title="اعتماد الجرد وتحديث المخزون" disabled={!products.length} onPress={submitInventory}/></Panel><Panel title="عمليات الجرد السابقة">{getInventoryCounts(30).map((x:any)=><View key={x.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{x.employee_name}</Text><Text style={s.small}>{x.created_at} · {x.notes}</Text></View></View> )}</Panel></View>;
 const auditScreen=()=> <Panel title="سجل العمليات">{auditRows.map(item=><View key={item.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{item.action}</Text><Text style={s.small}>{item.employee_name} · {item.created_at}</Text><Text style={s.small}>{item.details}</Text></View></View>)}{!auditRows.length&&<Empty label="لا توجد عمليات مسجلة"/>}</Panel>;
 const settingsScreen=()=> <View><Panel title="الحساب الحالي"><Text style={s.rowMain}>{employee?.name} · {employee?.role==="owner"?"مالك":"موظف"}</Text><Btn title="تسجيل الخروج" light onPress={doLogout}/></Panel><Panel title="تغيير رمز PIN"><Field label="الرمز الحالي" value={oldPin} keyboardType="number-pad" onChangeText={setOldPin}/><Field label="الرمز الجديد (4 إلى 8 أرقام)" value={newPin} keyboardType="number-pad" onChangeText={setNewPin}/><Btn title="حفظ PIN الجديد" onPress={submitPinChange}/></Panel>{employee?.role==="owner"?<Panel title="المتجر"><Field label="اسم المتجر" value={store} onChangeText={setStore}/><Btn title="حفظ" onPress={()=>{setSetting("store_name",store.trim()||"مخزني");Alert.alert("تم","تم حفظ اسم المتجر");}}/></Panel>:null}{employee?.role==="owner"?<Panel title="النسخ الاحتياطي والاستعادة"><Text style={s.info}>أنشئ ملف نسخة احتياطية يحتوي المنتجات والباركودات والفواتير والمشتريات والمصاريف والمرتجعات والإعدادات. من نافذة المشاركة اختر Google Drive لحفظه في حسابك.</Text><Btn title="إنشاء نسخة احتياطية ومشاركتها" onPress={backupExport}/><Btn title="استعادة نسخة احتياطية" light onPress={backupRestore}/><Btn title="استعادة نسخة الأمان قبل آخر تنزيل سحابي" light onPress={restoreSafetyBackup}/><Text style={s.small}>الاستعادة تستبدل محتوى التطبيق الحالي بمحتوى النسخة المختارة.</Text></Panel>:null}{employee?.role==="owner"?cloudSyncScreen():<Panel title="المزامنة"><Text style={s.info}>ربط السحابة وإدارة خط الأساس متاحان لحساب المالك.</Text></Panel>}</View>;

 
 const moreScreen=()=> <View><Panel title="وظائف المتجر"><Text style={s.info}>اختر الوظيفة التي تحتاجها. جعلنا القائمة الرئيسية بسيطة، ووضعنا بقية الوظائف هنا.</Text>{[["المشتريات","purchases"],["المصاريف","expenses"],["المرتجعات","returns"],["الجرد","inventory"],["الموظفون","employees"],["سجل العمليات","audit"],["الإعدادات والنسخ الاحتياطي","settings"]].map(([label,key])=><Btn key={key} title={label} light onPress={()=>{if(employee?.role!=="owner"&&["purchases","expenses","employees","audit"].includes(key)){Alert.alert("صلاحية غير متاحة","هذه الوظيفة متاحة للمالك فقط");return;}setScreen(key as Screen);}}/>)}</Panel></View>;
if(ready&&!employee) return <View style={s.app}><StatusBar style="dark"/><View style={{flex:1,justifyContent:"center",padding:24}}><Text style={[s.brand,{textAlign:"center",fontSize:30,marginBottom:8}]}>مخزني</Text><Text style={[s.info,{textAlign:"center",marginBottom:28}]}>إدارة المتجر والمبيعات والمخزون</Text><Panel title="تسجيل الدخول"><Field label="رمز PIN" value={pin} keyboardType="number-pad" onChangeText={(v:string)=>setPin(v.replace(/\\D/g,"").slice(0,8))} placeholder="أدخل رمز الدخول"/><Btn title="دخول" disabled={pin.length<4} onPress={doLogin}/><Text style={s.small}>رمز المالك الأولي: 1234 · غيّره من الإعدادات بعد الدخول.</Text></Panel></View></View>;
 return <View style={s.app}><StatusBar style="dark"/><View style={s.header}><View style={{flex:1}}><Text style={s.brand}>{store}</Text><Text style={s.small}>{title}</Text></View><Pressable onPress={refresh} style={s.refresh}><Text style={s.rowMain}>تحديث</Text></Pressable></View><ScrollView style={s.body} contentContainerStyle={{paddingBottom:24}} keyboardShouldPersistTaps="handled">{!ready?<Empty label="يتم تجهيز قاعدة البيانات..."/>:screen==="home"?home():screen==="sell"?sell():screen==="products"?productScreen():screen==="purchases"?purchaseScreen():screen==="expenses"?expenseScreen():screen==="returns"?returnScreen():screen==="reports"?reportScreen():screen==="inventory"?inventoryScreen():screen==="employees"?employeesScreen():screen==="audit"?auditScreen():screen==="more"?moreScreen():settingsScreen()}</ScrollView><ScrollView horizontal style={s.nav} contentContainerStyle={s.navContent} showsHorizontalScrollIndicator={false}>{nav.map(n=><Pressable key={n.key} onPress={()=>{if(employee?.role!=="owner"&&["employees","audit","purchases","expenses"].includes(n.key)){Alert.alert("صلاحية غير متاحة","هذه الوظيفة متاحة للمالك فقط");return;}setScreen(n.key);setSearch("");}} style={[s.navTab,screen===n.key&&s.navSelected]}><Text style={[s.navText,screen===n.key&&{color:"#fff"}]}>{({home:"⌂ ",sell:"▣ ",products:"▤ ",reports:"▥ ",more:"⋯ "}[n.key]||"")+n.label}</Text></Pressable>)}</ScrollView>

 <Modal visible={modal!==null} transparent animationType="slide" onRequestClose={()=>setModal(null)}><KeyboardAvoidingView style={s.shade} behavior={Platform.OS==="ios"?"padding":undefined}><View style={s.modal}><View style={s.modalTop}><Text style={s.modalTitle}>{modal==="product"?(edit?"تعديل المنتج":"إضافة منتج"):modal==="purchase"?"تسجيل شراء":modal==="expense"?"تسجيل مصروف":"إرجاع منتجات"}</Text><Pressable onPress={()=>setModal(null)}><Text style={s.small}>إغلاق ✕</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled">
 {modal==="product"&&<View><Field label="اسم المنتج" value={pf.name} onChangeText={(v:string)=>setPf({...pf,name:v})}/><View style={{flexDirection:"row",gap:8,marginBottom:9}}><Btn title="تصوير المنتج" light onPress={takeProductPhoto}/><Btn title="اختيار صورة من الهاتف" light onPress={chooseProductPhoto}/></View>{pf.imageUri?<Image source={{uri:pf.imageUri}} style={{width:"100%",height:150,resizeMode:"contain",marginBottom:10}}/>:null}<Field label="الصنف الفرعي / النوع" value={pf.variant} onChangeText={(v:string)=>setPf({...pf,variant:v})}/><Field label="المورد الأساسي" value={pf.supplier} onChangeText={(v:string)=>setPf({...pf,supplier:v})}/><Field label="الباركود المشترك (اختياري)" value={pf.sharedBarcode} onChangeText={(v:string)=>setPf({...pf,sharedBarcode:v})}/><Btn title="مسح الباركود المشترك بالكاميرا" light onPress={()=>openCamera("shared")}/><View style={s.two}><View style={{flex:1}}><Field label="سعر البيع (سنتيم)" value={pf.price} keyboardType="decimal-pad" onChangeText={(v:string)=>setPf({...pf,price:v})}/></View><View style={{flex:1}}><Field label="سعر الشراء (سنتيم)" value={pf.cost} keyboardType="decimal-pad" onChangeText={(v:string)=>setPf({...pf,cost:v})}/></View></View><View style={s.two}><View style={{flex:1}}><Field label="الكمية" value={pf.quantity} keyboardType="decimal-pad" onChangeText={(v:string)=>setPf({...pf,quantity:v})}/></View><View style={{flex:1}}><Field label="حد التنبيه" value={pf.min} keyboardType="decimal-pad" onChangeText={(v:string)=>setPf({...pf,min:v})}/></View></View><Field label="التصنيف" value={pf.category} onChangeText={(v:string)=>setPf({...pf,category:v})}/><Text style={s.label}>وحدة البيع</Text><View style={s.wrap}>{[["piece","قطعة"],["kg","كغ"],["liter","لتر"],["pack","حزمة"]].map(([v,l])=><Choice key={v} label={l} active={pf.unit===v} onPress={()=>setPf({...pf,unit:v})}/>)}</View><Field label="باركودات متعددة، افصل بفاصلة" value={pf.codes} onChangeText={(v:string)=>setPf({...pf,codes:v})}/><Btn title="قراءة باركود بالكاميرا" light onPress={()=>openCamera("product")}/><Btn title="توليد باركود داخلي" light onPress={()=>setPf({...pf,codes:[pf.codes,generateInternalBarcode()].filter(Boolean).join(", ")})}/><View style={s.two}><View style={{flex:1}}><Field label="كمية العرض" value={pf.offerQty} keyboardType="decimal-pad" onChangeText={(v:string)=>setPf({...pf,offerQty:v})}/></View><View style={{flex:1}}><Field label="سعر العرض" value={pf.offerPrice} keyboardType="decimal-pad" onChangeText={(v:string)=>setPf({...pf,offerPrice:v})}/></View></View><Btn title="حفظ المنتج" onPress={saveProductForm}/></View>}
 {modal==="purchase"&&<View><Field label="اسم المورد (اختياري)" value={buy.supplier} onChangeText={(v:string)=>setBuy({...buy,supplier:v})}/><Text style={s.info}>أدخل الكمية وسعر الشراء لكل صنف في الفاتورة. اترك الكمية صفراً للأصناف غير المشتراة.</Text>{products.map(p=><View key={p.id} style={s.panel}><Text style={s.rowMain}>{p.name} · المخزون الحالي {p.quantity}</Text><View style={s.two}><View style={{flex:1}}><Field label="كمية الشراء" value={buy.quantities?.[p.id]||""} keyboardType="decimal-pad" onChangeText={(v:string)=>setBuy((old:any)=>({...old,quantities:{...old.quantities,[p.id]:v}}))}/></View><View style={{flex:1}}><Field label="سعر الوحدة (سنتيم)" value={buy.costs?.[p.id]??String(p.cost||0)} keyboardType="decimal-pad" onChangeText={(v:string)=>setBuy((old:any)=>({...old,costs:{...old.costs,[p.id]:v}}))}/></View></View></View>)}<Btn title="حفظ فاتورة المشتريات وتحديث المخزون" onPress={saveBuy}/></View>}
 {modal==="expense"&&<View><Field label="المبلغ (سنتيم)" value={exp.amount} keyboardType="decimal-pad" onChangeText={(v:string)=>setExp({...exp,amount:v})}/><Field label="نوع المصروف" value={exp.category} onChangeText={(v:string)=>setExp({...exp,category:v})}/><Field label="ملاحظة" value={exp.note} onChangeText={(v:string)=>setExp({...exp,note:v})}/><Btn title="حفظ المصروف" onPress={saveExpense}/></View>}
 {modal==="excel"&&<View><Text style={s.info}>الملف: {excelFileName} · عدد الصفوف المقبولة: {excelRows.length}</Text><Text style={s.info}>ستُضاف المنتجات الجديدة وتُحدّث المنتجات المتطابقة بالباركود. لن تُحذف المنتجات الحالية. أسعار ملف Excel تُقرأ بالدينار وتُحوّل داخلياً إلى السنتيم.</Text><Panel title="معاينة أول المنتجات">{excelRows.slice(0,8).map((p:any,i:number)=><View key={i} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{p.name}</Text><Text style={s.small}>{p.barcodes?.[0]||"بدون باركود"} · الكمية {p.quantity}</Text></View><Text style={s.rowMain}>{money(p.price)}</Text></View>)}</Panel><Btn title={"تأكيد استيراد "+excelRows.length+" منتج"} disabled={!excelRows.length} onPress={confirmExcelImport}/><Btn title="إلغاء" light onPress={()=>{setModal(null);setExcelRows([]);}}/></View>}{modal==="return"&&returnSale&&<View><Text style={s.info}>الفاتورة {returnSale.invoice_number} · {money(returnSale.total)}</Text>{getSaleDetails(returnSale.id).map((item:any)=>{const remaining=Number(item.quantity)-Number(item.returned_quantity);return <View key={item.id} style={s.row}><View style={{flex:1}}><Text style={s.rowMain}>{item.name}</Text><Text style={s.small}>المتاح للإرجاع {remaining}</Text></View><View style={{width:90}}><TextInput style={s.input} placeholder="0" keyboardType="decimal-pad" textAlign="center" value={returnValues[item.id]||""} onChangeText={v=>setReturnValues({...returnValues,[item.id]:v})}/></View></View>;})}<Field label="سبب الإرجاع" value={returnNote} onChangeText={setReturnNote}/><Btn title="تأكيد المرتجع وإعادة المخزون" onPress={saveReturn}/></View>}
 </ScrollView></View></KeyboardAvoidingView></Modal>
 <Modal visible={cameraOpen} animationType="slide" onRequestClose={()=>setCameraOpen(false)}><View style={{flex:1,backgroundColor:"#000"}}><View style={{padding:18,backgroundColor:"#fff",flexDirection:"row",justifyContent:"space-between"}}><Text style={{fontSize:17,fontWeight:"800",color:"#000"}}>قراءة الباركود</Text><Pressable onPress={()=>setCameraOpen(false)}><Text style={{color:"#000"}}>إغلاق ✕</Text></Pressable></View>{cameraPermission?.granted&&cameraMounted?<CameraView style={{flex:1}} active={cameraOpen} facing="back" barcodeScannerSettings={{barcodeTypes:["ean13","ean8","upc_a","upc_e","code128","code39","qr"]}} onCameraReady={()=>setCameraReady(true)} onBarcodeScanned={cameraReady?handleBarcode:undefined}/>:<View style={{flex:1,justifyContent:"center",alignItems:"center",padding:24}}><Text style={{color:"#fff",marginBottom:15}}>{cameraPermission?.granted?"جاري تشغيل الكاميرا...":"نحتاج إذن الكاميرا لقراءة الباركود"}</Text>{!cameraPermission?.granted?<Pressable onPress={()=>requestCameraPermission()} style={{backgroundColor:"#fff",padding:13,borderRadius:8}}><Text style={{color:"#000"}}>السماح بالكاميرا</Text></Pressable>:null}</View>}</View></Modal>
 </View>;
}
function escapeHtml(value:any){return String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\x27/g,"&#39;");}

const s=StyleSheet.create({
 app:{flex:1,backgroundColor:"#fff"},header:{paddingTop:46,paddingHorizontal:15,paddingBottom:12,borderBottomWidth:1,borderColor:"#ddd",flexDirection:"row",alignItems:"center"},brand:{fontSize:23,fontWeight:"900",color:"#000",textAlign:"right"},small:{fontSize:11,color:"#666",textAlign:"right",marginTop:3},refresh:{borderWidth:1,borderColor:"#333",borderRadius:8,padding:9},body:{flex:1,paddingHorizontal:12,paddingTop:12},welcome:{fontSize:19,fontWeight:"800",color:"#111",textAlign:"right",marginBottom:12},
 grid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",marginBottom:10},metric:{width:"48.5%",minHeight:78,borderWidth:1,borderColor:"#ddd",borderRadius:11,padding:10,marginBottom:8,justifyContent:"center"},metricTitle:{fontSize:11,color:"#555",textAlign:"right"},metricValue:{fontSize:17,fontWeight:"900",color:"#000",textAlign:"right",marginTop:7},
 panel:{borderWidth:1,borderColor:"#ddd",borderRadius:11,padding:11,marginBottom:10,backgroundColor:"#fff"},panelTitle:{fontSize:15,fontWeight:"800",color:"#000",textAlign:"right",marginBottom:9},wrap:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",marginVertical:4},shortcut:{width:"31.5%",minHeight:46,borderWidth:1,borderColor:"#333",borderRadius:8,justifyContent:"center",alignItems:"center",marginRight:5,marginBottom:5},shortcutText:{fontWeight:"700",fontSize:12,color:"#000"},
 btn:{paddingVertical:12,paddingHorizontal:13,backgroundColor:"#111",borderRadius:8,alignItems:"center",justifyContent:"center",marginVertical:5},btnLight:{backgroundColor:"#fff",borderWidth:1,borderColor:"#333"},btnText:{fontSize:13,fontWeight:"800",color:"#fff"},field:{marginBottom:9},label:{fontSize:12,fontWeight:"700",color:"#444",textAlign:"right",marginBottom:5},input:{borderWidth:1,borderColor:"#bbb",borderRadius:8,padding:10,fontSize:14,color:"#000",backgroundColor:"#fff"},choice:{borderWidth:1,borderColor:"#bbb",borderRadius:8,paddingVertical:9,paddingHorizontal:11,marginRight:5,marginBottom:5},choiceOn:{backgroundColor:"#111",borderColor:"#111"},choiceLabel:{fontSize:12,color:"#222",fontWeight:"700"},
 row:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:9,borderBottomWidth:1,borderColor:"#eee"},rowMain:{fontSize:13,fontWeight:"800",color:"#111",textAlign:"right"},rowInfo:{fontSize:11,color:"#555"},empty:{fontSize:12,color:"#777",textAlign:"center",paddingVertical:18},info:{fontSize:12,color:"#444",textAlign:"right",lineHeight:21},hint:{fontSize:11,color:"#666",textAlign:"right",paddingTop:4},
 cartRow:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:9,borderBottomWidth:1,borderColor:"#eee"},qty:{width:31,height:31,borderWidth:1,borderColor:"#444",borderRadius:7,alignItems:"center",justifyContent:"center"},qtyText:{fontSize:19,fontWeight:"800",color:"#000"},qtyInput:{width:62,borderWidth:1,borderColor:"#bbb",borderRadius:7,padding:6,textAlign:"center",color:"#000",fontSize:12},totalRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",borderTopWidth:1,borderColor:"#ddd",paddingVertical:13,marginTop:5},totalLabel:{fontSize:15,fontWeight:"800",color:"#000"},total:{fontSize:20,fontWeight:"900",color:"#000"},nav:{height:76,borderTopWidth:1,borderColor:"#ddd",flexGrow:0,flexShrink:0},navContent:{flexDirection:"row",alignItems:"center",paddingHorizontal:5,paddingTop:3,paddingBottom:16},navTab:{minWidth:82,alignItems:"center",paddingVertical:6,paddingHorizontal:10,borderRadius:7,marginHorizontal:3},navSelected:{backgroundColor:"#111"},navText:{fontSize:10,fontWeight:"700",color:"#444"},
 shade:{flex:1,backgroundColor:"rgba(0,0,0,.45)",justifyContent:"flex-end"},modal:{backgroundColor:"#fff",maxHeight:"93%",borderTopLeftRadius:17,borderTopRightRadius:17,padding:14},modalTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:13},modalTitle:{fontSize:17,fontWeight:"900",color:"#000"},two:{flexDirection:"row",gap:8}
});
