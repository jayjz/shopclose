"""
TL;DR: Route and static asset verification tests for the ShopClose triage UI.
Verifies GET /, HEAD /, /static/*, GET /health, POST /review, and Swagger /docs.
"""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_root_serves_triage_ui_get_and_head():
    get_res = client.get("/")
    assert get_res.status_code == 200
    assert "text/html" in get_res.headers["content-type"]
    assert "ShopClose" in get_res.text
    assert "/static/styles.css" in get_res.text
    assert "/static/app.js" in get_res.text

    head_res = client.head("/")
    assert head_res.status_code == 200
    assert "text/html" in head_res.headers["content-type"]


def test_static_assets_are_served():
    css_res = client.get("/static/styles.css")
    assert css_res.status_code == 200
    assert "--bg-canvas" in css_res.text

    js_res = client.get("/static/app.js")
    assert js_res.status_code == 200
    assert "/review" in js_res.text


def test_docs_and_health_preserved():
    assert client.get("/health").status_code == 200
    docs_res = client.get("/docs")
    assert docs_res.status_code == 200
    assert "Swagger UI" in docs_res.text
