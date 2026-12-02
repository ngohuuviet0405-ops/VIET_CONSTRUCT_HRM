const API = window.API_BASE;
const tokenKey = "vchr_token";
const $ = (s) => document.querySelector(s);
const headers = () => ({ "Content-Type":"application/json", "Authorization":`Bearer ${localStorage.getItem(tokenKey)}` });
async function api(path, options={}) {
  const response = await fetch(API + path, { ...options, headers:{...headers(), ...(options.headers||{})} });
  if (response.status === 401 || response.status === 422) { logout(); throw new Error("Phiên đăng nhập hết hạn."); }
  const type = response.headers.get("content-type") || "";
  if (!response.ok) { const body = type.includes("json") ? await response.json() : {}; throw new Error(body.message || "Có lỗi xảy ra."); }
  return type.includes("json") ? response.json() : response.blob();
}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function escapeHtml(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function pill(s=""){const m={"Đang làm việc":"ok","Có mặt":"ok","Đã duyệt":"ok","Chờ duyệt":"wa","Đi muộn":"wa","Từ chối":"er","Nghỉ":"er","Nghỉ việc":"er"};return `<span class="pill ${m[s]||"in"}">${escapeHtml(s)}</span>`}
function initials(n=""){return n.trim().split(/\s+/).slice(-2).map(w=>w[0]).join("").toUpperCase()||"?"}
function setUser(name="admin",role){$("#userName").textContent=name;$("#userRole").textContent=role==="admin"?"Quản trị viên":"Quản lý";$("#userAvatar").textContent=initials(name)}
function showLogin(show){$("#loginView").classList.toggle("d-none",!show);$("#content").classList.toggle("d-none",show)}
function logout(){localStorage.removeItem(tokenKey);showLogin(true)}
async function loadDashboard(){const d=await api("/api/dashboard");$("#statEmployees").textContent=d.employees;$("#statActive").textContent=d.active_employees;$("#statProjects").textContent=d.projects;$("#statAttendance").textContent=d.today_attendance;$("#statLeaves").textContent=d.pending_leaves}
const pages={dashboard:"Tổng quan",employees:"Nhân viên",departments:"Bộ phận",projects:"Công trường",attendance:"Chấm công",leaves:"Nghỉ phép",reports:"Báo cáo"};
async function navigate(page){if(!pages[page])return;document.querySelectorAll(".page").forEach(x=>x.classList.add("d-none"));$("#"+page+"Page").classList.remove("d-none");document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("#pageTitle").textContent=pages[page];$("#crumb").textContent=pages[page].toUpperCase();try{if(page==="dashboard")await loadDashboard();if(page==="employees")await loadEmployees();if(page==="departments")await loadDepartments();if(page==="projects")await loadProjects();if(page==="attendance")await loadAttendance();if(page==="leaves")await loadLeaves()}catch(e){toast(e.message)}}
document.addEventListener("click",e=>{const btn=e.target.closest("[data-page]");if(btn)navigate(btn.dataset.page)});
$("#today").textContent=new Date().toLocaleDateString("vi-VN",{weekday:"long",day:"2-digit",month:"long",year:"numeric"});
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target);try{const d=await fetch(API+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:f.get("username"),password:f.get("password")})});const r=await d.json();if(!d.ok)throw new Error(r.message);localStorage.setItem(tokenKey,r.access_token);setUser(r.user.username,r.user.role);$("#loginError").textContent="";showLogin(false);navigate("dashboard")}catch(err){$("#loginError").textContent=err.message}});
$("#logoutBtn").onclick=logout;

/* ===== Nhân viên ===== */
async function loadEmployees(){const rows=await api("/api/employees");$("#employeeRows").innerHTML=rows.map(x=>`<tr><td><b>${escapeHtml(x.code)}</b></td><td><div class="d-flex align-items-center gap-2"><span class="mini-av">${initials(x.full_name)}</span><b>${escapeHtml(x.full_name)}</b></div></td><td>${escapeHtml(x.phone||"—")}</td><td>${escapeHtml(x.position||"—")}</td><td>${escapeHtml(x.department||"—")}</td><td>${escapeHtml(x.project||"—")}</td><td>${pill(x.status)}</td><td><button class="btn btn-sm btn-outline-danger" onclick="deleteEmployee(${x.id})"><i class="bi bi-trash"></i> Xóa</button></td></tr>`).join("")||'<tr><td colspan="8" class="empty">Chưa có nhân viên</td></tr>'}
window.deleteEmployee=async id=>{if(!confirm("Bạn chắc chắn muốn xóa nhân viên này?"))return;try{await api("/api/employees/"+id,{method:"DELETE"});toast("Đã xóa nhân viên");loadEmployees()}catch(e){toast(e.message)}};

/* ===== Bộ phận & Công trường ===== */
async function loadDepartments(){const rows=await api("/api/departments");$("#departmentRows").innerHTML=rows.map(x=>`<div class="list-row"><b>${escapeHtml(x.name)}</b><span class="text-muted">${escapeHtml(x.description||"")}</span></div>`).join("")||'<div class="empty">Chưa có bộ phận</div>'}
async function loadProjects(){const rows=await api("/api/projects");$("#projectRows").innerHTML=rows.map(x=>`<div class="list-row"><div><b>${escapeHtml(x.name)}</b><div class="text-muted small">${escapeHtml(x.location||"")}</div></div>${pill(x.status)}</div>`).join("")||'<div class="empty">Chưa có công trường</div>'}

/* ===== Chấm công ===== */
function vnToday(){return new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"})}
function totalHours(a,b){
  if(!a||!b)return "—";
  const [h1,m1]=a.split(":").map(Number),[h2,m2]=b.split(":").map(Number);
  const m=(h2*60+m2)-(h1*60+m1);
  return m>0?`${Math.floor(m/60)}g ${String(m%60).padStart(2,"0")}p`:"—";
}
let attendanceCache=[], employeeCache=[], clockTimer=null;
function startClock(){
  clearInterval(clockTimer);
  const tick=()=>{
    const c=$("#vnClock"); if(!c)return;
    const n=new Date(), z={timeZone:"Asia/Ho_Chi_Minh"};
    c.textContent=n.toLocaleTimeString("vi-VN",{...z,hour12:false});
    $("#vnDate").textContent=n.toLocaleDateString("vi-VN",{...z,weekday:"long",day:"2-digit",month:"2-digit",year:"numeric"});
  };
  tick(); clockTimer=setInterval(tick,1000);
}
function updateAttendanceActionState(rows){
  const id=$("#attendanceEmployee").value, today=vnToday();
  const emp=employeeCache.find(x=>String(x.id)===String(id));
  const rec=rows.find(x=>String(x.employee_id)===String(id)&&x.work_date===today);
  const inB=$("#checkInBtn"), outB=$("#checkOutBtn"), hint=$("#attendanceActionHint"), st=$("#empState");
  const setState=(t,c)=>{st.textContent=t;st.className="pill "+c};
  $("#empAvatar").textContent=emp?initials(emp.full_name):"?";
  $("#empName").textContent=emp?emp.full_name:"Chưa chọn nhân viên";
  $("#empMeta").textContent=emp?`${emp.code} · ${emp.position||"Chưa có chức vụ"}`:"—";
  $("#timeIn").textContent=rec&&rec.check_in?rec.check_in:"--:--";
  $("#timeOut").textContent=rec&&rec.check_out?rec.check_out:"--:--";
  $("#stepIn").classList.toggle("done",!!(rec&&rec.check_in));
  $("#stepOut").classList.toggle("done",!!(rec&&rec.check_out));
  if(!id){inB.disabled=true;outB.disabled=true;setState("Chưa chọn","in");hint.textContent="Chọn nhân viên để xem trạng thái chấm công hôm nay.";return}
  if(!rec||!rec.check_in){inB.disabled=false;outB.disabled=false;setState("Chưa vào ca","wa");hint.textContent="Chưa Check-in hôm nay. Bạn cần Check-in trước, sau đó có thể Check-out bất cứ lúc nào.";return}
  if(!rec.check_out){inB.disabled=true;outB.disabled=false;setState("Đang làm việc","ok");hint.textContent=`Đã Check-in lúc ${rec.check_in}. Bạn có thể Check-out bất cứ lúc nào.`;return}
  inB.disabled=true;outB.disabled=false;setState("Đã hoàn tất","in");
  hint.textContent=`Vào ${rec.check_in}, ra ${rec.check_out} (tổng ${totalHours(rec.check_in,rec.check_out)}). Nhấn Check-out lần nữa nếu muốn cập nhật giờ ra.`;
}
function renderAttendanceTable(){
  const q=($("#attSearch").value||"").toLowerCase();
  const rows=attendanceCache.filter(x=>(x.employee+" "+x.code).toLowerCase().includes(q));
  $("#attendanceRows").innerHTML=rows.map(x=>`<tr>
    <td><div class="d-flex align-items-center gap-2"><span class="mini-av">${initials(x.employee)}</span><div><b>${escapeHtml(x.employee)}</b><div class="text-muted small">${escapeHtml(x.code)}</div></div></div></td>
    <td>${x.work_date.split("-").reverse().join("/")}</td>
    <td>${x.check_in?`<span class="time-chip in">${escapeHtml(x.check_in)}</span>`:"—"}</td>
    <td>${x.check_out?`<span class="time-chip out">${escapeHtml(x.check_out)}</span>`:"—"}</td>
    <td><b>${totalHours(x.check_in,x.check_out)}</b></td>
    <td>${pill(x.status)}</td></tr>`).join("")||'<tr><td colspan="6" class="empty">Chưa có dữ liệu chấm công</td></tr>';
}
async function loadAttendance(){
  const [rows,employees]=await Promise.all([api("/api/attendance"),api("/api/employees")]);
  attendanceCache=rows; employeeCache=employees;
  renderAttendanceTable();
  const today=vnToday(), t=rows.filter(x=>x.work_date===today);
  const present=t.filter(x=>x.check_in).length, done=t.filter(x=>x.check_out).length;
  $("#sumPresent").textContent=present; $("#sumDone").textContent=done; $("#sumWorking").textContent=present-done;
  const select=$("#attendanceEmployee"), previous=select.value;
  select.innerHTML='<option value="">-- Chọn nhân viên --</option>'+employees.map(x=>`<option value="${x.id}">${escapeHtml(x.code)} - ${escapeHtml(x.full_name)}</option>`).join("");
  if(employees.some(x=>String(x.id)===previous))select.value=previous;
  else if(employees.length)select.value=String(employees[0].id);
  updateAttendanceActionState(rows);
  startClock();
}
$("#attendanceEmployee")?.addEventListener("change",()=>updateAttendanceActionState(attendanceCache));
$("#attSearch")?.addEventListener("input",renderAttendanceTable);
async function submitAttendanceAction(action){
  const employeeId=$("#attendanceEmployee").value;
  if(!employeeId){toast("Vui lòng chọn nhân viên.");return}
  const btn=action==="check-in"?$("#checkInBtn") : $("#checkOutBtn");
  btn.disabled=true;
  try{
    const result=await api(`/api/attendance/${action}`,{method:"POST",body:JSON.stringify({employee_id:Number(employeeId)})});
    toast(result.message);
    await loadAttendance();
    await loadDashboard();
  }catch(e){toast(e.message);updateAttendanceActionState(attendanceCache)}
}
$("#checkInBtn").onclick=()=>submitAttendanceAction("check-in");
$("#checkOutBtn").onclick=()=>submitAttendanceAction("check-out");

/* ===== Nghỉ phép ===== */
async function loadLeaves(){const rows=await api("/api/leaves");$("#leaveRows").innerHTML=rows.map(x=>`<tr><td>${escapeHtml(x.employee)}</td><td>${x.start_date}</td><td>${x.end_date}</td><td>${escapeHtml(x.reason)}</td><td>${pill(x.status)}</td><td>${x.status==="Chờ duyệt"?`<button class="btn btn-sm btn-success" onclick="leaveStatus(${x.id},'Đã duyệt')"><i class="bi bi-check-lg"></i> Duyệt</button> <button class="btn btn-sm btn-outline-danger" onclick="leaveStatus(${x.id},'Từ chối')">Từ chối</button>`:"—"}</td></tr>`).join("")||'<tr><td colspan="6" class="empty">Chưa có đơn nghỉ</td></tr>'}
window.leaveStatus=async(id,status)=>{try{await api("/api/leaves/"+id,{method:"PATCH",body:JSON.stringify({status})});toast("Đã cập nhật đơn nghỉ");loadLeaves()}catch(e){toast(e.message)}};

/* ===== Form thêm dữ liệu ===== */
const modal = () => bootstrap.Modal.getOrCreateInstance($("#dataModal"));
function openForm(title,fields,submit){$("#modalTitle").textContent=title;$("#modalFields").innerHTML=fields.map(f=>`<div class="mb-3"><label class="form-label">${f.label}</label>${f.type==="select"?`<select class="form-select" name="${f.name}" ${f.required?"required":""}>${f.options.map(o=>`<option value="${o.value}">${escapeHtml(o.label)}</option>`).join("")}</select>`:`<input class="form-control" name="${f.name}" type="${f.type||"text"}" ${f.required?"required":""} ${f.value?`value="${escapeHtml(f.value)}"`:""} placeholder="${f.placeholder||""}">`}</div>`).join("");$("#dataForm").onsubmit=async e=>{e.preventDefault();const obj=Object.fromEntries(new FormData(e.target));try{await submit(obj);modal().hide();e.target.reset();toast("Đã lưu dữ liệu");}catch(err){toast(err.message)}};modal().show()}
$("#addEmployee").onclick=async()=>{const [deps,projects]=await Promise.all([api("/api/departments"),api("/api/projects")]);openForm("Thêm nhân viên",[{name:"code",label:"Mã nhân viên",required:true},{name:"full_name",label:"Họ và tên",required:true},{name:"phone",label:"Số điện thoại"},{name:"position",label:"Chức vụ"},{name:"department_id",label:"Bộ phận",type:"select",options:[{value:"",label:"Chọn bộ phận"},...deps.map(x=>({value:x.id,label:x.name}))]},{name:"project_id",label:"Công trường",type:"select",options:[{value:"",label:"Chọn công trường"},...projects.map(x=>({value:x.id,label:x.name}))]}],async data=>{await api("/api/employees",{method:"POST",body:JSON.stringify(data)});loadEmployees()})};
$("#addDepartment").onclick=()=>openForm("Thêm bộ phận",[{name:"name",label:"Tên bộ phận",required:true},{name:"description",label:"Mô tả"}],async data=>{await api("/api/departments",{method:"POST",body:JSON.stringify(data)});loadDepartments()});
$("#addProject").onclick=()=>openForm("Thêm công trường",[{name:"name",label:"Tên công trường",required:true},{name:"location",label:"Địa điểm"},{name:"manager",label:"Người phụ trách"}],async data=>{await api("/api/projects",{method:"POST",body:JSON.stringify(data)});loadProjects()});
$("#addAttendance").onclick=async()=>{const emps=await api("/api/employees");openForm("Ghi nhận chấm công",[{name:"employee_id",label:"Nhân viên",type:"select",required:true,options:emps.map(x=>({value:x.id,label:x.code+" - "+x.full_name}))},{name:"work_date",label:"Ngày làm việc",type:"date",required:true,value:vnToday()},{name:"check_in",label:"Giờ vào",type:"time"},{name:"check_out",label:"Giờ ra",type:"time"},{name:"status",label:"Trạng thái",type:"select",options:["Có mặt","Đi muộn","Nghỉ"].map(x=>({value:x,label:x}))},{name:"note",label:"Ghi chú"}],async data=>{await api("/api/attendance",{method:"POST",body:JSON.stringify(data)});loadAttendance();loadDashboard()})};
$("#addLeave").onclick=async()=>{const emps=await api("/api/employees");openForm("Tạo đơn nghỉ phép",[{name:"employee_id",label:"Nhân viên",type:"select",required:true,options:emps.map(x=>({value:x.id,label:x.full_name}))},{name:"start_date",label:"Từ ngày",type:"date",required:true},{name:"end_date",label:"Đến ngày",type:"date",required:true},{name:"reason",label:"Lý do",required:true}],async data=>{await api("/api/leaves",{method:"POST",body:JSON.stringify(data)});loadLeaves();loadDashboard()})};

/* ===== Xuất Excel ===== */
$("#exportExcel").onclick=async()=>{try{const month=$("#reportMonth").value||new Date().toISOString().slice(0,7);const blob=await api("/api/reports/attendance.xlsx?month="+month);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`bang_cham_cong_${month}.xlsx`;a.click();URL.revokeObjectURL(url)}catch(e){toast(e.message)}};

/* ===== Khởi động ===== */
(async()=>{if(localStorage.getItem(tokenKey)){showLogin(false);try{const p=JSON.parse(atob(localStorage.getItem(tokenKey).split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));setUser(p.username,p.role)}catch{}try{await navigate("dashboard")}catch(e){logout()}}else showLogin(true)})();