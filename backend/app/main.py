from fastapi import FastAPI

app = FastAPI(
    title="DataPulse AI",
    description="AI-powered data engineering and analytics platform",
    version="0.1.0"
)


@app.get("/")
def root():
    return {
        "message": "DataPulse AI API is running",
        "version": "0.1.0",
        "status": "healthy"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }