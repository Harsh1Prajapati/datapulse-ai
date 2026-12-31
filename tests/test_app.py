from fastapi.testclient import TestClient

from datapulse.app import app

client = TestClient(app)


def send(path: str, data: bytes):
    return client.post(path, files={"file": ("test.csv", data, "text/csv")})


def test_report_and_repaired_copy():
    answer = send("/api/report", b"a,b\n1,x\n1,x\n").json()
    assert answer["report"]["rows"] == 2 and answer["changes"] == [{"what": "Repeated rows removed", "count": 1}]
    copy = send("/api/clean", b"a,b\n1,x\n1,x\n")
    assert copy.content.decode("utf-8-sig") == "a,b\r\n1,x\r\n" and "attachment" in copy.headers["content-disposition"]


def test_unusable_file():
    answer = send("/api/report", b"")
    assert answer.status_code == 422 and answer.json() == {"error": "The file is empty."}


def test_page_uses_the_server():
    assert 'data-engine="server"' in client.get("/").text
    assert client.get("/app.js").status_code == 200 and client.get("/api/health").json() == {"ok": True}
