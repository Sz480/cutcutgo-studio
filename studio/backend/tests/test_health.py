from fastapi.testclient import TestClient
from studio.backend.main import app


def test_health_returns_ok():
    client = TestClient(app)
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "1.0.0"}


def test_cors_header_present():
    client = TestClient(app)
    response = client.options(
        "/api/health",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"},
    )
    assert response.status_code in (200, 204)
    assert "access-control-allow-origin" in response.headers


def test_shutdown_disconnects_then_exits(monkeypatch):
    """POST /api/shutdown answers, then (after a short timer) closes the port and exits."""
    import os
    import threading

    from fastapi.testclient import TestClient

    from studio.backend import main
    from studio.backend import device_service

    timers = []
    monkeypatch.setattr(threading, "Timer", lambda delay, fn: timers.append(fn) or type("T", (), {"start": lambda self: None})())
    exits = []
    monkeypatch.setattr(os, "_exit", lambda code: exits.append(code))
    calls = []
    monkeypatch.setattr(device_service.get_device_service(), "disconnect", lambda: calls.append("disconnect"))

    r = TestClient(main.app).post("/api/shutdown")
    assert r.status_code == 200 and r.json()["status"] == "shutting down"
    assert len(timers) == 1 and not exits
    timers[0]()
    assert calls == ["disconnect"] and exits == [0]



def test_geometry_endpoint_reports_offsets():
    from fastapi.testclient import TestClient
    from studio.backend import main
    g = TestClient(main.app).get("/api/service/geometry").json()
    assert g["tools"]["pen"]["x_mm"] - g["tools"]["blade"]["x_mm"] == g["pen_to_blade_mm"] == 38.0
    assert g["x_jog_max_mm"] == 343.0 and g["x_travel_mm"] == 345.0
    assert g["tools"]["pen"]["usable_width_mm"] == g["tools"]["blade"]["usable_width_mm"] == 304.8
    # the sensor sits between blade (0) and pen (38)
    assert g["sensor"]["x_mm"] == 23.0 and g["sensor"]["y_mm"] == 44.0
    assert g["sensor_to_blade_mm"] == 23.0 and g["pen_to_sensor_mm"] == 15.0
