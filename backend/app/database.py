import os
import uuid
import json
from datetime import datetime
from dotenv import load_dotenv
from sqlalchemy import (
    create_engine, Column, String, Text, Float, Integer, DateTime, ForeignKey, select, func
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from sqlalchemy.types import TypeDecorator

# Load environment variables
load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///faq.db")

# Create engine
# For SQLite, we need connect_args={"check_same_thread": False}
if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# SafeVector handles both pgvector (for Postgres) and plain JSON-string storage (for SQLite dev mode)
class SafeVector(TypeDecorator):
    impl = Text
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == 'postgresql':
            try:
                from pgvector.sqlalchemy import Vector
                return dialect.type_descriptor(Vector(1536))
            except ImportError:
                return dialect.type_descriptor(Text)
        else:
            return dialect.type_descriptor(Text)

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if dialect.name == 'postgresql':
            return value  # pgvector expects python list or numpy array
        else:
            return json.dumps(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if dialect.name == 'postgresql':
            # pgvector returns numpy array or list; convert to list of floats for consistency
            if hasattr(value, "tolist"):
                return value.tolist()
            return list(value)
        else:
            return json.loads(value)

# Define Schemas

class FAQEntry(Base):
    __tablename__ = "faq_entries"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    question_id = Column(String(255), unique=True, nullable=True)  # Anchor ID from samagama.in, e.g., "q-1-1"
    section_id = Column(String(255), nullable=True)
    section_title = Column(String(255), nullable=True)
    question_text = Column(Text, nullable=False)
    answer_text = Column(Text, nullable=False)
    embedding = Column(SafeVector, nullable=True)
    source = Column(String(50), default="scraped")  # "scraped" or "admin_approved"
    approved_by = Column(String(255), nullable=True)
    published_at = Column(DateTime, nullable=True)
    last_synced_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    questions = relationship("UserQuestion", back_populates="matched_faq")


class UserQuestion(Base):
    __tablename__ = "user_questions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    question_text = Column(Text, nullable=False)
    embedding = Column(SafeVector, nullable=True)
    cluster_id = Column(String(36), ForeignKey("question_clusters.id"), nullable=True)
    session_id = Column(String(255), nullable=True)
    email = Column(String(255), nullable=True)  # Optional email for notifications when answered
    matched_faq_id = Column(String(36), ForeignKey("faq_entries.id"), nullable=True)
    similarity_score = Column(Float, nullable=True)
    status = Column(String(50), default="pending_cluster")  # "pending_cluster", "clustered", "resolved"
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    matched_faq = relationship("FAQEntry", back_populates="questions")
    cluster = relationship("QuestionCluster", back_populates="questions")


class QuestionCluster(Base):
    __tablename__ = "question_clusters"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    canonical_question = Column(Text, nullable=False)
    centroid_embedding = Column(SafeVector, nullable=True)
    occurrence_count = Column(Integer, default=0)
    threshold = Column(Integer, default=5)
    status = Column(String(50), default="active")  # "active", "promoted", "reviewed", "published", "rejected"
    promoted_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    questions = relationship("UserQuestion", back_populates="cluster")


class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    action = Column(Text, nullable=False)  # e.g., "approve_entry", "reject_cluster", "sync_faq"
    target_id = Column(String(36), nullable=True)  # Reference to relevant object ID
    admin_username = Column(String(255), nullable=False)
    details = Column(Text, nullable=True)  # JSON-string detailing the changes
    created_at = Column(DateTime, default=datetime.utcnow)


# Helper functions for Cosine Similarity Searches

def get_similar_faq_entries(session, query_embedding, limit=5):
    """
    Returns list of (FAQEntry, similarity_score) sorted by similarity descending.
    Uses native pgvector `<=>` (cosine distance) if PostgreSQL, falls back to NumPy in Python if SQLite.
    """
    bind = session.get_bind()
    is_postgres = bind.dialect.name == 'postgresql'

    if is_postgres:
        try:
            # Cosine distance: similarity = 1 - distance
            distance_expr = FAQEntry.embedding.cosine_distance(query_embedding)
            similarity_expr = (1.0 - distance_expr).label("similarity")
            stmt = select(FAQEntry, similarity_expr).order_by(distance_expr).limit(limit)
            results = session.execute(stmt).all()
            return [(row[0], float(row[1])) for row in results]
        except Exception:
            # Fall back if pgvector extension is missing on database or has error
            pass

    # SQLite fallback or Postgres error fallback: compute similarity in Python
    stmt = select(FAQEntry)
    entries = session.scalars(stmt).all()

    import numpy as np
    q_vec = np.array(query_embedding, dtype=np.float32)
    q_norm = np.linalg.norm(q_vec)

    if q_norm == 0 or not entries:
        return [(entry, 0.0) for entry in entries[:limit]]

    scored_entries = []
    for entry in entries:
        if not entry.embedding:
            continue
        e_vec = np.array(entry.embedding, dtype=np.float32)
        e_norm = np.linalg.norm(e_vec)
        if e_norm == 0:
            similarity = 0.0
        else:
            similarity = float(np.dot(q_vec, e_vec) / (q_norm * e_norm))
        scored_entries.append((entry, similarity))

    # Sort by similarity descending
    scored_entries.sort(key=lambda x: x[1], reverse=True)
    return scored_entries[:limit]


def get_nearest_cluster(session, question_embedding):
    """
    Finds the nearest active cluster's QuestionCluster and similarity score.
    Returns (QuestionCluster, similarity_score) or (None, 0.0) if no active clusters.
    """
    bind = session.get_bind()
    is_postgres = bind.dialect.name == 'postgresql'

    if is_postgres:
        try:
            distance_expr = QuestionCluster.centroid_embedding.cosine_distance(question_embedding)
            similarity_expr = (1.0 - distance_expr).label("similarity")
            stmt = select(QuestionCluster, similarity_expr).where(QuestionCluster.status == 'active').order_by(distance_expr).limit(1)
            res = session.execute(stmt).first()
            if res:
                return res[0], float(res[1])
            return None, 0.0
        except Exception:
            pass

    # SQLite/Fallback: load active clusters and calculate in Python
    stmt = select(QuestionCluster).where(QuestionCluster.status == 'active')
    clusters = session.scalars(stmt).all()

    import numpy as np
    q_vec = np.array(question_embedding, dtype=np.float32)
    q_norm = np.linalg.norm(q_vec)
    if q_norm == 0 or not clusters:
        return None, 0.0

    best_cluster = None
    best_sim = -1.0

    for c in clusters:
        if not c.centroid_embedding:
            continue
        c_vec = np.array(c.centroid_embedding, dtype=np.float32)
        c_norm = np.linalg.norm(c_vec)
        if c_norm == 0:
            sim = 0.0
        else:
            sim = float(np.dot(q_vec, c_vec) / (q_norm * c_norm))
        if sim > best_sim:
            best_sim = sim
            best_cluster = c

    return best_cluster, best_sim


def init_db():
    # Attempt to enable pgvector extension if we are on Postgres
    bind = engine
    if bind.dialect.name == 'postgresql':
        with engine.begin() as conn:
            from sqlalchemy import text
            try:
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            except Exception as e:
                print(f"Warning: Could not enable pgvector extension: {e}")
                
    Base.metadata.create_all(bind=engine)
