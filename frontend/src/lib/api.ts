const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const API_BASE = `${BACKEND_URL}/api`;

export interface FAQEntryBrief {
  id: string;
  question_id: string | null;
  question_text: string;
  answer_text: string;
  source: string;
  published_at: string | null;
}

export interface FAQSection {
  section_id: string;
  section_title: string;
  entries: FAQEntryBrief[];
}

export interface SearchResultEntry {
  id: string;
  question_id: string | null;
  section_id: string;
  section_title: string;
  question_text: string;
  answer_text: string;
  similarity_score: number;
}

export interface SubmitQuestionResponse {
  status: "match" | "possible_match" | "logged";
  match_type: "exact" | "partial" | "none";
  faq_entry?: {
    id: string;
    question_id: string | null;
    section_title: string;
    question_text: string;
    answer_text: string;
  };
  similarity_score?: number;
  question_id?: string;
  message?: string;
}

export interface QueueItem {
  id: string;
  canonical_question: string;
  occurrence_count: number;
  status: string;
  promoted_at: string | null;
  created_at: string;
}

export interface VariantQuestion {
  id: string;
  question_text: string;
  session_id: string | null;
  email: string | null;
  similarity_score: number | null;
  created_at: string;
}

export interface ClusterDetail {
  id: string;
  canonical_question: string;
  occurrence_count: number;
  status: string;
  promoted_at: string | null;
  created_at: string;
  variants: VariantQuestion[];
}

export interface AIDraftResponse {
  canonical_question: string;
  draft: string;
  engine: string;
}

export interface AnalyticsData {
  stats: {
    total_faqs: number;
    total_questions_logged: number;
    hit_rate: number;
    pending_reviews: number;
    questions_today: number;
  };
  gap_topics: Array<{ topic: string; count: number }>;
  section_distribution: Array<{ section: string; count: number }>;
}

export interface AuditLogItem {
  id: string;
  action: string;
  target_id: string | null;
  admin_username: string;
  details: any;
  created_at: string;
}

// Helper headers creator
function getHeaders(token?: string) {
  const headers: HeadersInit = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

export const api = {
  // --- Public ---
  
  async getFAQ(): Promise<FAQSection[]> {
    const res = await fetch(`${API_BASE}/faq`, { cache: 'no-store' });
    if (!res.ok) throw new Error("Failed to fetch FAQ");
    return res.json();
  },

  async searchFAQ(query: string): Promise<SearchResultEntry[]> {
    const res = await fetch(`${API_BASE}/faq/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error("Failed to search FAQ");
    return res.json();
  },

  async getFAQById(id: string): Promise<any> {
    const res = await fetch(`${API_BASE}/faq/${id}`);
    if (!res.ok) throw new Error("Failed to fetch FAQ item");
    return res.json();
  },

  async submitQuestion(questionText: string, sessionId?: string, email?: string): Promise<SubmitQuestionResponse> {
    const res = await fetch(`${API_BASE}/questions`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ question_text: questionText, session_id: sessionId, email }),
    });
    if (!res.ok) throw new Error("Failed to submit question");
    return res.json();
  },

  // --- Admin ---

  async adminLogin(secret: string): Promise<{ token: string; expires_in: string; token_type: string }> {
    const res = await fetch(`${API_BASE}/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret }),
    });
    if (!res.ok) throw new Error("Invalid credentials");
    return res.json();
  },

  async getQueue(token: string): Promise<QueueItem[]> {
    const res = await fetch(`${API_BASE}/admin/queue`, {
      headers: getHeaders(token),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error("Failed to fetch admin queue");
    return res.json();
  },

  async getClusterDetail(clusterId: string, token: string): Promise<ClusterDetail> {
    const res = await fetch(`${API_BASE}/admin/queue/${clusterId}`, {
      headers: getHeaders(token),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error("Failed to fetch cluster details");
    return res.json();
  },

  async generateDraft(clusterId: string, token: string): Promise<AIDraftResponse> {
    const res = await fetch(`${API_BASE}/admin/queue/${clusterId}/draft`, {
      method: "POST",
      headers: getHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to generate AI draft");
    return res.json();
  },

  async approveFAQ(
    clusterId: string,
    payload: { canonical_question: string; answer_text: string; section_id: string; section_title: string; admin_username: string },
    token: string
  ): Promise<any> {
    const res = await fetch(`${API_BASE}/admin/queue/${clusterId}/approve`, {
      method: "POST",
      headers: getHeaders(token),
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Failed to approve FAQ entry");
    return res.json();
  },

  async rejectFAQ(clusterId: string, token: string, adminUsername: string = "admin"): Promise<any> {
    const res = await fetch(`${API_BASE}/admin/queue/${clusterId}/reject`, {
      method: "POST",
      headers: getHeaders(token),
      body: JSON.stringify({ admin_username: adminUsername }),
    });
    if (!res.ok) throw new Error("Failed to reject cluster");
    return res.json();
  },

  async getAnalytics(token: string): Promise<AnalyticsData> {
    const res = await fetch(`${API_BASE}/admin/analytics`, {
      headers: getHeaders(token),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error("Failed to fetch analytics");
    return res.json();
  },

  async getAuditLogs(token: string): Promise<AuditLogItem[]> {
    const res = await fetch(`${API_BASE}/admin/logs`, {
      headers: getHeaders(token),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error("Failed to fetch audit logs");
    return res.json();
  },

  async triggerSync(token: string): Promise<any> {
    const res = await fetch(`${API_BASE}/admin/sync`, {
      method: "POST",
      headers: getHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to trigger sync");
    return res.json();
  },

  async triggerClustering(token: string): Promise<any> {
    const res = await fetch(`${API_BASE}/admin/cluster`, {
      method: "POST",
      headers: getHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to trigger clustering");
    return res.json();
  }
};
