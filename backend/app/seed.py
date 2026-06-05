import os
import sys

# Add the parent directory to the path so python can locate the app module
sys.path.append(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from backend.app.scraper import scrape_faq
from backend.app.database import SessionLocal, FAQEntry

if __name__ == "__main__":
    print("Starting database seeding from live FAQ...")
    success = scrape_faq()
    if success:
        session = SessionLocal()
        count = session.query(FAQEntry).count()
        print(f"Database seeded successfully! Total items in DB: {count}")
        session.close()
    else:
        print("Database seeding failed. Check the logs for details.")
