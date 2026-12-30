# DataPulse AI

An early start on a data analytics API with FastAPI. Only the base is in place so far.

| Address | Answer |
|---|---|
| `/` | Name, version and status |
| `/health` | Health check |
| `/docs` | API page made by FastAPI |

## Run it

```bash
git clone https://github.com/Harsh1Prajapati/datapulse-ai.git
cd datapulse-ai/backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/docs.
