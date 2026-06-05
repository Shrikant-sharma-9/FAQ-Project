import os
import requests
import copy
from bs4 import BeautifulSoup
from datetime import datetime
from dotenv import load_dotenv

# Import database session, model, and embeddings
from backend.app.database import SessionLocal, FAQEntry, init_db
from backend.app.embeddings import get_embedding

load_dotenv()

SAMAGAMA_FAQ_URL = os.getenv("SAMAGAMA_FAQ_URL", "https://samagama.in/internship/faq")

def scrape_faq():
    """
    Scrapes the live FAQ page at samagama.in, parses sections and questions,
    generates embeddings, and upserts them into the database.
    """
    print(f"Fetching FAQ content from {SAMAGAMA_FAQ_URL}...")
    try:
        response = requests.get(SAMAGAMA_FAQ_URL, timeout=20)
        response.raise_for_status()
        html = response.text
    except Exception as e:
        print(f"Network error: Unable to fetch live FAQ page: {e}")
        return False

    soup = BeautifulSoup(html, "html.parser")
    
    # Initialize the database schema if needed
    init_db()
    session = SessionLocal()

    try:
        # Step 1: Map Section IDs to Titles
        # Sections look like: <h2 id="s-1">1. About the internship <a class="anchor"...>§</a></h2>
        sections_map = {}
        
        # Find all h2 and h3 elements (sections can be either)
        headers = soup.find_all(['h2', 'h3'])
        for h in headers:
            h_id = h.get('id')
            if h_id and h_id.startswith('s-'):
                # Strip the anchor symbol (§) and whitespace
                title = h.get_text().replace('§', '').strip()
                sections_map[h_id] = title
                
        print(f"Found {len(sections_map)} FAQ sections: {list(sections_map.values())}")

        # Step 2: Parse individual FAQ items
        # Items are: <details class="faq-q" id="q-1-1">
        details_tags = soup.find_all('details', class_='faq-q')
        
        if not details_tags:
            print("Warning: No <details class='faq-q'> tags found in the parsed HTML.")
            # Fallback check if the class name varies
            details_tags = soup.find_all('details')
            if not details_tags:
                print("Error: No <details> tags found at all.")
                return False

        count = 0
        for detail in details_tags:
            q_id = detail.get('id')
            if not q_id or not q_id.startswith('q-'):
                continue
                
            summary = detail.find('summary')
            if not summary:
                continue

            # Question Text - strip anchor symbol and trim
            question_text = summary.get_text().replace('§', '').strip()
            
            # Answer Text: content inside <details> excluding the <summary>
            # Clone node, decompose summary, get inner HTML contents
            detail_copy = copy.copy(detail)
            sum_copy = detail_copy.find('summary')
            if sum_copy:
                sum_copy.decompose()
            
            answer_text = detail_copy.decode_contents().strip()
            
            # Determine Section ID from Question ID
            # Structure is q-A-B belonging to s-A
            # E.g., q-13-5 -> s-13
            parts = q_id.split('-')
            if len(parts) >= 2:
                sec_num = parts[1]
                section_id = f"s-{sec_num}"
            else:
                section_id = "s-unknown"

            section_title = sections_map.get(section_id, "General Information")

            # Check if this entry exists
            db_entry = session.query(FAQEntry).filter_by(question_id=q_id).first()
            
            # Embed the question text
            print(f"Generating embedding for: {q_id} - {question_text[:40]}...")
            embedding = get_embedding(question_text)

            if db_entry:
                # Update existing scraped entry
                db_entry.section_id = section_id
                db_entry.section_title = section_title
                db_entry.question_text = question_text
                db_entry.answer_text = answer_text
                db_entry.embedding = embedding
                db_entry.last_synced_at = datetime.utcnow()
            else:
                # Create new entry
                db_entry = FAQEntry(
                    question_id=q_id,
                    section_id=section_id,
                    section_title=section_title,
                    question_text=question_text,
                    answer_text=answer_text,
                    embedding=embedding,
                    source="scraped",
                    last_synced_at=datetime.utcnow()
                )
                session.add(db_entry)
            
            count += 1

        session.commit()
        print(f"Scrape completed successfully: {count} FAQ entries upserted/updated in the database.")
        return True

    except Exception as e:
        session.rollback()
        print(f"Error while parsing and saving scraped FAQ: {e}")
        import traceback
        traceback.print_exc()
        return False
    finally:
        session.close()

if __name__ == "__main__":
    scrape_faq()
