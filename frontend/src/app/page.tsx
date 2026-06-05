"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { api, FAQSection, SearchResultEntry, SubmitQuestionResponse } from "@/lib/api";

export default function FAQPage() {
  // Theme state
  const [darkMode, setDarkMode] = useState(false);
  
  // Data states
  const [sections, setSections] = useState<FAQSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultEntry[]>([]);
  const [searching, setSearching] = useState(false);
  
  // User Session & Submission States
  const [sessionId, setSessionId] = useState("");
  const [email, setEmail] = useState("");
  const [newQuestion, setNewQuestion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<SubmitQuestionResponse | null>(null);
  const [showSubmitForm, setShowSubmitForm] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<Record<string, string>>({}); // track thumbs up/down

  // UI state: Track expanded FAQ entries (using entry.id)
  const [expandedEntries, setExpandedEntries] = useState<Record<string, boolean>>({});
  // Track expanded sections in list view
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // Initialize Theme and Session
  useEffect(() => {
    // Dark mode check
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme === "dark" || (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
      setDarkMode(true);
      document.documentElement.classList.add("dark");
    } else {
      setDarkMode(false);
      document.documentElement.classList.remove("dark");
    }

    // Anonymous Session UUID creation
    let savedSession = localStorage.getItem("faq_session_id");
    if (!savedSession) {
      savedSession = "session_" + Math.random().toString(36).substring(2, 15);
      localStorage.setItem("faq_session_id", savedSession);
    }
    setSessionId(savedSession);

    // Load FAQs
    loadFAQData();
  }, []);

  const toggleTheme = () => {
    if (darkMode) {
      setDarkMode(false);
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
    } else {
      setDarkMode(true);
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
    }
  };

  const loadFAQData = async () => {
    try {
      setLoading(true);
      const data = await api.getFAQ();
      setSections(data);
      
      // Expand the first two sections by default for readability
      if (data.length > 0) {
        setExpandedSections({
          [data[0].section_id]: true,
          ...(data[1] ? { [data[1].section_id]: true } : {})
        });
      }
    } catch (err) {
      console.error("Error loading FAQs:", err);
    } finally {
      setLoading(false);
    }
  };

  // Debounced search logic
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const results = await api.searchFAQ(searchQuery);
        setSearchResults(results);
      } catch (err) {
        console.error("Search failed:", err);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;

    try {
      setSubmitting(true);
      setSubmitResult(null);
      const res = await api.submitQuestion(newQuestion, sessionId, email);
      setSubmitResult(res);
      
      // Clear inputs on successful logging
      if (res.status === "logged") {
        setNewQuestion("");
      }
      
      // Auto refresh data if a question gets direct matched (shouldn't change FAQ count but keeps state clean)
      loadFAQData();
    } catch (err) {
      console.error("Submission failed:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFeedback = (entryId: string, type: "up" | "down") => {
    setSubmitFeedback(prev => ({
      ...prev,
      [entryId]: type
    }));
    // In production, this would hit an API: POST /api/faq/{id}/feedback
  };

  const toggleEntry = (id: string) => {
    setExpandedEntries(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const toggleSection = (sectionId: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [sectionId]: !prev[sectionId]
    }));
  };

  return (
    <div className="min-h-screen flex flex-col transition-colors duration-300">
      
      {/* Background decoration */}
      <div className="absolute top-0 left-0 w-full h-[500px] bg-gradient-to-b from-blue-50/50 to-transparent dark:from-navy-950/20 dark:to-transparent pointer-events-none -z-10" />
      <div className="absolute top-20 right-10 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute top-80 left-10 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none -z-10" />

      {/* Header */}
      <header className="sticky top-0 z-40 glass w-full border-b border-slate-200/50 dark:border-slate-800/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xl sm:text-2xl font-bold tracking-tight bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400 bg-clip-text text-transparent flex items-center gap-2">
              <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
              Smart FAQ
            </span>
            <span className="hidden sm:inline-block text-xs bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full font-medium border border-blue-100 dark:border-slate-700">
              VINS v24.2
            </span>
          </div>

          <div className="flex items-center gap-4">
            <Link 
              href="/admin" 
              className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              Admin Dashboard
            </Link>

            {/* Dark Mode Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
              aria-label="Toggle dark mode"
            >
              {darkMode ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m12.728 12.728l.707.707M12 8a4 4 0 100 8 4 4 0 000-8z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full">
        
        {/* Hero Banner */}
        <div className="text-center mb-10">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-4 font-outfit">
            Vicharanashala Internship <span className="bg-gradient-to-r from-blue-500 to-indigo-500 bg-clip-text text-transparent">FAQ Hub</span>
          </h1>
          <p className="text-lg text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
            Find immediate answers on the NOC process, standups, teams, selection, and Rosetta journal requirements.
          </p>
        </div>

        {/* Search & Ingestion Box */}
        <div className="mb-12 bg-white dark:bg-[#111827] rounded-2xl p-6 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-100 dark:border-slate-800 transition-all">
          <label htmlFor="search" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Ask a question
          </label>
          <div className="relative mb-4">
            <input
              id="search"
              type="text"
              placeholder="Search or ask anything (e.g. NOC signature, exam leaves, stipend...)"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSubmitResult(null); // clear submit states on new typing
              }}
              className="w-full pl-12 pr-10 py-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-500 text-slate-900 dark:text-white placeholder-slate-400 transition-all shadow-sm"
            />
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              {searching ? (
                <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              ) : (
                <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              )}
            </div>
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                &times;
              </button>
            )}
          </div>

          {/* Search Results Display */}
          {searchQuery.trim() !== "" && (
            <div className="space-y-4 animate-fade-in mt-6">
              <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Top Matches ({searchResults.length})
              </h3>
              
              {searchResults.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50 dark:bg-[#151c2c] rounded-xl overflow-hidden border border-slate-150 dark:border-slate-800">
                  {searchResults.map((entry) => (
                    <div key={entry.id} className="p-4 transition-colors hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full uppercase tracking-wider">
                          {entry.section_title}
                        </span>
                        <span className="text-xs text-slate-400">
                          Match: {Math.round(entry.similarity_score * 100)}%
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-slate-900 dark:text-white mb-2">
                        {entry.question_text}
                      </h4>
                      <div 
                        className="text-sm text-slate-600 dark:text-slate-350 leading-relaxed max-h-40 overflow-y-auto pr-2"
                        dangerouslySetInnerHTML={{ __html: entry.answer_text }}
                      />
                      
                      {/* Thumbs Feedback */}
                      <div className="mt-3 flex items-center justify-between border-t border-slate-200/40 dark:border-slate-700/30 pt-3">
                        <span className="text-xs text-slate-400">Was this helpful?</span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleFeedback(entry.id, "up")}
                            className={`p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 transition-colors ${submitFeedback[entry.id] === 'up' ? 'text-green-500 bg-green-50 dark:bg-green-950/40' : ''}`}
                            aria-label="Thumbs up"
                          >
                            👍
                          </button>
                          <button
                            onClick={() => handleFeedback(entry.id, "down")}
                            className={`p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 transition-colors ${submitFeedback[entry.id] === 'down' ? 'text-red-500 bg-red-50 dark:bg-red-950/40' : ''}`}
                            aria-label="Thumbs down"
                          >
                            👎
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 rounded-xl border border-amber-100 dark:border-amber-950/40 text-sm">
                  We couldn't find an exact match for your question. You can submit it below for our team to review!
                </div>
              )}

              {/* Submit Unresolved Question Link */}
              <div className="text-center pt-2">
                <button
                  onClick={() => {
                    setNewQuestion(searchQuery);
                    setShowSubmitForm(true);
                  }}
                  className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline"
                >
                  Can't find your answer? Submit "{searchQuery}" directly to the review queue
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quick Submit Form toggle */}
        {showSubmitForm && (
          <div className="mb-12 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-900/60 dark:to-indigo-950/20 rounded-2xl p-6 border border-blue-100 dark:border-slate-800 relative animate-fade-in">
            <button 
              onClick={() => setShowSubmitForm(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold"
            >
              &times;
            </button>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              📝 Submit Your Question
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
              If your question is new and enough interns ask it, we'll draft an answer, approve it, and update the live FAQ.
            </p>

            <form onSubmit={handleQuestionSubmit} className="space-y-4">
              <div>
                <label htmlFor="submit-q" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  Your Question
                </label>
                <textarea
                  id="submit-q"
                  rows={3}
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Type your question in detail..."
                  required
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="submit-email" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    Your Email (Optional, to notify you when answered)
                  </label>
                  <input
                    id="submit-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@college.edu"
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={submitting || !newQuestion.trim()}
                    className="w-full py-2.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold rounded-lg transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {submitting ? (
                      <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      "Log Question"
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Submission Response Feedback */}
            {submitResult && (
              <div className="mt-6 p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-150 dark:border-slate-800 animate-slide-up">
                {submitResult.status === "match" && (
                  <div className="space-y-3">
                    <div className="text-green-600 dark:text-green-400 font-semibold text-sm flex items-center gap-1">
                      ✅ Instant Match Found (Similarity: {Math.round((submitResult.similarity_score || 0) * 100)}%):
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200/50 dark:border-slate-800">
                      <h4 className="font-bold text-slate-900 dark:text-white mb-2">{submitResult.faq_entry?.question_text}</h4>
                      <div className="text-sm text-slate-600 dark:text-slate-300" dangerouslySetInnerHTML={{ __html: submitResult.faq_entry?.answer_text || "" }} />
                    </div>
                  </div>
                )}

                {submitResult.status === "possible_match" && (
                  <div className="space-y-3">
                    <div className="text-indigo-600 dark:text-indigo-400 font-semibold text-sm">
                      ℹ️ Possible Match Found (Logged for Admin Review):
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200/50 dark:border-slate-800">
                      <h4 className="font-bold text-slate-900 dark:text-white mb-2">{submitResult.faq_entry?.question_text}</h4>
                      <div className="text-sm text-slate-600 dark:text-slate-350" dangerouslySetInnerHTML={{ __html: submitResult.faq_entry?.answer_text || "" }} />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                      {submitResult.message}
                    </p>
                  </div>
                )}

                {submitResult.status === "logged" && (
                  <div className="text-center py-2">
                    <span className="text-green-600 dark:text-green-400 font-bold block mb-1">🎉 Question Logged!</span>
                    <p className="text-sm text-slate-600 dark:text-slate-350">{submitResult.message}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* FAQ Categories & Entries Accordion */}
        <div className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-outfit border-b border-slate-200 dark:border-slate-800 pb-2">
            Browse FAQ Sections
          </h2>

          {loading ? (
            // Loading Skeletons
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="animate-pulse bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-100 dark:border-slate-800">
                  <div className="h-6 w-1/3 bg-slate-200 dark:bg-slate-800 rounded mb-2" />
                  <div className="h-4 w-2/3 bg-slate-150 dark:bg-slate-850 rounded" />
                </div>
              ))}
            </div>
          ) : sections.length > 0 ? (
            <div className="space-y-4">
              {sections.map((section) => (
                <div 
                  key={section.section_id}
                  className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800/60 overflow-hidden shadow-sm transition-all"
                >
                  {/* Section Title Accordion trigger */}
                  <button
                    onClick={() => toggleSection(section.section_id)}
                    className="w-full px-5 py-4 flex items-center justify-between font-bold text-lg text-slate-900 dark:text-white bg-slate-50/50 hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-slate-800/20 text-left transition-colors border-b border-slate-100 dark:border-slate-800/40"
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-blue-500 font-mono text-sm uppercase px-2 py-0.5 rounded bg-blue-50 dark:bg-slate-800 dark:text-blue-400 border border-blue-100 dark:border-slate-700">
                        {section.section_id.replace("s-", "Sec ")}
                      </span>
                      {section.section_title}
                    </span>
                    <svg
                      className={`w-5 h-5 text-slate-400 transition-transform duration-300 ${expandedSections[section.section_id] ? 'transform rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {/* Section entries container */}
                  {expandedSections[section.section_id] && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {section.entries.map((entry) => (
                        <div key={entry.id} className="p-5">
                          {/* FAQ Question header */}
                          <button
                            onClick={() => toggleEntry(entry.id)}
                            className="w-full text-left font-bold text-slate-950 dark:text-slate-150 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-start justify-between gap-4"
                          >
                            <span className="flex-1">{entry.question_text}</span>
                            <span className="text-xs text-blue-500 bg-blue-50/50 dark:bg-slate-800 dark:text-blue-400 px-1.5 py-0.5 rounded mt-0.5 whitespace-nowrap">
                              {entry.source === 'admin_approved' ? 'New' : 'Live'}
                            </span>
                          </button>

                          {/* FAQ Answer expandable content */}
                          {expandedEntries[entry.id] && (
                            <div className="mt-3 text-slate-650 dark:text-slate-300 leading-relaxed text-sm animate-fade-in">
                              <div 
                                className="space-y-2 prose prose-slate dark:prose-invert max-w-none text-slate-600 dark:text-slate-350"
                                dangerouslySetInnerHTML={{ __html: entry.answer_text }}
                              />
                              
                              {/* Thumbs Feedback */}
                              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-450 dark:text-slate-500">
                                <span>Did this answer your question?</span>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handleFeedback(entry.id, "up")}
                                    className={`p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 transition-colors ${submitFeedback[entry.id] === 'up' ? 'text-green-500 bg-green-50 dark:bg-green-950/40' : ''}`}
                                    aria-label="Helpful"
                                  >
                                    👍 Yes
                                  </button>
                                  <button
                                    onClick={() => handleFeedback(entry.id, "down")}
                                    className={`p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 transition-colors ${submitFeedback[entry.id] === 'down' ? 'text-red-500 bg-red-50 dark:bg-red-950/40' : ''}`}
                                    aria-label="Not helpful"
                                  >
                                    👎 No
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-slate-500">
              No FAQ entries found. Click "Admin Dashboard" to trigger a sync from samagama.in.
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 py-6 bg-white dark:bg-[#0b0f19]">
        <div className="max-w-6xl mx-auto px-4 text-center text-xs text-slate-500 dark:text-slate-450">
          <p>© 2026 Vicharanashala Lab for Education Design, IIT Ropar. All rights reserved.</p>
          <p className="mt-1">Mirroring live FAQ: <a href="https://samagama.in/internship/faq" target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">samagama.in/internship/faq</a></p>
        </div>
      </footer>
    </div>
  );
}
