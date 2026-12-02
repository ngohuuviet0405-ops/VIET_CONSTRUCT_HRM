const API = (window.API_BASE || "http://127.0.0.1:5000").replace(/\/$/, "");
const tokenKey = "vchr_token";
const $ = (s) => document.querySelector(s);
function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (!headers["Content-Type"] && !(extra instanceof Headers)) headers["Content-Type"] = "application/json";
  const token = localStorage.getItem(tokenKey);
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
async function readApiError(response) {
  const type = response.headers.get("content-type") || "";
  let body = {};
  if (type.includes("json")) {
    try { body = await response.json(); } catch (_) { body = {}; }
  }
  return body.message || body.msg || `Máy chủ trả về lỗi HTTP ${response.status}.`;
}
async function api(path, options={}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      headers: authHeaders(options.headers || {})
    });
  } catch (err) {
    throw new Error("Không kết nối được máy chủ Flask. Hãy kiểm tra Terminal và địa chỉ API.");
  }
  const type = response.headers.get("content-type") || "";
  if (response.status === 401 || response.status === 422) {
    const message = await readApiError(response);
    // JWT lỗi định dạng/identity cũ thường bị Flask-JWT-Extended trả về 422.
    // Xóa token cũ để người dùng đăng nhập lấy token mới.
    if (response.status === 401 || /token|subject|authorization/i.test(message)) logout();
    throw new Error(message);
  }
  if (!response.ok) throw new Error(await readApiError(response));
  if (response.status === 204) return null;
  return type.includes("json") ? response.json() : response.blob();
}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function escapeHtml(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function showLogin(show){$("#loginView").classList.toggle("d-none",!show);$("#content").classList.toggle("d-none",show)}
function logout(){localStorage.removeItem(tokenKey);showLogin(true)}
async function loadDashboard(){const d=await api("/api/dashboard");$("#statEmployees").textContent=d.employees;$("#statActive").textContent=d.active_employees;$("#statProjects").textContent=d.projects;$("#statAttendance").textContent=d.today_attendance;$("#statLeaves").textContent=d.pending_leaves}
const pages={dashboard:"Tổng quan",employees:"Nhân viên",departments:"Bộ phận",projects:"Công trường",attendance:"Chấm công",leaves:"Nghỉ phép",reports:"Báo cáo"};
async function navigate(page){if(!pages[page])return;document.querySelectorAll(".page").forEach(x=>x.classList.add("d-none"));$("#"+page+"Page").classList.remove("d-none");document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("#pageTitle").textContent=pages[page];$("#crumb").textContent=pages[page].toUpperCase();try{if(page==="dashboard")await loadDashboard();if(page==="employees")await loadEmployees();if(page==="departments")await loadDepartments();if(page==="projects")await loadProjects();if(page==="attendance")await loadAttendance();if(page==="leaves")await loadLeaves()}catch(e){toast(e.message)}}
document.addEventListener("click",e=>{const btn=e.target.closest("[data-page]");if(btn)navigate(btn.dataset.page)});
$("#today").textContent=new Date().toLocaleDateString("vi-VN",{weekday:"long",day:"2-digit",month:"long",year:"numeric"});
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target);try{const d=await fetch(API+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:f.get("username"),password:f.get("password")})});const r=await d.json().catch(()=>({}));if(!d.ok)throw new Error(r.message||`Đăng nhập thất bại (HTTP ${d.status}).`);localStorage.setItem(tokenKey,r.access_token);$("#userName").textContent=r.user.username;showLogin(false);navigate("dashboard")}catch(err){$("#loginError").textContent=err.message}});
$("#logoutBtn").onclick=logout;
async function loadEmployees(){const rows=await api("/api/employees");$("#employeeRows").innerHTML=rows.map(x=>`<tr><td><b>${escapeHtml(x.code)}</b></td><td>${escapeHtml(x.full_name)}</td><td>${escapeHtml(x.phone||"—")}</td><td>${escapeHtml(x.position||"—")}</td><td>${escapeHtml(x.department||"—")}</td><td>${escapeHtml(x.project||"—")}</td><td><span class="badge-status">${escapeHtml(x.status)}</span></td><td><button class="btn btn-sm btn-outline-danger" onclick="deleteEmployee(${x.id})">Xóa</button></td></tr>`).join("")||'<tr><td colspan="8" class="empty">Chưa có nhân viên</td></tr>'}
window.deleteEmployee=async id=>{if(!confirm("Bạn chắc chắn muốn xóa nhân viên này?"))return;try{await api("/api/employees/"+id,{method:"DELETE"});toast("Đã xóa nhân viên");loadEmployees()}catch(e){toast(e.message)}};
async function loadDepartments(){const rows=await api("/api/departments");$("#departmentRows").innerHTML=rows.map(x=>`<div class="list-row"><b>${escapeHtml(x.name)}</b><span>${escapeHtml(x.description||"")}</span></div>`).join("")||'<div class="empty">Chưa có bộ phận</div>'}
async function loadProjects(){const rows=await api("/api/projects");$("#projectRows").innerHTML=rows.map(x=>`<div class="list-row"><div><b>${escapeHtml(x.name)}</b><div class="text-muted small">${escapeHtml(x.location||"")}</div></div><span class="badge-status">${escapeHtml(x.status)}</span></div>`).join("")||'<div class="empty">Chưa có công trường</div>'}
function localDateISO(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function updateAttendanceActionState(rows){
  const employeeId=$("#attendanceEmployee").value;
  const today=localDateISO();
  const record=rows.find(x=>String(x.employee_id)===String(employeeId)&&x.work_date===today);
  const checkInBtn=$("#checkInBtn"), checkOutBtn=$("#checkOutBtn"), hint=$("#attendanceActionHint");
  if(!employeeId){checkInBtn.disabled=true;checkOutBtn.disabled=true;hint.textContent="Chọn nhân viên để xem trạng thái chấm công hôm nay.";return}
  if(!record||!record.check_in){checkInBtn.disabled=false;checkOutBtn.disabled=true;hint.textContent="Chưa Check-in hôm nay. Nhấn Check-in để ghi nhận giờ bắt đầu làm việc.";return}
  if(!record.check_out){checkInBtn.disabled=true;checkOutBtn.disabled=false;hint.textContent=`Đã Check-in lúc ${record.check_in}. Bạn có thể Check-out khi kết thúc ca làm.`;return}
  checkInBtn.disabled=true;checkOutBtn.disabled=true;hint.textContent=`Đã hoàn tất chấm công hôm nay: vào ${record.check_in}, ra ${record.check_out}.`;
}
let attendanceCache=[];
async function loadAttendance(){
  const [rows,employees]=await Promise.all([api("/api/attendance"),api("/api/employees")]);
  attendanceCache=rows;
  $("#attendanceRows").innerHTML=rows.map(x=>`<tr><td>${escapeHtml(x.employee)} <small class="text-muted">${escapeHtml(x.code)}</small></td><td>${x.work_date}</td><td>${escapeHtml(x.check_in||"—")}</td><td>${escapeHtml(x.check_out||"—")}</td><td>${escapeHtml(x.status)}</td></tr>`).join("")||'<tr><td colspan="5" class="empty">Chưa có dữ liệu chấm công</td></tr>';
  const select=$("#attendanceEmployee"), previous=select.value;
  select.innerHTML='<option value="">-- Chọn nhân viên --</option>'+employees.map(x=>`<option value="${x.id}">${escapeHtml(x.code)} - ${escapeHtml(x.full_name)}</option>`).join("");
  if(employees.some(x=>String(x.id)===previous))select.value=previous;
  else if(employees.length)select.value=String(employees[0].id);
  updateAttendanceActionState(rows);
}
$("#attendanceEmployee").addEventListener("change",()=>updateAttendanceActionState(attendanceCache));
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
async function loadLeaves(){const rows=await api("/api/leaves");$("#leaveRows").innerHTML=rows.map(x=>`<tr><td>${escapeHtml(x.employee)}</td><td>${x.start_date}</td><td>${x.end_date}</td><td>${escapeHtml(x.reason)}</td><td>${escapeHtml(x.status)}</td><td>${x.status==="Chờ duyệt"?`<button class="btn btn-sm btn-success" onclick="leaveStatus(${x.id},'Đã duyệt')">Duyệt</button> <button class="btn btn-sm btn-outline-danger" onclick="leaveStatus(${x.id},'Từ chối')">Từ chối</button>`:"—"}</td></tr>`).join("")||'<tr><td colspan="6" class="empty">Chưa có đơn nghỉ</td></tr>'}
window.leaveStatus=async(id,status)=>{try{await api("/api/leaves/"+id,{method:"PATCH",body:JSON.stringify({status})});toast("Đã cập nhật đơn nghỉ");loadLeaves()}catch(e){toast(e.message)}};
const modal = () => bootstrap.Modal.getOrCreateInstance($("#dataModal"));
function openForm(title,fields,submit){$("#modalTitle").textContent=title;$("#modalFields").innerHTML=fields.map(f=>`<div class="mb-3"><label class="form-label">${f.label}</label>${f.type==="select"?`<select class="form-select" name="${f.name}" ${f.required?"required":""}>${f.options.map(o=>`<option value="${o.value}">${escapeHtml(o.label)}</option>`).join("")}</select>`:`<input class="form-control" name="${f.name}" type="${f.type||"text"}" ${f.required?"required":""} ${f.value?`value="${escapeHtml(f.value)}"`:""} placeholder="${f.placeholder||""}">`}</div>`).join("");$("#dataForm").onsubmit=async e=>{e.preventDefault();const obj=Object.fromEntries(new FormData(e.target));try{await submit(obj);modal().hide();e.target.reset();toast("Đã lưu dữ liệu");}catch(err){toast(err.message)}};modal().show()}
$("#addEmployee").onclick=async()=>{const [deps,projects]=await Promise.all([api("/api/departments"),api("/api/projects")]);openForm("Thêm nhân viên",[{name:"code",label:"Mã nhân viên",required:true},{name:"full_name",label:"Họ và tên",required:true},{name:"phone",label:"Số điện thoại"},{name:"position",label:"Chức vụ"},{name:"department_id",label:"Bộ phận",type:"select",options:[{value:"",label:"Chọn bộ phận"},...deps.map(x=>({value:x.id,label:x.name}))]},{name:"project_id",label:"Công trường",type:"select",options:[{value:"",label:"Chọn công trường"},...projects.map(x=>({value:x.id,label:x.name}))]}],async data=>{await api("/api/employees",{method:"POST",body:JSON.stringify(data)});loadEmployees()})};
$("#addDepartment").onclick=()=>openForm("Thêm bộ phận",[{name:"name",label:"Tên bộ phận",required:true},{name:"description",label:"Mô tả"}],async data=>{await api("/api/departments",{method:"POST",body:JSON.stringify(data)});loadDepartments()});
$("#addProject").onclick=()=>openForm("Thêm công trường",[{name:"name",label:"Tên công trường",required:true},{name:"location",label:"Địa điểm"},{name:"manager",label:"Người phụ trách"}],async data=>{await api("/api/projects",{method:"POST",body:JSON.stringify(data)});loadProjects()});
$("#addAttendance").onclick=async()=>{const emps=await api("/api/employees");openForm("Ghi nhận chấm công",[{name:"employee_id",label:"Nhân viên",type:"select",required:true,options:emps.map(x=>({value:x.id,label:x.code+" - "+x.full_name}))},{name:"work_date",label:"Ngày làm việc",type:"date",required:true,value:new Date().toISOString().slice(0,10)},{name:"check_in",label:"Giờ vào",type:"time"},{name:"check_out",label:"Giờ ra",type:"time"},{name:"status",label:"Trạng thái",type:"select",options:["Có mặt","Đi muộn","Nghỉ"].map(x=>({value:x,label:x}))},{name:"note",label:"Ghi chú"}],async data=>{await api("/api/attendance",{method:"POST",body:JSON.stringify(data)});loadAttendance();loadDashboard()})};
$("#addLeave").onclick=async()=>{const emps=await api("/api/employees");openForm("Tạo đơn nghỉ phép",[{name:"employee_id",label:"Nhân viên",type:"select",required:true,options:emps.map(x=>({value:x.id,label:x.full_name}))},{name:"start_date",label:"Từ ngày",type:"date",required:true},{name:"end_date",label:"Đến ngày",type:"date",required:true},{name:"reason",label:"Lý do",required:true}],async data=>{await api("/api/leaves",{method:"POST",body:JSON.stringify(data)});loadLeaves();loadDashboard()})};
$("#exportExcel").onclick=async()=>{try{const month=$("#reportMonth").value||new Date().toISOString().slice(0,7);const blob=await api("/api/reports/attendance.xlsx?month="+month);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`bang_cham_cong_${month}.xlsx`;a.click();URL.revokeObjectURL(url)}catch(e){toast(e.message)}};
(async()=>{if(localStorage.getItem(tokenKey)){showLogin(false);try{await navigate("dashboard")}catch(e){logout()}}else showLogin(true)})();
