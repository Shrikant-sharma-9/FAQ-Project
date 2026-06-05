"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { api, QueueItem, ClusterDetail, AnalyticsData, AuditLogItem, FAQSection } from "@/lib/api";

export default function AdminDashboard() {
  // Auth state
  const [token, setToken] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  
  // Navigation tabs: 'queue' | 'analytics' | 'audit'
  const [activeTab, setActiveTab] = useState<"queue" | "analytics" | "audit">("queue");
  
  // Data states
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [sections, setSections] = useState<FAQSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  
  // Modal states for Moderation
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [clusterDetail, setClusterDetail] = useState<ClusterDetail | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  
  // Edited FAQ fields in Moderation Modal
  const [editedQuestion, setEditedQuestion] = useState("");
  const [editedAnswer, setEditedAnswer] = useState("");
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [selectedSectionTitle, setSelectedSectionTitle] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [moderationLoading, setModerationLoading] = useState(false);

  // Initialize Auth from localStorage
  useEffect(() => {
    const savedToken = localStorage.getItem("admin_token");
    if (savedToken) {
      setToken(savedToken);
    }
  }, []);

  // Fetch relevant tab data when token or tab changes
  useEffect(() => {
    if (!token) return;
    fetchData();
  }, [token, activeTab]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    // Default admin password matching ADMIN_SECRET
    if (passwordInput === "dev-secret-token") {
      localStorage.setItem("admin_token", passwordInput);
      setToken(passwordInput);
      setAuthError("");
    } else {
      setAuthError("Invalid admin access token. Please check .env settings.");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("admin_token");
    setToken(null);
    setPasswordInput("");
  };

  const fetchData = async () => {
    if (!token) return;
    try {
      setLoading(true);
      if (activeTab === "queue") {
        const queueData = await api.getQueue(token);
        setQueue(queueData);
        
        // Also fetch sections for the dropdown in moderation modal
        const faqData = await api.getFAQ();
        setSections(faqData);
      } else if (activeTab === "analytics") {
        const analyticsData = await api.getAnalytics(token);
        setAnalytics(analyticsData);
      } else if (activeTab === "audit") {
        const logsData = await api.getAuditLogs(token);
        setAuditLogs(logsData);
      }
    } catch (err: any) {
      console.error("Fetch failed:", err);
      if (err.message && err.message.includes("403")) {
        handleLogout();
      }
    } finally {
      setLoading(false);
    }
  };

  // Trigger manual sync of scraper
  const handleTriggerSync = async () => {
    if (!token) return;
    try {
      setActionMessage("Syncing with samagama.in FAQ...");
      await api.triggerSync(token);
      setActionMessage("Synchronization complete!");
      fetchData();
    } catch (err) {
      setActionMessage("Synchronization failed.");
      console.error(err);
    }
  };

  // Trigger manual clustering of questions
  const handleTriggerClustering = async () => {
    if (!token) return;
    try {
      setActionMessage("Clustering pending questions...");
      const res = await api.triggerClustering(token);
      setActionMessage(res.message || "Clustering completed!");
      fetchData();
    } catch (err) {
      setActionMessage("Clustering failed.");
      console.error(err);
    }
  };

  // Open moderation modal for a specific cluster
  const handleOpenModeration = async (clusterId: string) => {
    if (!token) return;
    try {
      setModerationLoading(true);
      const detail = await api.getClusterDetail(clusterId, token);
      setClusterDetail(detail);
      setSelectedClusterId(clusterId);
      
      // Seed default inputs
      setEditedQuestion(detail.canonical_question);
      setEditedAnswer("");
      
      // Prefill with first section as default if present
      if (sections.length > 0) {
        setSelectedSectionId(sections[0].section_id);
        setSelectedSectionTitle(sections[0].section_title);
      } else {
        setSelectedSectionId("s-1");
        setSelectedSectionTitle("About the internship");
      }
      
      setModalOpen(true);
    } catch (err) {
      console.error("Could not fetch cluster details:", err);
    } finally {
      setModerationLoading(false);
    }
  };

  // AI draft answer generation
  const handleGenerateDraft = async () => {
    if (!token || !selectedClusterId) return;
    try {
      setDrafting(true);
      const draftRes = await api.generateDraft(selectedClusterId, token);
      setEditedAnswer(draftRes.draft);
      setActionMessage(`Suggested draft loaded via ${draftRes.engine}.`);
    } catch (err) {
      console.error("Draft generation failed:", err);
    } finally {
      setDrafting(false);
    }
  };

  // Moderation Approval
  const handleApprove = async () => {
    if (!token || !selectedClusterId || !editedQuestion.trim() || !editedAnswer.trim()) return;
    try {
      setModerationLoading(true);
      await api.approveFAQ(
        selectedClusterId,
        {
          canonical_question: editedQuestion,
          answer_text: editedAnswer,
          section_id: selectedSectionId,
          section_title: selectedSectionTitle,
          admin_username: "admin"
        },
        token
      );
      setModalOpen(false);
      setActionMessage("FAQ entry published. Check log files for email writeback details.");
      fetchData();
    } catch (err) {
      console.error("FAQ Approval failed:", err);
    } finally {
      setModerationLoading(false);
    }
  };

  // Moderation Rejection
  const handleReject = async () => {
    if (!token || !selectedClusterId) return;
    if (!confirm("Are you sure you want to reject this cluster? This will remove it from the review queue.")) return;
    
    try {
      setModerationLoading(true);
      await api.rejectFAQ(selectedClusterId, token);
      setModalOpen(false);
      setActionMessage("Cluster rejected and archived.");
      fetchData();
    } catch (err) {
      console.error("FAQ rejection failed:", err);
    } finally {
      setModerationLoading(false);
    }
  };

  // --- Render Authentication Page ---
  if (!token) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center px-4 font-sans">
        <div className="max-w-md w-full glass bg-slate-900/60 p-8 rounded-2xl border border-slate-800 shadow-2xl relative">
          <div className="absolute -top-10 left-1/2 transform -translate-x-1/2 w-20 h-20 bg-gradient-to-tr from-blue-500 to-indigo-500 rounded-2xl flex items-center justify-center shadow-lg">
            <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>

          <div className="text-center mt-8 mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-white mb-1">Admin Moderation</h1>
            <p className="text-xs text-slate-400">Smart FAQ Platform Control Dashboard</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="token" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Access Token
              </label>
              <input
                id="token"
                type="password"
                placeholder="Enter password..."
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-xl border border-slate-700 bg-slate-850/60 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder-slate-500 text-center"
              />
            </div>

            {authError && (
              <p className="text-red-400 text-xs text-center font-medium bg-red-950/20 p-2.5 rounded border border-red-900/30">
                {authError}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold rounded-xl transition-all shadow-md active:scale-[0.98]"
            >
              Sign In
            </button>
          </form>

          <div className="text-center mt-6">
            <Link href="/" className="text-xs text-slate-400 hover:text-blue-400 transition-colors">
              &larr; Back to Public FAQ Page
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // --- Render Admin Dashboard ---
  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col font-sans">
      
      {/* Top Navigation */}
      <header className="border-b border-[#222e45] bg-[#0f172a]/80 sticky top-0 z-30 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <svg className="w-5 h-5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              Smart FAQ Admin
            </span>
            <span className="text-xs text-slate-500">v24.2.0</span>
          </div>

          <div className="flex items-center gap-4">
            <Link 
              href="/" 
              className="text-xs text-slate-400 hover:text-white transition-colors flex items-center gap-1"
            >
              Public FAQ
            </Link>
            <button
              onClick={handleLogout}
              className="text-xs font-semibold bg-red-950/40 hover:bg-red-900/40 text-red-400 border border-red-900/30 px-3 py-1.5 rounded-lg transition-colors"
            >
              Log Out
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row gap-8">
        
        {/* Sidebar Nav */}
        <aside className="w-full md:w-64 shrink-0 flex flex-col gap-6">
          
          {/* Quick Action message panel */}
          {actionMessage && (
            <div className="p-3 text-xs bg-slate-900 text-indigo-400 rounded-xl border border-slate-800 animate-pulse flex items-center justify-between">
              <span>{actionMessage}</span>
              <button onClick={() => setActionMessage("")} className="text-slate-500 font-bold">&times;</button>
            </div>
          )}

          {/* Quick Actions Card */}
          <div className="bg-[#151c2c] rounded-xl p-5 border border-[#222e45] shadow-sm">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Sync Control Center</h3>
            <div className="space-y-2.5">
              <button
                onClick={handleTriggerSync}
                className="w-full py-2 px-3 bg-blue-900/40 hover:bg-blue-950/60 text-blue-300 border border-blue-800/40 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                🔄 Sync Live samagama.in FAQ
              </button>
              <button
                onClick={handleTriggerClustering}
                className="w-full py-2 px-3 bg-indigo-900/40 hover:bg-indigo-950/60 text-indigo-300 border border-indigo-800/40 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                🤖 Run Clustering Engine
              </button>
            </div>
          </div>

          {/* Navigation Menu */}
          <nav className="flex flex-col gap-1.5">
            <button
              onClick={() => setActiveTab("queue")}
              className={`w-full py-2.5 px-4 rounded-xl text-left text-sm font-semibold transition-all flex items-center gap-2.5 ${activeTab === 'queue' ? 'bg-blue-600 text-white shadow-md shadow-blue-900/20' : 'bg-transparent text-slate-400 hover:bg-[#151c2c] hover:text-white'}`}
            >
              📋 Review Queue ({queue.length})
            </button>
            <button
              onClick={() => setActiveTab("analytics")}
              className={`w-full py-2.5 px-4 rounded-xl text-left text-sm font-semibold transition-all flex items-center gap-2.5 ${activeTab === 'analytics' ? 'bg-blue-600 text-white shadow-md shadow-blue-900/20' : 'bg-transparent text-slate-400 hover:bg-[#151c2c] hover:text-white'}`}
            >
              📈 Analytics & Stats
            </button>
            <button
              onClick={() => setActiveTab("audit")}
              className={`w-full py-2.5 px-4 rounded-xl text-left text-sm font-semibold transition-all flex items-center gap-2.5 ${activeTab === 'audit' ? 'bg-blue-600 text-white shadow-md shadow-blue-900/20' : 'bg-transparent text-slate-400 hover:bg-[#151c2c] hover:text-white'}`}
            >
              📜 Admin Audit Logs
            </button>
          </nav>
        </aside>

        {/* Tab Content Panel */}
        <main className="flex-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-slate-500 uppercase tracking-wider">Loading Data...</span>
            </div>
          ) : (
            <>
              {/* --- REVIEW QUEUE TAB --- */}
              {activeTab === "queue" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between border-b border-[#222e45] pb-3">
                    <h2 className="text-xl font-bold tracking-tight text-white">Pending Moderation Queue</h2>
                    <span className="text-xs text-slate-400">Unresolved question clusters (Threshold &ge; 5)</span>
                  </div>

                  {queue.length > 0 ? (
                    <div className="bg-[#151c2c] rounded-xl border border-[#222e45] overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#222e45] bg-[#0f172a]/40 text-slate-400 text-xs uppercase tracking-wider font-semibold">
                            <th className="p-4">Canonical Topic</th>
                            <th className="p-4 text-center">Occurrences</th>
                            <th className="p-4">Status</th>
                            <th className="p-4">Promoted At</th>
                            <th className="p-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#222e45] text-sm">
                          {queue.map((item) => (
                            <tr key={item.id} className="hover:bg-[#1c263c]/40 transition-colors">
                              <td className="p-4 font-bold text-slate-100 max-w-sm truncate">{item.canonical_question}</td>
                              <td className="p-4 text-center font-semibold text-indigo-400">{item.occurrence_count}</td>
                              <td className="p-4">
                                <span className={`text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full ${item.status === 'promoted' ? 'bg-amber-950/60 text-amber-400 border border-amber-900/40' : 'bg-slate-800 text-slate-400'}`}>
                                  {item.status}
                                </span>
                              </td>
                              <td className="p-4 text-xs text-slate-400">
                                {item.promoted_at ? new Date(item.promoted_at).toLocaleDateString() : "Active Seed"}
                              </td>
                              <td className="p-4 text-right">
                                <button
                                  onClick={() => handleOpenModeration(item.id)}
                                  className="text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-3 rounded-lg transition-colors"
                                >
                                  Review
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-center py-16 bg-[#151c2c] rounded-xl border border-[#222e45] text-slate-500">
                      <svg className="w-12 h-12 mx-auto mb-2 text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      No pending reviews in the queue! Excellent job.
                    </div>
                  )}
                </div>
              )}

              {/* --- ANALYTICS TAB --- */}
              {activeTab === "analytics" && analytics && (
                <div className="space-y-6">
                  <h2 className="text-xl font-bold border-b border-[#222e45] pb-3 text-white">System Analytics & Coverage</h2>

                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-[#151c2c] rounded-xl p-4 border border-[#222e45]">
                      <span className="text-xs text-slate-400 block uppercase font-semibold">Total FAQ Entries</span>
                      <span className="text-3xl font-extrabold text-white">{analytics.stats.total_faqs}</span>
                    </div>
                    <div className="bg-[#151c2c] rounded-xl p-4 border border-[#222e45]">
                      <span className="text-xs text-slate-400 block uppercase font-semibold">User Questions Logged</span>
                      <span className="text-3xl font-extrabold text-indigo-400">{analytics.stats.total_questions_logged}</span>
                    </div>
                    <div className="bg-[#151c2c] rounded-xl p-4 border border-[#222e45]">
                      <span className="text-xs text-slate-400 block uppercase font-semibold">Search Hit Rate</span>
                      <span className="text-3xl font-extrabold text-green-400">{analytics.stats.hit_rate}%</span>
                    </div>
                    <div className="bg-[#151c2c] rounded-xl p-4 border border-[#222e45]">
                      <span className="text-xs text-slate-400 block uppercase font-semibold">Pending Queue Items</span>
                      <span className="text-3xl font-extrabold text-amber-400">{analytics.stats.pending_reviews}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Top Gap Topics */}
                    <div className="bg-[#151c2c] rounded-xl p-5 border border-[#222e45]">
                      <h3 className="font-bold text-sm text-slate-200 uppercase tracking-wider mb-4 border-b border-[#222e45] pb-2">Top Unanswered Gap Topics</h3>
                      {analytics.gap_topics.length > 0 ? (
                        <div className="space-y-3.5">
                          {analytics.gap_topics.map((g, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-4 text-sm">
                              <span className="text-slate-300 truncate font-medium">{g.topic}</span>
                              <span className="text-indigo-400 font-bold px-2 py-0.5 bg-indigo-950/40 rounded border border-indigo-900/30 whitespace-nowrap">
                                {g.count} asks
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 text-center py-6">No promoted gap topics currently.</p>
                      )}
                    </div>

                    {/* Section Distribution */}
                    <div className="bg-[#151c2c] rounded-xl p-5 border border-[#222e45]">
                      <h3 className="font-bold text-sm text-slate-200 uppercase tracking-wider mb-4 border-b border-[#222e45] pb-2">FAQ Entry Count by Section</h3>
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                        {analytics.section_distribution.map((s, idx) => (
                          <div key={idx} className="flex items-center justify-between text-xs py-1.5 border-b border-[#222e45]/40 last:border-b-0">
                            <span className="text-slate-350 truncate">{s.section}</span>
                            <span className="text-slate-400 font-bold bg-[#0f172a] px-2 py-0.5 rounded border border-[#222e45]">{s.count} entries</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* --- AUDIT LOGS TAB --- */}
              {activeTab === "audit" && (
                <div className="space-y-6">
                  <h2 className="text-xl font-bold border-b border-[#222e45] pb-3 text-white">Administrative Action Audit Logs</h2>
                  
                  {auditLogs.length > 0 ? (
                    <div className="space-y-3.5">
                      {auditLogs.map((log) => (
                        <div key={log.id} className="bg-[#151c2c] rounded-xl p-4 border border-[#222e45] text-xs">
                          <div className="flex items-center justify-between gap-4 mb-2">
                            <span className="font-bold tracking-tight text-white uppercase bg-indigo-950/50 text-indigo-400 border border-indigo-900/30 px-2 py-0.5 rounded">
                              {log.action}
                            </span>
                            <span className="text-slate-450">{new Date(log.created_at).toLocaleString()}</span>
                          </div>
                          
                          <p className="text-slate-400 mb-1">
                            Actioned by: <span className="font-bold text-slate-300">{log.admin_username}</span>
                          </p>
                          
                          {/* Log details toggle box */}
                          <details className="mt-2 text-[11px] bg-[#0f172a] border border-[#222e45] rounded-lg p-2.5 overflow-x-auto font-mono text-slate-450">
                            <summary className="cursor-pointer font-sans text-xs text-indigo-400 font-semibold mb-1">View Details JSON</summary>
                            <pre>{JSON.stringify(log.details, null, 2)}</pre>
                          </details>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-16 text-slate-500 bg-[#151c2c] rounded-xl border border-[#222e45]">
                      No administrative actions logged yet.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* --- MODERATION REVIEW MODAL --- */}
      {modalOpen && clusterDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="bg-[#151c2c] w-full max-w-2xl rounded-2xl border border-[#222e45] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-slide-up">
            
            {/* Header */}
            <div className="px-6 py-4 bg-[#0f172a] border-b border-[#222e45] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Review Pending Topic</h3>
                <p className="text-xs text-slate-400">Total variants count: {clusterDetail.occurrence_count}</p>
              </div>
              <button 
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-white font-bold text-xl"
              >
                &times;
              </button>
            </div>

            {/* Modal Scroll Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              
              {/* Variant phrasings */}
              <div>
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">User variant queries</h4>
                <div className="bg-[#0f172a] border border-[#222e45] rounded-xl p-3.5 max-h-36 overflow-y-auto space-y-2">
                  {clusterDetail.variants.map((v) => (
                    <div key={v.id} className="text-xs bg-[#151c2c] border border-[#222e45]/60 p-2 rounded text-slate-300">
                      <span className="font-semibold text-slate-200">"{v.question_text}"</span>
                      {v.email && <span className="text-[10px] text-slate-500 ml-2">({v.email})</span>}
                      <span className="text-[10px] text-slate-500 block mt-1">Submitted on {new Date(v.created_at).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Form inputs */}
              <div className="space-y-4">
                {/* Editable Question */}
                <div>
                  <label htmlFor="mod-q" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Canonical Question Text
                  </label>
                  <input
                    id="mod-q"
                    type="text"
                    value={editedQuestion}
                    onChange={(e) => setEditedQuestion(e.target.value)}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-900 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Section Selector */}
                <div>
                  <label htmlFor="mod-sec" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Select Section Category
                  </label>
                  <select
                    id="mod-sec"
                    value={selectedSectionId}
                    onChange={(e) => {
                      const selId = e.target.value;
                      setSelectedSectionId(selId);
                      const sec = sections.find(s => s.section_id === selId);
                      if (sec) {
                        setSelectedSectionTitle(sec.section_title);
                      }
                    }}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-900 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {sections.length > 0 ? (
                      sections.map(s => (
                        <option key={s.section_id} value={s.section_id}>{s.section_title}</option>
                      ))
                    ) : (
                      <option value="s-1">About the internship</option>
                    )}
                  </select>
                </div>

                {/* Answer Area */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label htmlFor="mod-a" className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Draft FAQ Answer (Markdown structure supported)
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateDraft}
                      disabled={drafting}
                      className="text-xs font-bold text-indigo-400 hover:text-indigo-300 bg-indigo-950/40 border border-indigo-900/30 px-2 py-1 rounded"
                    >
                      {drafting ? "Drafting..." : "✨ Suggest AI Answer Draft"}
                    </button>
                  </div>
                  <textarea
                    id="mod-a"
                    rows={6}
                    value={editedAnswer}
                    onChange={(e) => setEditedAnswer(e.target.value)}
                    placeholder="Type the approved answer here..."
                    required
                    className="w-full p-4 rounded-xl border border-slate-700 bg-slate-900 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-sans"
                  />
                </div>
              </div>
            </div>

            {/* Footer buttons */}
            <div className="px-6 py-4 bg-[#0f172a] border-t border-[#222e45] flex items-center justify-between">
              <button
                type="button"
                onClick={handleReject}
                disabled={moderationLoading}
                className="px-4 py-2 bg-red-950/40 hover:bg-red-900/40 border border-red-900/30 text-red-400 text-sm font-semibold rounded-xl transition-colors"
              >
                Reject Item
              </button>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-[#1c263c] hover:bg-slate-750 text-slate-300 text-sm font-semibold rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={moderationLoading || !editedQuestion.trim() || !editedAnswer.trim()}
                  className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  {moderationLoading ? "Saving..." : "Approve & Publish"}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-[#222e45] py-4 bg-[#0c1222] text-center text-xs text-slate-500 mt-auto">
        <p>© 2026 Vicharanashala Lab for Education Design, IIT Ropar. Admin Console.</p>
      </footer>
    </div>
  );
}
