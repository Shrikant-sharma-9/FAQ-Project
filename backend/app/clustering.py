import os
import json
from datetime import datetime
import numpy as np
from sqlalchemy import select

from backend.app.database import (
    SessionLocal, UserQuestion, QuestionCluster, get_nearest_cluster
)

def run_clustering_job() -> tuple[int, int]:
    """
    Background clustering job executing the leader clustering algorithm.
    Groups semantically similar queries and promotes them if occurrence count >= threshold.
    Returns a tuple of (number_of_promoted_clusters, total_questions_clustered).
    """
    session = SessionLocal()
    
    # Load default threshold from environment
    global_threshold = int(os.getenv("CLUSTER_THRESHOLD", 5))
    
    # 1. Fetch pending questions sorted by creation date
    stmt = (
        select(UserQuestion)
        .where(UserQuestion.status == 'pending_cluster')
        .order_by(UserQuestion.created_at.asc())
    )
    pending_questions = session.scalars(stmt).all()
    
    if not pending_questions:
        session.close()
        return 0, 0
        
    print(f"Starting clustering: Found {len(pending_questions)} pending user questions.")
    
    promoted_count = 0
    total_clustered = 0
    
    try:
        for q in pending_questions:
            if not q.embedding:
                continue
                
            q_emb = q.embedding
            
            # 2. Find closest active cluster centroid
            nearest_cluster, similarity = get_nearest_cluster(session, q_emb)
            
            # 3. If similarity exceeds 0.75, merge question into the cluster
            if nearest_cluster and similarity > 0.75:
                print(f"Matching question '{q.question_text[:40]}' to cluster '{nearest_cluster.canonical_question[:40]}' (Similarity: {similarity:.4f})")
                
                q.cluster_id = nearest_cluster.id
                q.status = "clustered"
                
                old_count = nearest_cluster.occurrence_count
                new_count = old_count + 1
                nearest_cluster.occurrence_count = new_count
                
                # Calculate running average centroid embedding
                c_old = np.array(nearest_cluster.centroid_embedding, dtype=np.float32)
                e_new = np.array(q_emb, dtype=np.float32)
                
                # Formula: ((old_centroid * old_count) + new_emb) / new_count
                c_new = (c_old * old_count + e_new) / new_count
                
                # Normalize to unit length
                norm = np.linalg.norm(c_new)
                if norm > 0:
                    c_new = c_new / norm
                    
                nearest_cluster.centroid_embedding = c_new.tolist()
                
                # 5. Check if cluster has crossed threshold for promotion
                if nearest_cluster.status == "active" and nearest_cluster.occurrence_count >= nearest_cluster.threshold:
                    nearest_cluster.status = "promoted"
                    nearest_cluster.promoted_at = datetime.utcnow()
                    promoted_count += 1
                    print(f"Cluster '{nearest_cluster.canonical_question[:40]}' PROMOTED to review queue. (Occurrences: {new_count})")
            
            # 4. Otherwise, establish a new cluster seed
            else:
                print(f"Establishing new cluster seed for question: '{q.question_text[:40]}'")
                
                new_cluster = QuestionCluster(
                    canonical_question=q.question_text,
                    centroid_embedding=q_emb,
                    occurrence_count=1,
                    threshold=global_threshold,
                    status="active"
                )
                session.add(new_cluster)
                session.flush()  # Flush to obtain generated UUID PK
                
                q.cluster_id = new_cluster.id
                q.status = "clustered"
                
            total_clustered += 1
            
        session.commit()
        print(f"Clustering job finished. Total clustered: {total_clustered}, Promoted clusters: {promoted_count}")
        return promoted_count, total_clustered
        
    except Exception as e:
        session.rollback()
        print(f"Error during clustering job: {e}")
        import traceback
        traceback.print_exc()
        return 0, 0
    finally:
        session.close()

if __name__ == "__main__":
    run_clustering_job()
