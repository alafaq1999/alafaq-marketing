const $ = id => document.getElementById(id);
let auth, db, currentUser=null, currentProfile=null, isAdmin=false;
let allProducts=[], allLeads=[], allCommissions=[], allPayouts=[], allUsers=[];
const money = n => (Number(n)||0).toLocaleString("en-US")+" د.ع";
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(msg){$("toast").textContent=msg;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),3200)}
function msg(id,text,isError=false){$(id).textContent=text;$(id).style.color=isError?"#b42318":"#16845b"}
function show(view){["authView","pendingView","dashboardView"].forEach(x=>$(x).classList.toggle("hidden",x!==view));$("logoutBtn").classList.toggle("hidden",view==="authView")}
function tab(name){document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));$("loginForm").classList.toggle("hidden",name!=="login");$("registerForm").classList.toggle("hidden",name!=="register");msg("authMessage","")}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>tab(b.dataset.tab)));

async function start(){
  const c=window.FIREBASE_CONFIG;
  if(!c || String(c.apiKey).includes("ضع_")){msg("authMessage","أكمل إعداد firebase-config.js أولاً.",true);return}
  try{firebase.initializeApp(c);auth=firebase.auth();db=firebase.firestore();
    $("loginForm").addEventListener("submit",login);
    $("registerForm").addEventListener("submit",register);
    $("leadForm").addEventListener("submit",submitLead);
    $("productForm").addEventListener("submit",addProduct);
    $("payoutForm").addEventListener("submit",addPayout);
    $("logoutBtn").onclick=logout;$("pendingLogout").onclick=logout;
    $("copyCode").onclick=()=>copy($("myCode").textContent);
    $("copyLink").onclick=()=>copy($("myLink").textContent);
    auth.onAuthStateChanged(async user=>{
      currentUser=user;
      if(!user){currentProfile=null;show("authView");return}
      try{
        const snap=await db.collection("users").doc(user.uid).get();
        if(!snap.exists){await auth.signOut();msg("authMessage","لم يتم العثور على ملف الحساب. تواصل مع الإدارة.",true);return}
        currentProfile=snap.data();isAdmin=currentProfile.role==="admin";
        if(isAdmin || currentProfile.status==="approved"){await loadDashboard()}
        else show("pendingView");
      }catch(e){toast("تعذر تحميل الحساب: "+e.message)}
    });
  }catch(e){msg("authMessage","خطأ في إعداد Firebase: "+e.message,true)}
}
async function login(e){e.preventDefault();msg("authMessage","جارٍ تسجيل الدخول...");try{await auth.signInWithEmailAndPassword($("loginEmail").value.trim(),$("loginPassword").value)}catch(e){msg("authMessage",friendly(e),true)}}
async function register(e){
 e.preventDefault();const name=$("regName").value.trim(),phone=$("regPhone").value.trim(),gov=$("regGovernorate").value,email=$("regEmail").value.trim(),password=$("regPassword").value;
 msg("authMessage","جارٍ إنشاء الحساب...");
 let cred;
 try{
  cred=await auth.createUserWithEmailAndPassword(email,password);
  const code="AFAQ"+Math.random().toString(10).slice(2,8);
  await db.collection("users").doc(cred.user.uid).set({name,phone,governorate:gov,email,code,role:"marketer",status:"pending",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
  await auth.signOut();tab("login");msg("authMessage","تم إرسال طلبك بنجاح. انتظر موافقة الإدارة.");
 }catch(e){if(cred?.user){try{await cred.user.delete()}catch(_){}}msg("authMessage",friendly(e),true)}
}
async function logout(){await auth.signOut()}
function friendly(e){const m=e.code||e.message||"";return ({ "auth/email-already-in-use":"هذا البريد مسجل مسبقاً.","auth/weak-password":"كلمة المرور يجب أن تكون 6 أحرف على الأقل.","auth/invalid-email":"البريد الإلكتروني غير صحيح.","auth/invalid-credential":"البريد أو كلمة المرور غير صحيحة.","permission-denied":"ليست لديك صلاحية لتنفيذ هذه العملية."})[m]||m}
async function loadDashboard(){
 show("dashboardView");$("welcomeName").textContent="أهلاً "+(currentProfile.name||"بك");$("adminNotice").classList.toggle("hidden",!isAdmin);
 $("adminArea").classList.toggle("hidden",!isAdmin);$("marketerArea").classList.toggle("hidden",isAdmin);
 if(!isAdmin){$("myCode").textContent=currentProfile.code||"—";const link=location.origin+location.pathname+"?ref="+encodeURIComponent(currentProfile.code||"");$("myLink").textContent=link}
 await refreshData();
}
async function refreshData(){
 try{
  const [p,l,c,py]=await Promise.all([
   db.collection("products").where("active","==",true).get(),
   isAdmin?db.collection("leads").orderBy("createdAt","desc").limit(250).get():db.collection("leads").where("marketerId","==",currentUser.uid).get(),
   isAdmin?db.collection("commissions").orderBy("createdAt","desc").limit(250).get():db.collection("commissions").where("marketerId","==",currentUser.uid).get(),
   isAdmin?db.collection("payouts").orderBy("createdAt","desc").limit(250).get():db.collection("payouts").where("marketerId","==",currentUser.uid).get()
  ]);
  allProducts=p.docs.map(d=>({id:d.id,...d.data()}));allLeads=l.docs.map(d=>({id:d.id,...d.data()}));allCommissions=c.docs.map(d=>({id:d.id,...d.data()}));allPayouts=py.docs.map(d=>({id:d.id,...d.data()}));
  renderProducts();renderLeads();renderCommissions();renderPayouts();
  const sales=allLeads.filter(x=>x.status==="completed").reduce((s,x)=>s+(Number(x.eligibleAmount)||0),0);
  const due=allCommissions.filter(x=>x.status==="due").reduce((s,x)=>s+(Number(x.amount)||0),0);
  const paid=allCommissions.filter(x=>x.status==="paid").reduce((s,x)=>s+(Number(x.amount)||0),0);
  $("statSales").textContent=money(sales);$("statDue").textContent=money(due);$("statPaid").textContent=money(paid);$("statLeads").textContent=allLeads.length;
  if(isAdmin)await renderAdmin();
 }catch(e){toast("تعذر تحديث البيانات: "+e.message)}
}

function renderProducts(){
 const html=allProducts.map(p=>`
  <div class="product-card">
   ${p.imageUrl?`<img src="${esc(p.imageUrl)}" alt="">`:""}
   <div class="inside">
    <h4>${esc(p.name)}</h4>
    <div class="product-price">${money(p.price)}</div>
    <p>${esc(p.caption||"")}</p>
    <small>عمولة ${Number(p.rate)||0}%</small>
    ${isAdmin?`
     <button class="btn secondary small-btn"
       onclick="deleteProduct('${p.id}')">
       🗑️ حذف المنتج
     </button>
    `:""}
   </div>
  </div>
 `).join("");

 $("productList").innerHTML=html||'<p class="hint">لا توجد منتجات منشورة حالياً.</p>';
 $("adminProducts").innerHTML=isAdmin?html:"";
}

window.deleteProduct=async id=>{
 if(!isAdmin)return toast("غير مسموح لك بحذف المنتجات");

 const product=allProducts.find(p=>p.id===id);
 if(!product)return;

 if(!confirm("هل أنت متأكد من حذف المنتج نهائياً: "+product.name+"؟"))return;

 try{
  await db.collection("products").doc(id).delete();
  toast("تم حذف المنتج بنجاح.");
  await refreshData();
 }catch(e){
  toast("تعذر حذف المنتج: "+e.message);
 }
};

async function submitLead(e){
 e.preventDefault();const b=e.submitter;b.disabled=true;
 try{
  const ref=new URLSearchParams(location.search).get("ref");
  await db.collection("leads").add({marketerId:currentUser.uid,marketerName:currentProfile.name,marketerCode:currentProfile.code,customerName:$("leadName").value.trim(),customerPhone:$("leadPhone").value.trim(),details:$("leadDetails").value.trim(),refCode:ref||currentProfile.code,status:"new",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
  e.target.reset();toast("تم إرسال طلب الزبون إلى الإدارة.");await refreshData();
 }catch(e){toast("تعذر إرسال الطلب: "+e.message)}finally{b.disabled=false}
}
function renderLeads(){
 const rows=allLeads.map(x=>`<tr><td>${esc(x.customerName)}</td><td>${esc(x.customerPhone)}</td><td>${esc(x.details)}</td><td>${esc(x.status)}</td>${isAdmin?`<td>${esc(x.marketerName||"")}</td><td>${money(x.eligibleAmount)}</td><td>${x.status!=="completed"&&x.status!=="cancelled"?`<button class="btn secondary small-btn" onclick="completeLead('${x.id}')">اعتماد البيع</button> <button class="btn ghost small-btn" onclick="cancelLead('${x.id}')">إلغاء</button>`:"—"}</td>`:""}</tr>`).join("");
 const head=`<thead><tr><th>الزبون</th><th>الهاتف</th><th>التفاصيل</th><th>الحالة</th>${isAdmin?"<th>المسوّق</th><th>قيمة البيع</th><th>إجراء</th>":""}</tr></thead>`;
 const html=rows?`<table>${head}<tbody>${rows}</tbody></table>`:'<div class="message-box">لا توجد طلبات حتى الآن.</div>';
 $(isAdmin?"allLeads":"myLeads").innerHTML=html;
}
window.completeLead=async id=>{
 const lead=allLeads.find(x=>x.id===id);if(!lead)return;
 const amount=Number(prompt("أدخل قيمة المنتجات المؤهلة للعمولة بالدينار (بعد استبعاد التوصيل والخصومات):",""));
 if(!Number.isFinite(amount)||amount<=0)return;
 const product=allProducts.find(p=>lead.details.toLowerCase().includes(String(p.name).toLowerCase()));
 const rate=product?Number(product.rate)||0:Number(prompt("لم يتم ربط الطلب بمنتج محدد. أدخل نسبة العمولة المعتمدة لهذا البيع:","5"));
 if(!Number.isFinite(rate)||rate<0||rate>50)return alert("نسبة العمولة غير صحيحة");
 const commission=Math.round(amount*rate/100);
 if(!confirm(`اعتماد البيع بقيمة ${money(amount)} وعمولة ${money(commission)}؟`))return;
 try{
  await db.collection("leads").doc(id).update({status:"completed",eligibleAmount:amount,rate,completedAt:firebase.firestore.FieldValue.serverTimestamp(),approvedBy:currentUser.uid});
  await db.collection("commissions").add({leadId:id,marketerId:lead.marketerId,marketerName:lead.marketerName,amount:commission,rate,eligibleAmount:amount,status:"due",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
  toast("تم اعتماد البيع وتسجيل العمولة.");await refreshData();
 }catch(e){toast("فشل اعتماد البيع: "+e.message)}
};
window.cancelLead=async id=>{if(!confirm("هل تريد إلغاء هذا الطلب؟"))return;try{await db.collection("leads").doc(id).update({status:"cancelled",cancelledAt:firebase.firestore.FieldValue.serverTimestamp()});await refreshData()}catch(e){toast(e.message)}};
async function addProduct(e){e.preventDefault();try{await db.collection("products").add({name:$("productName").value.trim(),price:Number($("productPrice").value),rate:Number($("productRate").value),imageUrl:$("productImage").value.trim(),caption:$("productCaption").value.trim(),active:true,createdAt:firebase.firestore.FieldValue.serverTimestamp(),createdBy:currentUser.uid});e.target.reset();$("productRate").value=5;toast("تم نشر المنتج.");await refreshData()}catch(e){toast("تعذر إضافة المنتج: "+e.message)}}
async function renderAdmin(){
 const users=await db.collection("users").get();allUsers=users.docs.map(d=>({id:d.id,...d.data()}));
 const pending=allUsers.filter(u=>u.status==="pending"&&u.role!=="admin");
 $("pendingUsers").innerHTML=pending.length?pending.map(u=>`<div class="message-box" style="margin:8px 0"><b>${esc(u.name)}</b><br>${esc(u.phone)} — ${esc(u.governorate)}<br><small>${esc(u.email)}</small><div style="margin-top:8px"><button class="btn primary small-btn" onclick="approveUser('${u.id}')">قبول</button> <button class="btn secondary small-btn" onclick="rejectUser('${u.id}')">رفض</button></div></div>`).join(""):'<p class="hint">لا توجد طلبات معلقة.</p>';
 $("payoutUser").innerHTML='<option value="">اختر المسوّق</option>'+allUsers.filter(u=>u.role==="marketer"&&u.status==="approved").map(u=>`<option value="${u.id}">${esc(u.name)} — ${esc(u.code)}</option>`).join("");
}
window.approveUser=async id=>{try{const u=allUsers.find(x=>x.id===id);await db.collection("users").doc(id).update({status:"approved",approvedAt:firebase.firestore.FieldValue.serverTimestamp(),approvedBy:currentUser.uid});toast("تم قبول "+u.name);await renderAdmin()}catch(e){toast(e.message)}};
window.rejectUser=async id=>{if(!confirm("رفض طلب الانضمام؟"))return;try{await db.collection("users").doc(id).update({status:"rejected",rejectedAt:firebase.firestore.FieldValue.serverTimestamp()});await renderAdmin()}catch(e){toast(e.message)}};
function renderCommissions(){
 const rows=allCommissions.map(c=>`<tr><td>${esc(c.marketerName||"")}</td><td>${money(c.eligibleAmount)}</td><td>${c.rate}%</td><td>${money(c.amount)}</td><td>${c.status==="paid"?"مدفوعة":"مستحقة"}</td></tr>`).join("");
 const html=rows?`<table><thead><tr><th>المسوّق</th><th>المبيعات المؤهلة</th><th>النسبة</th><th>العمولة</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table>`:'<div class="message-box">لا توجد عمولات.</div>';
 $("commissionList").innerHTML=isAdmin?html:html;
}


async function addPayout(e){
 e.preventDefault();

 const uid=$("payoutUser").value;
 const amount=Number($("payoutAmount").value);
 const method=$("payoutMethod").value.trim();
 const reference=$("payoutRef").value.trim();

 if(!uid || !Number.isFinite(amount) || amount<=0){
  return toast("أدخل بيانات الدفع بشكل صحيح");
 }

 try{
  const dueSnap=await db.collection("commissions")
   .where("marketerId","==",uid)
   .where("status","==","due")
   .limit(500)
   .get();

  if(dueSnap.empty){
   return toast("لا توجد عمولات مستحقة لهذا المسوق");
  }

  if(dueSnap.size>=500){
   return toast("عدد العمولات كبير، راجع الإدارة");
  }

  const due=dueSnap.docs.reduce(
   (sum,d)=>sum+Number(d.data().amount||0),0
  );

  if(amount!==due){
   return toast("يجب دفع كامل المستحقات: "+money(due));
  }

  const payoutRef=db.collection("payouts").doc();
  const batch=db.batch();

  batch.set(payoutRef,{
   marketerId:uid,
   marketerName:allUsers.find(u=>u.id===uid)?.name||"",
   amount:amount,
   method:method,
   reference:reference,
   createdAt:firebase.firestore.FieldValue.serverTimestamp(),
   createdBy:currentUser.uid
  });

  dueSnap.docs.forEach(d=>{
   batch.update(d.ref,{
    status:"paid",
    paidAt:firebase.firestore.FieldValue.serverTimestamp(),
    payoutId:payoutRef.id
   });
  });

  await batch.commit();

  toast("تم تسجيل الدفع وتحديث العمولات بنجاح");
  e.target.reset();
  await refreshData();

 }catch(err){
  toast("تعذر تسجيل الدفعة: "+err.message);
 }
}


function renderPayouts(){
 const rows=allPayouts.map(p=>`<tr><td>${esc(p.marketerName||"")}</td><td>${money(p.amount)}</td><td>${esc(p.method)}</td><td>${esc(p.reference||"—")}</td></tr>`).join("");
 $("payoutList").innerHTML=rows?`<table><thead><tr><th>المسوّق</th><th>المبلغ</th><th>الطريقة</th><th>المرجع</th></tr></thead><tbody>${rows}</tbody></table>`:'<div class="message-box">لا توجد دفعات مسجلة.</div>';
}
async function copy(t){try{await navigator.clipboard.writeText(t);toast("تم النسخ")}catch(e){toast("تعذر النسخ؛ اضغط مطولاً على النص لنسخه.")}}
document.addEventListener("DOMContentLoaded",start);
