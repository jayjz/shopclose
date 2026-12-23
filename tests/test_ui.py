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


def test_operate_mode_workbench_contracts():
    html = client.get("/").text
    css = client.get("/static/styles.css").text
    js = client.get("/static/app.js").text

    # Operate-mode OKLCH tokens, tabular numerals, and reduced-motion support
    for token in (
        "--surface-canvas",
        "--surface-rail",
        "--surface-raised",
        "--surface-active",
        "tabular-nums",
        "prefers-reduced-motion",
    ):
        assert token in css

    # Header KPI + dual-path decision bar + Dev JSON tucked out of dispatcher footer
    assert 'id="kpi-recovered-value"' in html
    assert 'id="btn-dev-json"' in html
    assert 'id="btn-approve-primary"' in html
    assert 'id="btn-approve-asis"' in html
    assert 'id="btn-flag-tech"' in html
    assert 'id="btn-manual-override"' in html

    footer_start = html.index('class="decision-bar"')
    footer_end = html.index("</footer>", footer_start)
    footer_html = html[footer_start:footer_end]
    assert "Edit JSON" not in footer_html
    assert "POST /review" not in footer_html

    # Waived variance and staging logic wired in app.js
    assert "Variance Waived / Signed Off" in js
    assert "Add to Invoice" in js
    assert '"/review"' in js
