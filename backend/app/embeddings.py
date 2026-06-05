import os
import hashlib
import numpy as np
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

def get_hashing_embedding(text: str) -> list[float]:
    """
    Deterministic Feature Hashing trick to generate 1536-dimensional unit vectors.
    Words with overlapping characters or text will have higher cosine similarity.
    Does not require any network access or heavy model downloads.
    """
    # Normalize text
    text = text.lower().strip()
    words = text.split()
    
    # Initialize 1536-dim vector
    vec = np.zeros(1536, dtype=np.float32)
    
    # Hash each word into indices to capture semantic words
    for word in words:
        # Use SHA256 to ensure deterministic behavior across platforms/runs
        h = hashlib.sha256(word.encode('utf-8')).hexdigest()
        idx = int(h, 16) % 1536
        vec[idx] += 1.0
    
    # Hash bigrams to capture context
    for i in range(len(words) - 1):
        bigram = f"{words[i]} {words[i+1]}"
        h = hashlib.sha256(bigram.encode('utf-8')).hexdigest()
        idx = int(h, 16) % 1536
        vec[idx] += 0.5

    # Also add character trigrams to handle typos and morphological variations
    for i in range(len(text) - 2):
        trigram = text[i:i+3]
        h = hashlib.sha256(trigram.encode('utf-8')).hexdigest()
        idx = int(h, 16) % 1536
        vec[idx] += 0.2
        
    # Generate a deterministic dense baseline based on the text hash
    h_text = hashlib.sha256(text.encode('utf-8')).hexdigest()
    seed = int(h_text, 16) % (2**32 - 1)
    rng = np.random.default_rng(seed)
    
    # Add a small amount of dense noise to ensure representation
    noise = rng.normal(0, 0.02, 1536)
    vec += noise
    
    # Normalize to unit length (L2 norm)
    norm = np.linalg.norm(vec)
    if norm > 0:
        vec = vec / norm
        
    return vec.tolist()

def get_embedding(text: str) -> list[float]:
    """
    Generates a 1536-dimensional embedding list.
    Attempts OpenAI first, falls back to local Sentence-Transformers if installed,
    and falls back to deterministic Feature Hashing if no keys or models are available.
    """
    if OPENAI_API_KEY:
        try:
            client = OpenAI(api_key=OPENAI_API_KEY)
            response = client.embeddings.create(
                input=[text],
                model="text-embedding-3-small"
            )
            return response.data[0].embedding
        except Exception as e:
            print(f"OpenAI embedding failed, falling back: {e}")
            
    # Try Sentence-Transformers if installed (optional production fallback)
    try:
        from sentence_transformers import SentenceTransformer
        # Note: SentenceTransformers all-MiniLM-L6-v2 outputs 384 dimensions.
        # We project it to 1536 dimensions deterministically.
        model = SentenceTransformer('all-MiniLM-L6-v2')
        emb384 = model.encode(text)
        
        # Deterministic random projection matrix
        rng = np.random.default_rng(42)  # Fixed seed projection matrix
        proj_matrix = rng.normal(0, 1.0, (384, 1536))
        emb1536 = np.dot(emb384, proj_matrix)
        
        # Normalize
        norm = np.linalg.norm(emb1536)
        if norm > 0:
            emb1536 = emb1536 / norm
        return emb1536.tolist()
    except Exception:
        pass

    # Fall back to lightweight deterministic feature hashing
    return get_hashing_embedding(text)
