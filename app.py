import os
import re
import requests
from flask import Flask, render_template, request, redirect, url_for, flash, jsonify
from flask_login import (LoginManager, login_user, logout_user,
                         login_required, current_user)
from models import db, User, SavedLocation
from services.weather import search_city, get_forecast, get_air_quality
from services.risk import compute_risk

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}$")

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "change-this-in-production")
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///climate.db"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db.init_app(app)

login_manager = LoginManager(app)
login_manager.login_view = "login"
login_manager.login_message = "Please log in to access this page."


@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/signup", methods=["GET", "POST"])
def signup():
    if current_user.is_authenticated:
        return redirect(url_for("dashboard"))

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if not name or not email or not password:
            flash("All fields are required.", "error")
        elif len(name) < 2 or len(name) > 80:
            flash("Name must be between 2 and 80 characters.", "error")
        elif len(email) > 120 or not EMAIL_RE.match(email):
            flash("Please enter a valid email address.", "error")
        elif len(password) < 8:
            flash("Password must be at least 8 characters.", "error")
        elif User.query.filter_by(email=email).first():
            flash("An account with this email already exists.", "error")
        else:
            user = User(name=name, email=email)
            user.set_password(password)
            db.session.add(user)
            db.session.commit()
            login_user(user)
            flash("Welcome! Your account has been created.", "success")
            return redirect(url_for("dashboard"))

    return render_template("signup.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(url_for("dashboard"))

    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if not EMAIL_RE.match(email):
            flash("Please enter a valid email address.", "error")
            return render_template("login.html")

        user = User.query.filter_by(email=email).first()

        if user and user.check_password(password):
            login_user(user)
            return redirect(request.args.get("next") or url_for("dashboard"))
        flash("Invalid email or password.", "error")

    return render_template("login.html")


@app.route("/logout")
@login_required
def logout():
    logout_user()
    return redirect(url_for("index"))


@app.route("/dashboard")
@login_required
def dashboard():
    return render_template("dashboard.html")


@app.route("/api/search")
def api_search():
    q = request.args.get("q", "").strip()
    if len(q) < 2:
        return jsonify([])
    try:
        return jsonify(search_city(q))
    except requests.RequestException:
        return jsonify({"error": "Search service unavailable"}), 502


@app.route("/api/risk")
def api_risk():
    try:
        lat = float(request.args.get("lat"))
        lon = float(request.args.get("lon"))
    except (TypeError, ValueError):
        return jsonify({"error": "Valid lat and lon are required"}), 400

    try:
        forecast = get_forecast(lat, lon)
        air = get_air_quality(lat, lon)
        result = compute_risk(forecast, air)
        result["location"] = {
            "name": request.args.get("name", ""),
            "lat": lat,
            "lon": lon,
        }
        return jsonify(result)
    except requests.RequestException:
        return jsonify({"error": "Could not fetch climate data"}), 502


@app.route("/compare")
@login_required
def compare():
    return render_template("compare.html")


@app.route("/api/locations", methods=["GET"])
@login_required
def list_locations():
    items = SavedLocation.query.filter_by(user_id=current_user.id)\
        .order_by(SavedLocation.created_at.desc()).all()
    return jsonify([
        {"id": i.id, "name": i.name, "country": i.country, "lat": i.lat, "lon": i.lon}
        for i in items
    ])


@app.route("/api/locations", methods=["POST"])
@login_required
def add_location():
    data = request.get_json(silent=True) or {}
    try:
        name = str(data["name"]).strip()
        lat = float(data["lat"])
        lon = float(data["lon"])
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Invalid location"}), 400

    if not name:
        return jsonify({"error": "Invalid location"}), 400

    exists = SavedLocation.query.filter_by(user_id=current_user.id, name=name).filter(
        db.func.abs(SavedLocation.lat - lat) < 0.01,
        db.func.abs(SavedLocation.lon - lon) < 0.01,
    ).first()
    if exists:
        return jsonify({"error": "Location already saved"}), 409

    item = SavedLocation(user_id=current_user.id, name=name,
                         country=str(data.get("country", ""))[:80], lat=lat, lon=lon)
    db.session.add(item)
    db.session.commit()
    return jsonify({"id": item.id}), 201


@app.route("/api/locations/<int:location_id>", methods=["DELETE"])
@login_required
def delete_location(location_id):
    item = SavedLocation.query.filter_by(id=location_id, user_id=current_user.id).first()
    if not item:
        return jsonify({"error": "Not found"}), 404
    db.session.delete(item)
    db.session.commit()
    return jsonify({"ok": True})


with app.app_context():
    db.create_all()

if __name__ == "__main__":
    app.run(debug=True)