import { supabase } from "./supabase.js";
const $ = (s) => document.querySelector(s);
const message = $("#message");
let importedRows = [];
async function requireAdmin(){
  const {data:{user}} = await supabase.auth.getUser();
  if(!user){ location.href="../login.html"; return false; }
  const {data:profile,error} = await supabase.from("profiles").select("role,approval_status").eq("id",user.id).single();
  if(error || profile.approval_status!=="approved" || !["admin","super_admin"].includes(profile.role)){
    await supabase.auth.signOut(); location.href="../login.html"; return false;
  }
  return true;
}
function say(t){message.textContent=t;}
async function loadMembers(){
  const {data,error}=await supabase.from("committee_members").select("committee_id,full_name,room,is_active").order("committee_id");
  if(error){$("#membersBody").innerHTML=`<tr><td colspan="4">${escapeHtml(error.message)}</td></tr>`;return;}
  $("#membersBody").innerHTML=data.length?data.map(m=>`<tr><td>${escapeHtml(m.committee_id)}</td><td>${escapeHtml(m.full_name)}</td><td>${escapeHtml(m.room||"—")}</td><td>${m.is_active?"Aktif":"Nonaktif"}</td></tr>`).join(""):`<tr><td colspan="4">Belum ada data panitia.</td></tr>`;
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
$("#memberForm").addEventListener("submit",async e=>{
 e.preventDefault();say("Menyimpan...");
 const row={committee_id:$("#committeeId").value.trim().toUpperCase(),full_name:$("#fullName").value.trim(),room:$("#room").value.trim(),is_active:true};
 const {error}=await supabase.from("committee_members").upsert(row,{onConflict:"committee_id"});
 if(error){say(error.message);return;}say("Data panitia berhasil disimpan atau diperbarui.");e.target.reset();await loadMembers();
});
$("#excelFile").addEventListener("change",async e=>{
 const file=e.target.files[0];importedRows=[];$("#importBtn").disabled=true;
 if(!file)return;
 try{
  const bytes=await file.arrayBuffer();const wb=XLSX.read(bytes,{type:"array"});const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:""});
  const norm=s=>String(s).trim().toLowerCase().replace(/[_\s]+/g," ");
  importedRows=rows.map(r=>{const x={};for(const [k,v] of Object.entries(r))x[norm(k)]=v;
   return {committee_id:String(x["id panitia"]??x["id"]??"").trim().toUpperCase(),full_name:String(x["nama"]??x["nama lengkap"]??"").trim(),room:String(x["kamar"]??"").trim(),photo_path:String(x["foto"]??"").trim()||null,is_active:String(x["aktif"]??"ya").toLowerCase()!=="tidak"};});
  importedRows=importedRows.filter(r=>r.committee_id||r.full_name);
  if(importedRows.some(r=>!r.committee_id||!r.full_name))throw new Error("Ada baris tanpa ID Panitia atau Nama. Periksa file Excel.");
  $("#importPreview").textContent=`${importedRows.length} baris siap diproses dari ${file.name}.`;
  $("#importBtn").disabled=importedRows.length===0;say("Periksa jumlah baris sebelum menjalankan import.");
 }catch(err){say("Gagal membaca Excel: "+err.message);$("#importPreview").textContent="File belum siap diimpor.";}
});
$("#importBtn").addEventListener("click",async()=>{
 if(!importedRows.length)return;
 if(!confirm(`Proses ${importedRows.length} baris? ID yang sudah ada akan diperbarui.`))return;
 $("#importBtn").disabled=true;say("Mengimpor data...");
 const {data,error}=await supabase.rpc("admin_import_committee_members",{p_rows:importedRows});
 if(error){say("Import gagal: "+error.message);$("#importBtn").disabled=false;return;}
 say(`Import selesai. Ditambahkan: ${data.inserted}; diperbarui: ${data.updated}.`);importedRows=[];$("#excelFile").value="";$("#importPreview").textContent="Belum ada file dipilih.";await loadMembers();
});
$("#templateBtn").addEventListener("click",()=>{
 const rows=[["ID Panitia","Nama","Kamar","Foto","Aktif"],["PNT-001","Ahmad","Kamar A1","","Ya"],["PNT-002","Abdullah","Kamar B2","","Ya"]];
 const ws=XLSX.utils.aoa_to_sheet(rows);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Panitia");XLSX.writeFile(wb,"template-import-panitia.xlsx");
});
$("#refreshBtn").addEventListener("click",loadMembers);
$("#logout").addEventListener("click",async e=>{e.preventDefault();await supabase.auth.signOut();location.href="../login.html";});
if(await requireAdmin())await loadMembers();
