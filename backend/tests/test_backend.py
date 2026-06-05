import os
import sys
import pytest
import numpy as np
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

# Setup PYTHONPATH resolver for backend imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from backend.app.database import (
    Base, FAQEntry, UserQuestion, QuestionCluster, AdminAuditLog,
    get_similar_faq_entries, get_nearest_cluster
)
from backend.app.embeddings import get_embedding, get_hashing_embedding
from backend.app.clustering import run_clustering_job

# Test database setup (Using isolated in-memory SQLite database)
@pytest.fixture(name="db_session")
def fixture_db_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    SessionClass = sessionmaker(bind=engine)
    session = SessionClass()
    yield session
    session.close()

# --- 1. Embedding Tests ---

def test_embedding_dimensions_and_normalization():
    text = "Can I take leave for college exams in June?"
    vector = get_embedding(text)
    
    # Assert dimensions
    assert len(vector) == 1536
    
    # Assert unit normalized (norm close to 1)
    norm = np.linalg.norm(vector)
    assert pytest.approx(norm, rel=1e-5) == 1.0

def test_embedding_determinism():
    text = "How does Rosetta journaling work?"
    vector1 = get_hashing_embedding(text)
    vector2 = get_hashing_embedding(text)
    
    assert vector1 == vector2

def test_embedding_similarity():
    # Semantically similar questions should have higher similarity than unrelated ones
    v_noc1 = get_hashing_embedding("Where do I upload my NOC?")
    v_noc2 = get_hashing_embedding("Where is the signed NOC uploaded?")
    v_stipend = get_hashing_embedding("Is there any stipend paid to interns?")
    
    sim_similar = np.dot(v_noc1, v_noc2)
    sim_unrelated = np.dot(v_noc1, v_stipend)
    
    assert sim_similar > sim_unrelated

# --- 2. Database & Search Tests ---

def test_similarity_search_sqlite_fallback(db_session):
    # Insert mock FAQ entries
    faq1 = FAQEntry(
        id="faq-1",
        question_id="q-1-1",
        section_title="NOC",
        question_text="Where do I upload my NOC?",
        answer_text="Upload it on the dashboard.",
        embedding=get_embedding("Where do I upload my NOC?")
    )
    faq2 = FAQEntry(
        id="faq-2",
        question_id="q-1-2",
        section_title="Stipend",
        question_text="Do you pay a stipend?",
        answer_text="No, the internship is unpaid.",
        embedding=get_embedding("Do you pay a stipend?")
    )
    db_session.add(faq1)
    db_session.add(faq2)
    db_session.commit()
    
    # Query for NOC upload
    q_emb = get_embedding("How do I upload the signed NOC PDF?")
    matches = get_similar_faq_entries(db_session, q_emb, limit=2)
    
    assert len(matches) == 2
    # The first match should be the NOC question
    assert matches[0][0].id == "faq-1"
    assert matches[0][1] > matches[1][1]  # NOC similarity is higher than stipend

# --- 3. Clustering Engine Tests ---

def test_leader_clustering_and_promotion(db_session, monkeypatch):
    # Mock database session to use the fixture db_session inside run_clustering_job
    # Monkeypatch SessionLocal to return our in-memory session
    monkeypatch.setattr("backend.app.clustering.SessionLocal", lambda: db_session)
    monkeypatch.setattr("backend.app.database.SessionLocal", lambda: db_session)
    
    # Mock get_nearest_cluster to return a high similarity score (0.85) so that
    # all similar queries group into a single cluster for state testing
    def mock_get_nearest_cluster(session, question_embedding):
        from sqlalchemy import select
        cluster = session.scalars(select(QuestionCluster).where(QuestionCluster.status == 'active')).first()
        if cluster:
            return cluster, 0.85
        return None, 0.0
        
    monkeypatch.setattr("backend.app.clustering.get_nearest_cluster", mock_get_nearest_cluster)

    # 1. Populate some pending user questions (similar topic)
    queries = [
        "Is there a stipend?",
        "Do we get stipend?",
        "stipend paid or unpaid?",
        "will I receive a stipend?",
        "stipend details please"
    ]
    
    for idx, q_text in enumerate(queries):
        user_q = UserQuestion(
            id=f"uq-{idx}",
            question_text=q_text,
            embedding=get_embedding(q_text),
            status="pending_cluster"
        )
        db_session.add(user_q)
        
    db_session.commit()
    
    # Set CLUSTER_THRESHOLD env variable to 5 for test promotion
    monkeypatch.setenv("CLUSTER_THRESHOLD", "5")
    
    # Run clustering
    promoted, total = run_clustering_job()
    
    # Assertions
    assert total == 5
    # Since we mocked high similarity, they should all group into 1 cluster
    clusters = db_session.scalars(select(QuestionCluster)).all()
    assert len(clusters) == 1
    
    cluster = clusters[0]
    assert cluster.occurrence_count == 5
    assert cluster.status == "promoted"  # Promoted because count (5) >= threshold (5)
    assert promoted == 1
    
    # All user questions should be assigned to this cluster and marked 'clustered'
    questions = db_session.scalars(select(UserQuestion)).all()
    for q in questions:
        assert q.cluster_id == cluster.id
        assert q.status == "clustered"
