"use client";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  ShieldCheck, Database, Trash2, ArrowLeft, Loader2, 
  ChevronRight, ChevronDown, X, AlertOctagon, Search, Activity, 
  MessageSquare, Copy, CheckCheck, Eye, CheckCircle2, User, FileText
} from "lucide-react";
import { useRouter } from "next/navigation";
import { BarChart, Bar, Tooltip, ResponsiveContainer, XAxis, YAxis } from "recharts";

// --- TİP TANIMLAMALARI ---
interface CacheItem { query: string; content: string; pages: number[]; date: string; }
interface FeedbackItem { id: number; query: string; reason: string; date: string; response?: string; pages?: number[]; }
interface MessageItem { id?: string; role: string; content: string; images: string[]; pages: number[]; }
interface SessionItem { id: string; title: string; date: string; messages: MessageItem[]; }
interface UserSessions { user_name: string; user_email: string; sessions: SessionItem[]; }

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const formatImg = (img: string) => img.startsWith('data:') ? img : `data:image/jpeg;base64,${img}`;

export default function AdminDashboard() {
  const router = useRouter();
  
  // --- STATE YÖNETİMİ ---
  const [stats, setStats] = useState({ cache_size: 0, error_count: 0, session_count: 0 });
  const [cacheData, setCacheData] = useState<Record<string, CacheItem>>({});
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  
  const [sessions, setSessions] = useState<UserSessions[]>([]);
  const [chartData, setChartData] = useState<{name: string, sorgu: number}[]>([]);
  
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null); 
  const [searchTerm, setSearchTerm] = useState(""); 
  
  const [activeTab, setActiveTab] = useState("cache"); 
  
  const [selectedCache, setSelectedCache] = useState<CacheItem | null>(null);
  const [selectedSession, setSelectedSession] = useState<(SessionItem & { user_name: string; user_email: string }) | null>(null);

  const [expandedFeedbackId, setExpandedFeedbackId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  // --- VERİ ÇEKME ---
  const fetchData = async () => {
    setIsLoading(true);
    setFetchError(null);
    const token = localStorage.getItem("esas_auth_token");
    const headers = { "Authorization": `Bearer ${token}` };

    try {
      const [cacheRes, fbRes, statsRes, sessRes] = await Promise.all([
        fetch(`${API_URL}/admin/cache`, { headers }),
        fetch(`${API_URL}/admin/feedback`, { headers }),
        fetch(`${API_URL}/admin/stats`, { headers }),
        fetch(`${API_URL}/admin/all_sessions`, { headers })
      ]);

      if (cacheRes.status === 401 || cacheRes.status === 403) throw new Error("Yönetici yetkiniz bulunmamaktadır.");
      if (!cacheRes.ok) throw new Error("Veriler alınamadı.");

      const cache = await cacheRes.json();
      const fbs = await fbRes.json();
      const statsObj = await statsRes.json();
      const sessList = await sessRes.json();

      setCacheData(cache);
      setFeedbacks(fbs);
      setChartData(statsObj.chartData || []);
      setSessions(sessList);
      
      const totalSessions = sessList.reduce((acc: number, user: UserSessions) => acc + user.sessions.length, 0);

      setStats({ 
        cache_size: Object.keys(cache).length, 
        error_count: fbs.length,
        session_count: totalSessions
      });
    } catch (error: any) {
      console.error("Veri çekme hatası:", error);
      setFetchError(error.message || "Sunucuya bağlanılamadı.");
    } finally { 
      setIsLoading(false); 
    }
  };

  useEffect(() => { 
    const token = localStorage.getItem("esas_auth_token");
    if (!token) { router.replace("/"); return; }
    fetchData(); 
  }, []);

  // --- AKSİYONLAR ---
  const handleLogout = () => {
    localStorage.removeItem("esas_auth_token");
    localStorage.removeItem("esas_user_name");
    localStorage.removeItem("esas_role");
    router.replace("/");
  };

  const handleClearCache = async () => {
    if (!confirm("Tüm önbelleği silmek istediğinize emin misiniz? Bu işlem geri alınamaz.")) return;
    const previousCache = cacheData;
    setCacheData({});
    setStats(prev => ({ ...prev, cache_size: 0 }));

    try {
      const response = await fetch(`${API_URL}/admin/cache`, { 
        method: "DELETE",
        headers: { "Authorization": `Bearer ${localStorage.getItem("esas_auth_token")}` }
      });
      if (!response.ok) throw new Error("Başarısız");
    } catch (error) { 
      alert("Silme işlemi sırasında bir hata oluştu."); 
      setCacheData(previousCache); 
      fetchData(); 
    }
  };

  const handleResolveFeedback = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation(); 
    try {
      const response = await fetch(`${API_URL}/admin/feedback/${id}`, { 
        method: "DELETE",
        headers: { "Authorization": `Bearer ${localStorage.getItem("esas_auth_token")}` }
      });
      if (response.ok) {
        setFeedbacks(prev => prev.filter(fb => fb.id !== id));
        setStats(prev => ({...prev, error_count: prev.error_count - 1}));
      }
    } catch (error) { alert("Çözümleme başarısız."); }
  };

  const handleAdminDeleteSession = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    if (!confirm("Bu oturumu yönetici panelinden gizlemek/silmek istediğinize emin misiniz?")) return;
    try {
      const response = await fetch(`${API_URL}/admin/sessions/${sessionId}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${localStorage.getItem("esas_auth_token")}` }
      });
      if (response.ok) {
        setSessions(prev => prev.map(u => ({
            ...u, 
            sessions: u.sessions.filter(s => s.id !== sessionId)
        })).filter(u => u.sessions.length > 0)); 
        setStats(prev => ({...prev, session_count: prev.session_count - 1}));
      }
    } catch (err) { alert("Silme başarısız."); }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // --- YARDIMCI FORMATLAYICILAR ---
  const getFeedbackColor = (reason: string) => {
    if(reason.includes("Ölçü") || reason.includes("Veri")) return "bg-rose-100 text-rose-700 border-rose-200";
    if(reason.includes("Alakasız")) return "bg-orange-100 text-orange-700 border-orange-200";
    if(reason.includes("Uyumsuz")) return "bg-amber-100 text-amber-700 border-amber-200";
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  const isVisionQuery = (text: string) => text.includes("📷") || text.includes("Görsel Analizi");

  // --- FİLTRELEME (ARAMA) ---
  const filteredCache = Object.values(cacheData).filter(item => 
    item.query.toLowerCase().includes(searchTerm.toLowerCase()) || 
    item.content.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredFeedbacks = feedbacks.filter(fb => 
    fb.query.toLowerCase().includes(searchTerm.toLowerCase()) || 
    fb.reason.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredSessions = sessions.map(user => {
    const matchesUser = user.user_name.toLowerCase().includes(searchTerm.toLowerCase()) || user.user_email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchedSessions = user.sessions.filter(s => s.title.toLowerCase().includes(searchTerm.toLowerCase()));

    if (matchesUser) return user; 
    if (matchedSessions.length > 0) return { ...user, sessions: matchedSessions }; 
    return null;
  }).filter(Boolean) as UserSessions[];

  const getTabCount = (tab: string) => {
    if(tab === "cache") return filteredCache.length;
    if(tab === "sessions") return filteredSessions.reduce((acc, user) => acc + user.sessions.length, 0);
    if(tab === "feedback") return filteredFeedbacks.length;
    return 0;
  };

  return (
    // YENİ: Arka plan renkleri Chat sayfasıyla uyumlu, daha derin bir gradient'e çevrildi
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-slate-100 to-indigo-50/30 font-sans text-slate-800 flex flex-col relative overflow-hidden">
      
      {/* 🧱 HEADER - Glassmorphism Revizyonu */}
      <header className="bg-white/80 backdrop-blur-xl border-b border-white sticky top-0 z-30 shadow-[0_4px_24px_rgba(0,0,0,0.02)] shrink-0">
        <div className="max-w-[90rem] mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={handleLogout} title="Güvenli Çıkış Yap" className="p-2.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-rose-600 transition-all active:scale-95"><ArrowLeft size={20} /></button>
            <div className="h-8 w-[1px] bg-slate-200 mx-2" />
            <div className="flex items-center gap-3">
              <div className="bg-gradient-to-br from-slate-800 to-slate-900 p-2.5 rounded-xl text-white shadow-lg shadow-slate-200"><ShieldCheck size={20} /></div>
              <h1 className="text-xl font-black tracking-tight uppercase hidden sm:block text-slate-800">SİSTEM YÖNETİMİ</h1>
            </div>
          </div>
          <div className="px-4 py-2 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-100/50 text-emerald-700 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> YETKİLİ ERİŞİMİ
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[90rem] w-full mx-auto p-4 md:p-8 space-y-8 overflow-y-auto">
        
        {fetchError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-2xl flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-3"><AlertOctagon size={20} /> <strong>Erişim Hatası:</strong> {fetchError}</div>
            <button onClick={handleLogout} className="text-sm font-bold underline hover:text-rose-800">Ana Sayfaya Dön</button>
          </div>
        )}

        {/* 🧱 İSTATİSTİK VE GRAFİK KARTLARI - Gradient ve Shadow Revizyonu */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          
          <div className="bg-white/80 backdrop-blur-md p-6 rounded-[2rem] border border-white shadow-lg shadow-slate-200/50 flex flex-col justify-between group hover:shadow-xl transition-all">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-gradient-to-br from-indigo-100 to-indigo-200 text-indigo-700 rounded-2xl flex items-center justify-center shadow-inner border border-white"><Database size={24}/></div>
              <button onClick={handleClearCache} disabled={stats.cache_size === 0} className="text-[10px] font-bold text-rose-600 bg-rose-50 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-rose-100 hover:text-rose-700 transition-all active:scale-95 disabled:opacity-50">
                <Trash2 size={12}/> TEMİZLE
              </button>
            </div>
            <div>
              <p className="text-indigo-600/70 text-[10px] font-black uppercase tracking-widest">AKTİF ÖNBELLEK</p>
              <h3 className="text-4xl font-black mt-1 text-slate-800">{stats.cache_size} <span className="text-lg text-slate-400 font-medium">Sorgu</span></h3>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md p-6 rounded-[2rem] border border-white shadow-lg shadow-slate-200/50 flex flex-col justify-between group hover:shadow-xl transition-all">
            <div className="w-12 h-12 bg-gradient-to-br from-emerald-100 to-emerald-200 text-emerald-700 rounded-2xl flex items-center justify-center mb-4 shadow-inner border border-white"><MessageSquare size={24}/></div>
            <div>
              <p className="text-emerald-600/70 text-[10px] font-black uppercase tracking-widest">Kayıtlı Oturumlar</p>
              <h3 className="text-4xl font-black mt-1 text-slate-800">{stats.session_count} <span className="text-lg text-slate-400 font-medium">Sohbet</span></h3>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md p-6 rounded-[2rem] border border-white shadow-lg shadow-slate-200/50 flex flex-col justify-between group hover:shadow-xl transition-all">
            <div className="w-12 h-12 bg-gradient-to-br from-rose-100 to-rose-200 text-rose-700 rounded-2xl flex items-center justify-center mb-4 shadow-inner border border-white"><AlertOctagon size={24}/></div>
            <div>
              <p className="text-rose-600/70 text-[10px] font-black uppercase tracking-widest">Bekleyen Hatalar</p>
              <h3 className="text-4xl font-black mt-1 text-slate-800">{stats.error_count} <span className="text-lg text-slate-400 font-medium">Rapor</span></h3>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md p-6 rounded-[2rem] border border-white shadow-lg shadow-slate-200/50 flex flex-col justify-between hidden lg:flex">
             <div className="flex items-center gap-2 mb-2 text-indigo-600"><Activity size={18}/> <p className="text-[10px] font-black uppercase tracking-widest">SON 7 GÜN TRAFİĞİ</p></div>
             <div className="h-24 w-full mt-2">
               <ResponsiveContainer width="100%" height="100%">
                 <BarChart data={chartData}>
                   <Tooltip cursor={{fill: '#f1f5f9'}} contentStyle={{borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1)', fontSize:'12px', fontWeight:'bold'}}/>
                   <Bar dataKey="sorgu" fill="url(#colorUv)" radius={[4, 4, 4, 4]} />
                   {/* Gradient Tanımlaması */}
                   <defs>
                     <linearGradient id="colorUv" x1="0" y1="0" x2="0" y2="1">
                       <stop offset="5%" stopColor="#6366f1" stopOpacity={0.8}/>
                       <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.8}/>
                     </linearGradient>
                   </defs>
                 </BarChart>
               </ResponsiveContainer>
             </div>
          </div>
        </div>

        {/* 🧱 ANA İÇERİK VE ARAMA ALANI */}
        <div className="bg-white/90 backdrop-blur-xl rounded-[2.5rem] border border-white shadow-xl shadow-slate-200/40 overflow-hidden flex flex-col min-h-[500px]">
          
          {/* TAB VE ARAMA ÇUBUĞU */}
          <div className="p-4 border-b border-slate-100 flex flex-col xl:flex-row gap-4 items-center justify-between bg-white/50">
            <div className="flex w-full xl:w-auto bg-slate-100/50 p-1.5 rounded-2xl border border-slate-200/50 overflow-x-auto scrollbar-hide">
              <button onClick={() => setActiveTab("cache")} className={`flex-1 whitespace-nowrap px-6 py-2.5 text-sm font-bold transition-all rounded-xl ${activeTab === "cache" ? "text-indigo-700 bg-white shadow-md border border-white" : "text-slate-500 hover:text-slate-800 hover:bg-white/50"}`}>Önbellek</button>
              <button onClick={() => setActiveTab("sessions")} className={`flex-1 whitespace-nowrap px-6 py-2.5 text-sm font-bold transition-all rounded-xl ${activeTab === "sessions" ? "text-emerald-700 bg-white shadow-md border border-white" : "text-slate-500 hover:text-slate-800 hover:bg-white/50"}`}>Oturumlar</button>
              <button onClick={() => setActiveTab("feedback")} className={`flex-1 whitespace-nowrap px-6 py-2.5 text-sm font-bold transition-all rounded-xl ${activeTab === "feedback" ? "text-rose-700 bg-white shadow-md border border-white" : "text-slate-500 hover:text-slate-800 hover:bg-white/50"}`}>Hatalar</button>
            </div>

            <div className="relative w-full xl:w-80">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-indigo-400" size={18} />
              <input 
                type="text" 
                placeholder={`${activeTab === 'sessions' ? 'Kullanıcı veya başlık...' : 'İçerik'} ara... (${getTabCount(activeTab)})`} 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-400 transition-all shadow-sm placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* İÇERİK LİSTELERİ */}
          <div className="p-6 bg-slate-50/30 flex-1">
            {isLoading ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4 py-32">
                <Loader2 className="animate-spin text-indigo-600" size={40}/>
                <p className="text-sm font-bold tracking-widest uppercase text-indigo-900/60 animate-pulse">Veriler Çekiliyor...</p>
              </div>
            ) : (
              <>
                {/* --- 1. ÖNBELLEK SEKMESİ --- */}
                {activeTab === "cache" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                    {filteredCache.length > 0 ? filteredCache.map((item, i) => {
                      const isVision = isVisionQuery(item.content);
                      return (
                        <div key={i} onClick={() => setSelectedCache(item)} className="p-5 bg-white border border-slate-200 shadow-sm rounded-3xl cursor-pointer hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-100 transition-all group flex flex-col justify-between h-40">
                          <div>
                            <div className="flex justify-between items-start mb-3">
                              <div className="flex gap-2">
                                <span className="text-[9px] font-black text-slate-500 bg-slate-100 px-2 py-1 rounded-md uppercase tracking-widest">{item.date}</span>
                                <span className={`text-[9px] font-black px-2 py-1 rounded-md uppercase tracking-widest flex items-center gap-1 ${isVision ? 'bg-purple-100 text-purple-700' : 'bg-indigo-100 text-indigo-700'}`}>
                                  {isVision ? <Eye size={10}/> : <FileText size={10}/>} {isVision ? "Vision" : "Text"}
                                </span>
                              </div>
                              <div className="w-6 h-6 rounded-full bg-slate-50 flex items-center justify-center group-hover:bg-indigo-50 transition-colors">
                                 <ChevronRight size={14} className="text-slate-400 group-hover:text-indigo-600 transition-colors" />
                              </div>
                            </div>
                            <h4 className="text-sm font-bold text-slate-800 line-clamp-2 leading-relaxed group-hover:text-indigo-900 transition-colors">{item.query}</h4>
                          </div>
                          {item.pages && item.pages.length > 0 && (
                            <div className="flex items-center gap-1 mt-3 overflow-hidden">
                              <span className="text-[10px] font-bold text-slate-400 mr-1">Referans:</span>
                              {item.pages.slice(0,3).map(p => <span key={p} className="text-[9px] font-bold bg-slate-50 border border-slate-100 text-slate-600 px-1.5 py-0.5 rounded shadow-sm">S{p}</span>)}
                              {item.pages.length > 3 && <span className="text-[9px] font-bold text-slate-400">+{item.pages.length - 3}</span>}
                            </div>
                          )}
                        </div>
                      )
                    }) : <div className="col-span-full py-20 text-center text-slate-400 font-bold">Önbellek verisi bulunamadı.</div>}
                  </div>
                )}

                {/* --- 2. OTURUMLAR SEKMESİ --- */}
                {activeTab === "sessions" && (
                  <div className="space-y-6">
                    {filteredSessions.length > 0 ? filteredSessions.map((userGroup, uIndex) => (
                      <div key={uIndex} className="bg-white p-5 md:p-6 rounded-3xl border border-slate-100 shadow-sm">
                        <div className="flex items-center gap-3 mb-4 border-b border-slate-100 pb-4">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-100 to-purple-100 text-indigo-700 border border-indigo-200/50 flex items-center justify-center font-black uppercase shadow-inner"><User size={18}/></div>
                          <div>
                            <h4 className="font-black text-slate-800">{userGroup.user_name}</h4>
                            <p className="text-[10px] font-bold text-slate-400">{userGroup.user_email}</p>
                          </div>
                          <div className="ml-auto bg-slate-50 px-3 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-500 shadow-sm">
                            {userGroup.sessions.length} Oturum
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {userGroup.sessions.map((sess, i) => (
                            <div key={i} onClick={() => setSelectedSession({...sess, user_name: userGroup.user_name, user_email: userGroup.user_email})} className="p-4 md:p-5 bg-white border border-slate-200 shadow-sm rounded-2xl cursor-pointer hover:border-emerald-300 hover:shadow-lg hover:shadow-emerald-100 transition-all group flex flex-col justify-between relative overflow-hidden">
                              <div className="flex justify-between items-start mb-3">
                                <span className="text-[9px] font-black text-emerald-700 bg-emerald-100 px-2 py-1 rounded-md uppercase tracking-widest">{sess.date}</span>
                                
                                <button onClick={(e) => handleAdminDeleteSession(e, sess.id)} className="opacity-0 group-hover:opacity-100 p-1.5 bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-all border border-rose-100" title="Yönetici Panelinden Gizle">
                                  <Trash2 size={14}/>
                                </button>
                              </div>
                              <h4 className="text-[13px] font-bold text-slate-800 line-clamp-2 mb-3 leading-snug group-hover:text-emerald-900 transition-colors">{sess.title}</h4>
                              <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-auto pt-3 border-t border-slate-50"><MessageSquare size={12}/> {sess.messages?.length || 0} Mesaj Kaydı</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )) : <div className="col-span-full py-20 text-center text-slate-400 font-bold">Oturum kaydı bulunamadı.</div>}
                  </div>
                )}

                {/* --- 3. HATALAR SEKMESİ --- */}
                {activeTab === "feedback" && (
                  <div className="space-y-3 max-w-4xl mx-auto">
                    {filteredFeedbacks.length > 0 ? filteredFeedbacks.map((fb, i) => {
                      const colorClass = getFeedbackColor(fb.reason);
                      const isExpanded = expandedFeedbackId === fb.id;

                      return (
                        <div key={i} className={`bg-white border shadow-sm rounded-2xl flex flex-col overflow-hidden transition-all ${isExpanded ? 'border-indigo-300 shadow-md ring-4 ring-indigo-50' : 'border-slate-200 hover:border-slate-300 hover:shadow-md'}`}>
                          
                          <div 
                            onClick={() => setExpandedFeedbackId(isExpanded ? null : fb.id)}
                            className="p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 cursor-pointer"
                          >
                            <div className="flex-1 w-full">
                              <div className="flex items-center gap-2 mb-2">
                                <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-1 border rounded-md ${colorClass}`}>{fb.reason}</span>
                                <span className="text-xs font-bold text-slate-400">{fb.date}</span>
                              </div>
                              <p className={`text-sm font-bold p-3 rounded-xl border line-clamp-3 transition-colors ${isExpanded ? 'bg-indigo-50/50 border-indigo-100 text-indigo-900' : 'bg-slate-50 border-slate-100 text-slate-700'}`}>{fb.query}</p>
                            </div>
                            
                            <div className="w-full md:w-auto flex items-center justify-end gap-3 pt-2 md:pt-0">
                              <button onClick={(e) => handleResolveFeedback(fb.id, e)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white rounded-xl text-xs font-black transition-all border border-emerald-100 hover:border-emerald-500 shadow-sm">
                                <CheckCircle2 size={16}/> ÇÖZÜLDÜ
                              </button>
                              <div className={`p-2 rounded-xl transition-all duration-300 ${isExpanded ? 'rotate-180 bg-indigo-100 text-indigo-700' : 'bg-slate-50 text-slate-400'}`}>
                                <ChevronDown size={20} />
                              </div>
                            </div>
                          </div>

                          <AnimatePresence>
                            {isExpanded && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.3, ease: "easeInOut" }}
                                className="border-t border-slate-100 bg-slate-50/50"
                              >
                                <div className="p-5 md:px-6 space-y-4">
                                  
                                  <div>
                                    <label className="text-[10px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-1.5 mb-2">
                                      <Database size={14}/> Sistem (Yapay Zeka) Yanıtı
                                    </label>
                                    <div className="text-sm text-slate-700 bg-white p-4 rounded-xl border border-slate-200 font-medium whitespace-pre-wrap leading-relaxed shadow-sm">
                                      {fb.response || "Bu hata bildirimi için kaydedilmiş eski bir yanıt bulunamadı."}
                                    </div>
                                  </div>

                                  {fb.pages && fb.pages.length > 0 && (
                                    <div>
                                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2">
                                        <FileText size={14}/> Sunulan Referans Sayfalar
                                      </label>
                                      <div className="flex flex-wrap gap-2">
                                        {fb.pages.map((p, idx) => (
                                          <span key={idx} className="text-xs font-bold bg-white border border-slate-200 text-slate-600 px-3 py-1.5 rounded-lg shadow-sm">
                                            Sayfa {p}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )
                    }) : <div className="py-20 text-center text-slate-400 font-bold">Bekleyen hata bildirimi bulunmamaktadır. Harika!</div>}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      {/* 🚀 SAĞDAN KAYAN ÇEKMECE PANELLERİ (DRAWER) */}
      <AnimatePresence>
        
        {/* ÖNBELLEK ÇEKMECESİ */}
        {selectedCache && (
          <div className="fixed inset-0 z-[1000] flex justify-end bg-slate-900/40 backdrop-blur-sm">
            <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="w-full max-w-2xl h-full bg-white shadow-2xl flex flex-col border-l border-white">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white shrink-0">
                <div className="flex items-center gap-4">
                  <div className="bg-gradient-to-br from-indigo-100 to-purple-100 text-indigo-700 p-3 rounded-2xl border border-indigo-200/50 shadow-inner"><Database size={24}/></div>
                  <div>
                    <h3 className="font-black text-lg text-slate-800">Önbellek İncelemesi</h3>
                    <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest">{selectedCache.date}</p>
                  </div>
                </div>
                <button onClick={() => setSelectedCache(null)} className="p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-700 rounded-xl transition-colors"><X size={24}/></button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
                <div>
                  <label className="flex items-center gap-2 text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-2"><Search size={14}/> Yapay Zeka İşlemi & Sorgu</label>
                  <div className="p-5 bg-white border border-slate-200 shadow-sm rounded-2xl text-[13px] font-medium text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {selectedCache.query.includes("content='") 
                      ? <><span className="text-purple-600 font-bold block mb-2 text-xs">📷 Görselden Çıkarılan Anahtar Kelimeler:</span>{selectedCache.query}</>
                      : selectedCache.query}
                  </div>
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between mb-2">
                     <label className="flex items-center gap-2 text-[10px] font-black text-emerald-600 uppercase tracking-widest"><Database size={14}/> Sistem Yanıtı</label>
                     <button onClick={() => handleCopy(selectedCache.content)} className="flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-indigo-600 transition-colors bg-white px-2 py-1 rounded-md border border-slate-200 shadow-sm active:scale-95">
                       {copied ? <CheckCheck size={14} className="text-emerald-500"/> : <Copy size={14}/>} {copied ? "KOPYALANDI" : "KOPYALA"}
                     </button>
                  </div>
                  <div className="p-5 bg-slate-900 text-slate-200 border border-slate-800 rounded-2xl text-[13px] leading-relaxed whitespace-pre-wrap font-mono shadow-inner overflow-x-auto">
                    {selectedCache.content}
                  </div>
                </div>

                {selectedCache.pages && selectedCache.pages.length > 0 && (
                  <div>
                    <label className="flex items-center gap-2 text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2"><FileText size={14}/> Referans Alınan Mevzuat Sayfaları</label>
                    <div className="flex flex-wrap gap-2 p-4 bg-white border border-slate-200 rounded-2xl shadow-sm">
                      {selectedCache.pages.map((p, idx) => (
                        <span key={idx} className="bg-slate-50 text-slate-600 border border-slate-200 text-xs font-bold px-3 py-1.5 rounded-lg shadow-sm">
                          Sayfa {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}

        {/* OTURUM ÇEKMECESİ */}
        {selectedSession && (
          <div className="fixed inset-0 z-[1000] flex justify-end bg-slate-900/40 backdrop-blur-sm">
            <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="w-full max-w-2xl h-full bg-[#f8fafc] shadow-2xl flex flex-col border-l border-white">
              
              <div className="p-6 border-b border-slate-200/50 flex flex-col bg-white shrink-0 shadow-sm relative z-10">
                <div className="flex justify-between items-start mb-2">
                   <h3 className="font-black text-xl text-slate-800 truncate pr-4">{selectedSession.title}</h3>
                   <button onClick={() => setSelectedSession(null)} className="p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-700 rounded-xl transition-colors shrink-0"><X size={24}/></button>
                </div>
                <div className="flex items-center gap-4 text-xs font-bold text-slate-500">
                  <span className="flex items-center gap-1 text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-1 rounded-md"><User size={14}/> {selectedSession.user_name}</span>
                  <span>{selectedSession.date}</span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {selectedSession.messages && selectedSession.messages.length > 0 ? selectedSession.messages.map((msg, idx) => (
                  <div key={idx} className={`flex flex-col max-w-[85%] ${msg.role === 'user' ? 'self-end items-end ml-auto' : 'self-start items-start'}`}>
                    
                    {msg.images && msg.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2 justify-end">
                        {msg.images.map((img, i) => (
                           <img key={i} src={formatImg(img)} className="h-24 object-cover rounded-xl border border-white shadow-md" alt="Upload" />
                        ))}
                      </div>
                    )}
                    
                    <div className={`p-4 rounded-2xl shadow-md text-[13px] leading-relaxed whitespace-pre-wrap font-medium ${msg.role === 'user' ? 'bg-gradient-to-br from-indigo-600 to-purple-600 text-white rounded-tr-sm border border-indigo-500' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm'}`}>
                      {msg.content}
                    </div>
                    
                    {msg.role === 'assistant' && msg.pages && msg.pages.length > 0 && (
                      <div className="mt-1.5 flex gap-1">
                        {msg.pages.slice(0,3).map(p => <span key={p} className="text-[9px] font-bold bg-white border border-slate-200 shadow-sm text-slate-600 px-1.5 py-0.5 rounded">S{p}</span>)}
                      </div>
                    )}
                  </div>
                )) : <div className="text-center text-slate-400 font-bold py-10">Bu oturumda henüz mesaj yok.</div>}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}