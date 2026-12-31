"""The web server: the page and a small API. Files are checked in memory and never saved."""

from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import DataError, clean, make_report, read_table
from .table import MAX_BYTES

WEB = Path(__file__).resolve().parent.parent / "web"
Upload = Annotated[UploadFile, File(description="A CSV file of up to 10 MB")]

app = FastAPI(title="DataPulse AI", description="A check-up for CSV files.", version="1.0.0")


@app.exception_handler(DataError)
def unusable(_: Request, error: DataError) -> JSONResponse:
    return JSONResponse({"error": str(error)}, status_code=422)


# Plain functions: FastAPI runs them in threads, so one large file does not hold up the other visitors.
@app.post("/api/report")
def report(file: Upload) -> dict:
    """Problems, a description of every column, and patterns that stand out."""
    table = read_table(file.file.read(MAX_BYTES + 1))
    return {"report": make_report(table), "changes": clean(table)[1]}


@app.post("/api/clean", response_class=Response, responses={200: {"content": {"text/csv": {}}}})
def cleaned(file: Upload) -> Response:
    """The same file with the safe repairs made."""
    text, _ = clean(read_table(file.file.read(MAX_BYTES + 1)))
    headers = {"Content-Disposition": 'attachment; filename="clean.csv"'}
    return Response(text.encode("utf-8-sig"), media_type="text/csv", headers=headers)


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def page() -> str:
    # The page can also run without a server; here it is told to use this one.
    return (WEB / "index.html").read_text(encoding="utf-8").replace('data-engine="browser"', 'data-engine="server"')


app.mount("/", StaticFiles(directory=WEB), name="web")
