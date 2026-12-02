from datetime import datetime, date
from werkzeug.security import generate_password_hash, check_password_hash
from extensions import db

class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="employee")  # admin, manager, employee
    employee_id = db.Column(db.Integer, db.ForeignKey("employee.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

class Department(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), unique=True, nullable=False)
    description = db.Column(db.String(255))

class Project(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    location = db.Column(db.String(255))
    manager = db.Column(db.String(120))
    status = db.Column(db.String(30), default="Đang thực hiện")

class Employee(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(30), unique=True, nullable=False)
    full_name = db.Column(db.String(160), nullable=False)
    phone = db.Column(db.String(30))
    position = db.Column(db.String(100))
    status = db.Column(db.String(30), default="Đang làm việc")
    department_id = db.Column(db.Integer, db.ForeignKey("department.id"))
    project_id = db.Column(db.Integer, db.ForeignKey("project.id"))
    department = db.relationship("Department", backref="employees")
    project = db.relationship("Project", backref="employees")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def as_dict(self):
        return {
            "id": self.id, "code": self.code, "full_name": self.full_name,
            "phone": self.phone, "position": self.position, "status": self.status,
            "department_id": self.department_id, "department": self.department.name if self.department else "",
            "project_id": self.project_id, "project": self.project.name if self.project else ""
        }

class Attendance(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.Integer, db.ForeignKey("employee.id"), nullable=False)
    work_date = db.Column(db.Date, nullable=False, default=date.today)
    check_in = db.Column(db.String(5))
    check_out = db.Column(db.String(5))
    status = db.Column(db.String(30), default="Có mặt")
    note = db.Column(db.String(255))
    employee = db.relationship("Employee", backref="attendance_records")
    __table_args__ = (db.UniqueConstraint("employee_id", "work_date", name="uq_attendance_employee_date"),)

class LeaveRequest(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.Integer, db.ForeignKey("employee.id"), nullable=False)
    start_date = db.Column(db.Date, nullable=False)
    end_date = db.Column(db.Date, nullable=False)
    reason = db.Column(db.String(255), nullable=False)
    status = db.Column(db.String(30), default="Chờ duyệt")
    employee = db.relationship("Employee", backref="leave_requests")
