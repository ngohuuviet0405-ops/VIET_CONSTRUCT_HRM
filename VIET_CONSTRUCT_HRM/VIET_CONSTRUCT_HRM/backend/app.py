import os
from datetime import datetime, date
from zoneinfo import ZoneInfo
from io import BytesIO
from functools import wraps

import pandas as pd
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from flask_jwt_extended import (
    create_access_token, jwt_required, get_jwt_identity, get_jwt
)
from sqlalchemy import func, or_
from config import Config
from extensions import db, migrate, jwt
from models import User, Department, Project, Employee, Attendance, LeaveRequest

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})

    # Trả lỗi JWT dưới dạng 401 rõ ràng thay vì 422 mặc định.
    # Trường hợp thường gặp: trình duyệt còn lưu token cũ được tạo trước khi
    # identity được chuyển sang chuỗi. Người dùng chỉ cần đăng nhập lại.
    @jwt.unauthorized_loader
    def jwt_missing_token(reason):
        return jsonify({"message": "Bạn chưa đăng nhập. Vui lòng đăng nhập lại.", "error": "missing_token"}), 401

    @jwt.invalid_token_loader
    def jwt_invalid_token(reason):
        app.logger.warning("JWT không hợp lệ: %s", reason)
        return jsonify({"message": "Phiên đăng nhập không hợp lệ. Vui lòng đăng xuất và đăng nhập lại.", "error": "invalid_token"}), 401

    @jwt.expired_token_loader
    def jwt_expired_token(jwt_header, jwt_payload):
        return jsonify({"message": "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", "error": "expired_token"}), 401

    @jwt.revoked_token_loader
    def jwt_revoked_token(jwt_header, jwt_payload):
        return jsonify({"message": "Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.", "error": "revoked_token"}), 401

    @jwt.token_verification_failed_loader
    def jwt_verification_failed(jwt_header, jwt_payload):
        return jsonify({"message": "Không thể xác minh phiên đăng nhập. Vui lòng đăng nhập lại.", "error": "verification_failed"}), 401

    def error(message, status=400):
        return jsonify({"message": message}), status

    def role_required(*roles):
        def decorator(fn):
            @wraps(fn)
            @jwt_required()
            def wrapped(*args, **kwargs):
                if get_jwt().get("role") not in roles:
                    return error("Bạn không có quyền thực hiện chức năng này.", 403)
                return fn(*args, **kwargs)
            return wrapped
        return decorator

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "application": "VIET CONSTRUCT HRM"})

    @app.post("/api/auth/login")
    def login():
        data = request.get_json(silent=True) or {}
        user = User.query.filter_by(username=(data.get("username") or "").strip()).first()
        if not user or not user.check_password(data.get("password") or ""):
            return error("Tên đăng nhập hoặc mật khẩu không đúng.", 401)
        token = create_access_token(identity=str(user.id), additional_claims={"role": user.role, "username": user.username})
        return jsonify({"access_token": token, "user": {"username": user.username, "role": user.role}})

    @app.get("/api/dashboard")
    @jwt_required()
    def dashboard():
        today = date.today()
        return jsonify({
            "employees": Employee.query.count(),
            "active_employees": Employee.query.filter_by(status="Đang làm việc").count(),
            "projects": Project.query.count(),
            "today_attendance": Attendance.query.filter_by(work_date=today).count(),
            "pending_leaves": LeaveRequest.query.filter_by(status="Chờ duyệt").count()
        })

    @app.route("/api/departments", methods=["GET", "POST"])
    @role_required("admin", "manager")
    def departments():
        if request.method == "POST":
            data = request.get_json() or {}
            name = (data.get("name") or "").strip()
            if not name: return error("Tên bộ phận không được để trống.")
            if Department.query.filter_by(name=name).first(): return error("Bộ phận đã tồn tại.")
            item = Department(name=name, description=data.get("description"))
            db.session.add(item); db.session.commit()
            return jsonify({"id": item.id, "name": item.name}), 201
        return jsonify([{"id": x.id, "name": x.name, "description": x.description} for x in Department.query.order_by(Department.name).all()])

    @app.route("/api/projects", methods=["GET", "POST"])
    @role_required("admin", "manager")
    def projects():
        if request.method == "POST":
            data = request.get_json() or {}
            name = (data.get("name") or "").strip()
            if not name: return error("Tên công trường/dự án không được để trống.")
            item = Project(name=name, location=data.get("location"), manager=data.get("manager"), status=data.get("status") or "Đang thực hiện")
            db.session.add(item); db.session.commit()
            return jsonify({"id": item.id, "name": item.name}), 201
        return jsonify([{"id": x.id, "name": x.name, "location": x.location, "manager": x.manager, "status": x.status} for x in Project.query.order_by(Project.id.desc()).all()])

    @app.route("/api/employees", methods=["GET", "POST"])
    @role_required("admin", "manager")
    def employees():
        if request.method == "POST":
            data = request.get_json() or {}
            required = ["code", "full_name"]
            if any(not (data.get(k) or "").strip() for k in required):
                return error("Mã nhân viên và họ tên là bắt buộc.")
            if Employee.query.filter_by(code=data["code"].strip()).first():
                return error("Mã nhân viên đã tồn tại.")
            item = Employee(
                code=data["code"].strip(), full_name=data["full_name"].strip(),
                phone=data.get("phone"), position=data.get("position"),
                status=data.get("status") or "Đang làm việc",
                department_id=data.get("department_id") or None,
                project_id=data.get("project_id") or None
            )
            db.session.add(item); db.session.commit()
            return jsonify(item.as_dict()), 201
        q = (request.args.get("q") or "").strip()
        query = Employee.query
        if q:
            query = query.filter(or_(Employee.full_name.ilike(f"%{q}%"), Employee.code.ilike(f"%{q}%")))
        return jsonify([x.as_dict() for x in query.order_by(Employee.id.desc()).all()])

    @app.route("/api/employees/<int:item_id>", methods=["PUT", "DELETE"])
    @role_required("admin", "manager")
    def employee_detail(item_id):
        item = db.session.get(Employee, item_id)
        if not item: return error("Không tìm thấy nhân viên.", 404)
        if request.method == "DELETE":
            if item.attendance_records or item.leave_requests:
                return error("Nhân viên đã có dữ liệu chấm công/nghỉ phép. Hãy chuyển trạng thái thay vì xóa.")
            db.session.delete(item); db.session.commit()
            return jsonify({"message": "Đã xóa nhân viên."})
        data = request.get_json() or {}
        for key in ["full_name", "phone", "position", "status"]:
            if key in data: setattr(item, key, data[key])
        for key in ["department_id", "project_id"]:
            if key in data: setattr(item, key, data[key] or None)
        db.session.commit()
        return jsonify(item.as_dict())

    def record_attendance_action(action):
        data = request.get_json(silent=True) or {}
        try:
            employee_id = int(data.get("employee_id"))
        except (ValueError, TypeError):
            return error("Vui lòng chọn nhân viên hợp lệ.")

        employee = db.session.get(Employee, employee_id)
        if not employee:
            return error("Nhân viên không tồn tại.", 404)

        # Dùng giờ Việt Nam để ngày công không bị lệch khi backend chạy trên máy chủ UTC.
        now = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh"))
        today = now.date()
        current_time = now.strftime("%H:%M")
        item = Attendance.query.filter_by(employee_id=employee_id, work_date=today).first()

        if action == "check-in":
            if item and item.check_in:
                return error(f"{employee.full_name} đã Check-in lúc {item.check_in} hôm nay.", 409)
            if not item:
                item = Attendance(employee_id=employee_id, work_date=today, status="Có mặt")
                db.session.add(item)
            item.check_in = current_time
            message = f"Check-in thành công lúc {current_time}."
        else:
            if not item or not item.check_in:
                return error("Chưa có Check-in hôm nay. Bạn cần Check-in trước khi Check-out.", 409)
            if item.check_out:
                return error(f"Đã Check-out lúc {item.check_out}; không thể Check-out lần nữa.", 409)
            if current_time <= item.check_in:
                return error("Giờ Check-out phải sau giờ Check-in.", 409)
            item.check_out = current_time
            message = f"Check-out thành công lúc {current_time}."

        db.session.commit()
        return jsonify({
            "id": item.id, "employee_id": employee.id, "employee": employee.full_name,
            "work_date": today.isoformat(), "check_in": item.check_in,
            "check_out": item.check_out, "message": message
        })

    @app.post("/api/attendance/check-in")
    @role_required("admin", "manager")
    def attendance_check_in():
        return record_attendance_action("check-in")

    @app.post("/api/attendance/check-out")
    @role_required("admin", "manager")
    def attendance_check_out():
        return record_attendance_action("check-out")

    @app.route("/api/attendance", methods=["GET", "POST"])
    @role_required("admin", "manager")
    def attendance():
        if request.method == "POST":
            data = request.get_json() or {}
            try:
                work_date = date.fromisoformat(data.get("work_date") or date.today().isoformat())
                employee_id = int(data.get("employee_id"))
            except (ValueError, TypeError):
                return error("Nhân viên hoặc ngày chấm công không hợp lệ.")
            if not db.session.get(Employee, employee_id): return error("Nhân viên không tồn tại.", 404)
            item = Attendance.query.filter_by(employee_id=employee_id, work_date=work_date).first()
            if not item:
                item = Attendance(employee_id=employee_id, work_date=work_date)
                db.session.add(item)
            item.check_in = data.get("check_in") or item.check_in
            item.check_out = data.get("check_out") or item.check_out
            item.status = data.get("status") or item.status
            item.note = data.get("note") or item.note
            db.session.commit()
            return jsonify({"id": item.id, "message": "Đã lưu chấm công."}), 201
        month = request.args.get("month")
        query = Attendance.query.join(Employee)
        if month:
            try:
                datetime.strptime(month, "%Y-%m")
                query = query.filter(func.to_char(Attendance.work_date, "YYYY-MM") == month) if "postgresql" in str(db.engine.url) else query.filter(func.strftime("%Y-%m", Attendance.work_date) == month)
            except ValueError: return error("Tháng phải có định dạng YYYY-MM.")
        rows = query.order_by(Attendance.work_date.desc()).all()
        return jsonify([{"id": x.id, "employee_id": x.employee_id, "employee": x.employee.full_name, "code": x.employee.code, "work_date": x.work_date.isoformat(), "check_in": x.check_in, "check_out": x.check_out, "status": x.status, "note": x.note} for x in rows])

    @app.route("/api/leaves", methods=["GET", "POST"])
    @role_required("admin", "manager")
    def leaves():
        if request.method == "POST":
            data = request.get_json() or {}
            try:
                start = date.fromisoformat(data["start_date"]); end = date.fromisoformat(data["end_date"])
                employee_id = int(data["employee_id"])
            except (KeyError, ValueError, TypeError):
                return error("Thông tin ngày nghỉ hoặc nhân viên không hợp lệ.")
            if end < start: return error("Ngày kết thúc không được trước ngày bắt đầu.")
            if not db.session.get(Employee, employee_id): return error("Nhân viên không tồn tại.", 404)
            item = LeaveRequest(employee_id=employee_id, start_date=start, end_date=end, reason=data.get("reason") or "Không ghi rõ")
            db.session.add(item); db.session.commit()
            return jsonify({"id": item.id, "status": item.status}), 201
        rows = LeaveRequest.query.order_by(LeaveRequest.id.desc()).all()
        return jsonify([{"id": x.id, "employee_id": x.employee_id, "employee": x.employee.full_name, "start_date": x.start_date.isoformat(), "end_date": x.end_date.isoformat(), "reason": x.reason, "status": x.status} for x in rows])

    @app.patch("/api/leaves/<int:item_id>")
    @role_required("admin", "manager")
    def approve_leave(item_id):
        item = db.session.get(LeaveRequest, item_id)
        if not item: return error("Không tìm thấy đơn nghỉ.", 404)
        status = (request.get_json() or {}).get("status")
        if status not in ["Đã duyệt", "Từ chối", "Chờ duyệt"]: return error("Trạng thái không hợp lệ.")
        item.status = status; db.session.commit()
        return jsonify({"id": item.id, "status": item.status})

    @app.get("/api/reports/attendance.xlsx")
    @role_required("admin", "manager")
    def attendance_excel():
        month = request.args.get("month") or date.today().strftime("%Y-%m")
        try: datetime.strptime(month, "%Y-%m")
        except ValueError: return error("Tháng phải có định dạng YYYY-MM.")
        rows = Attendance.query.join(Employee).all()
        data = [{
            "Mã nhân viên": x.employee.code, "Họ tên": x.employee.full_name,
            "Ngày": x.work_date.isoformat(), "Giờ vào": x.check_in or "",
            "Giờ ra": x.check_out or "", "Trạng thái": x.status, "Ghi chú": x.note or ""
        } for x in rows if x.work_date.strftime("%Y-%m") == month]
        output = BytesIO()
        pd.DataFrame(data, columns=["Mã nhân viên","Họ tên","Ngày","Giờ vào","Giờ ra","Trạng thái","Ghi chú"]).to_excel(output, index=False)
        output.seek(0)
        return send_file(output, as_attachment=True, download_name=f"bang_cham_cong_{month}.xlsx", mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    @app.cli.command("init-db")
    def init_db():
        db.create_all()
        print("Đã tạo các bảng cơ sở dữ liệu.")

    @app.cli.command("create-admin")
    def create_admin():
        username = os.getenv("ADMIN_USERNAME", "admin")
        password = os.getenv("ADMIN_PASSWORD", "ChangeMe123!")
        if User.query.filter_by(username=username).first():
            print("Tài khoản quản trị đã tồn tại."); return
        user = User(username=username, role="admin")
        user.set_password(password)
        db.session.add(user); db.session.commit()
        print(f"Đã tạo tài khoản quản trị: {username}. Hãy đổi mật khẩu sau lần đăng nhập đầu tiên.")

    return app

app = create_app()

if __name__ == "__main__":
    app.run(debug=True, port=5000)
