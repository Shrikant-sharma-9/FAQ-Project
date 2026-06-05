import os
import sys

# Support running from within 'backend' root directory (adds workspace parent folder to Python Path)
# E.g. Render runs from '/opt/render/project/src/backend' and calls 'app.main:app'
current_dir = os.path.dirname(os.path.abspath(__file__)) # .../backend/app
backend_dir = os.path.dirname(current_dir) # .../backend
parent_dir = os.path.dirname(backend_dir) # .../
if parent_dir not in sys.path:
    sys.path.append(parent_dir)

import asyncio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

# Import database initializer and router
from backend.app.database import init_db
from backend.app.routes import router
from backend.app.clustering import run_clustering_job
from backend.app.scraper import scrape_faq

load_dotenv()

app = FastAPI(
    title="Smart FAQ Platform API",
    description="Core backend for semantic search, question clustering, and admin review.",
    version="1.0.0"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For development; restrict to specific frontend URL in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Router
app.include_router(router, prefix="/api")

# Background scheduler loops using asyncio tasks
async def hourly_clustering_scheduler():
    """
    Runs the clustering job hourly.
    """
    # Wait 30 seconds after startup before the first run
    await asyncio.sleep(30)
    while True:
        print("Scheduled Background Task: Starting hourly question clustering...")
        try:
            promoted, total = run_clustering_job()
            print(f"Scheduled Background Task: Clustered {total} items, promoted {promoted} clusters.")
        except Exception as e:
            print(f"Scheduled Background Task Error (Clustering): {e}")
            
        # Wait for 1 hour (3600 seconds)
        await asyncio.sleep(3600)

async def daily_sync_scheduler():
    """
    Syncs/Scrapes the FAQ entries from samagama.in daily.
    """
    # Wait 60 seconds after startup before first run
    await asyncio.sleep(60)
    
    scrape_interval = int(os.getenv("SCRAPE_INTERVAL_HOURS", 24))
    sleep_seconds = scrape_interval * 3600
    
    while True:
        print("Scheduled Background Task: Syncing database FAQ entries from samagama.in...")
        try:
            success = scrape_faq()
            print(f"Scheduled Background Task: Sync complete. Status: {success}")
        except Exception as e:
            print(f"Scheduled Background Task Error (Sync): {e}")
            
        await asyncio.sleep(sleep_seconds)

@app.on_event("startup")
async def startup_event():
    print("Initializing Database schema...")
    try:
        init_db()
        print("Database initialized successfully.")
    except Exception as e:
        print(f"Database initialization failed: {e}")
        
    # Launch async background loops
    asyncio.create_task(hourly_clustering_scheduler())
    asyncio.create_task(daily_sync_scheduler())
    print("Background tasks scheduled.")

@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": "Smart FAQ Platform API",
        "docs_url": "/docs"
    }

if __name__ == "__main__":
    import uvicorn
    # Read host/port config
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", 8000))
    uvicorn.run("backend.app.main:app", host=host, port=port, reload=True)
