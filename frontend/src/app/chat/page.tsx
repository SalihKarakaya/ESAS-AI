"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Send, Bot, User, FileText, CheckCircle2, Building, LogOut, 
  Loader2, Flag, Check, Download, Eye, X, CheckCircle, Circle, 
  ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut, Paperclip, 
  Trash2, Plus, StopCircle, LayoutDashboard, Accessibility,
  Camera, ImagePlus, Menu, Moon, Sun 
} from "lucide-react";
import { useRouter } from "next/navigation";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Backend API URL'si
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// --- ARAYÜZLER (INTERFACES) ---
interface Figure { sekil_no: string; detayli_yorum: string; }
interface Message { 
  id?: string; 
  role: string; 
  content: string; 
  pages?: number[]; 
  figures?: Figure[]; 
  images?: string[]; 
  feedbackGiven?: boolean; 
}
interface ChatSession { id: string; title: string; date: string; }

export default function ChatPage() {
  const router = useRouter();
  
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [isDark, setIsDark] = useState(false);

  // 1. KULLANICI STATE
  const [userName, setUserName] = useState("Kullanıcı");
  const [userToken, setUserToken] = useState("");
  
  // 2. SOHBET YÖNETİMİ
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [activeMessages, setActiveMessages] = useState<Message[]>([]);

  // MOBİL MENÜ STATE
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // 3. GİRDİ VE İŞLEM STATE'LERİ
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState({show: false, message: "", type: "info"});
  const [reportMode, setReportMode] = useState(false);
  const [selectedForReport, setSelectedForReport] = useState<number[]>([]);
  
  // ÇOKLU GÖRSEL YÜKLEME VE KAMERA STATE'LERİ
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false); 
  const abortControllerRef = useRef<AbortController | null>(null);

  // 4. RAG DOKÜMAN PANELİ STATE
  const [evidencePanel, setEvidencePanel] = useState({show: false, pages: [] as number[], figures: [] as Figure[], currentIndex: 0, expandedFigure: null as string | null});
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  // GERİ BİLDİRİM MODALI
  const [feedbackModal, setFeedbackModal] = useState<{show: boolean, msgIndex: number | null}>({show: false, msgIndex: null});

  // TEMA YÜKLEME VE DEĞİŞTİRME
  useEffect(() => {
    const savedTheme = localStorage.getItem("esas_theme");
    if (savedTheme === "dark") setIsDark(true);
  }, []);

  const toggleTheme = () => {
    setIsDark(!isDark);
    localStorage.setItem("esas_theme", !isDark ? "dark" : "light");
  };

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: "", type: "info" }), 3500);
  }, []);

  const formatImageSource = (img: string) => img.startsWith('data:') ? img : `data:image/jpeg;base64,${img}`;
  const extractBase64 = (dataUrl: string) => dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

  const processFiles = (files: File[]) => {
    const validFormats = ['image/jpeg', 'image/png', 'image/webp'];
    let addedCount = 0;
    
    files.forEach(file => {
      if (!validFormats.includes(file.type)) {
        showToast(`${file.name} geçerli bir format değil (Sadece JPG, PNG, WEBP).`, "error");
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
         showToast(`${file.name} çok büyük. Maksimum 10MB yükleyebilirsiniz.`, "error");
         return;
      }
      if (selectedImages.length + addedCount >= 4) {
        showToast("Bir sorguda en fazla 4 görsel yükleyebilirsiniz.", "error");
        return;
      }
      addedCount++;
      const reader = new FileReader(); 
      reader.onloadend = () => setSelectedImages(prev => [...prev, reader.result as string]); 
      reader.readAsDataURL(file); 
    });

    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFiles(Array.from(e.target.files || []));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const fetchSessions = async (token: string) => {
    try {
      const res = await fetch(`${API_URL}/sessions`, { headers: { "Authorization": `Bearer ${token}` }});
      if (res.ok) {
        const data = await res.json();
        setSessions(data);
        if (data.length > 0 && !activeSessionId) {
          setActiveSessionId(data[0].id);
        } else if (data.length === 0) {
          handleNewSession(token);
        }
      } else if (res.status === 401) {
        handleLogout();
      }
    } catch(e) { 
      console.error("Oturumlar çekilemedi", e); 
    } finally {
      setIsPageLoading(false);
    }
  };

  const fetchMessages = async (sessionId: string, token: string) => {
    try {
      const res = await fetch(`${API_URL}/sessions/${sessionId}/messages`, { headers: { "Authorization": `Bearer ${token}` }});
      if (res.ok) {
        const data = await res.json();
        const savedFeedbacks = JSON.parse(localStorage.getItem("esas_feedbacks") || "[]");
        const mappedData = data.map((msg: Message) => ({
            ...msg,
            feedbackGiven: msg.id ? savedFeedbacks.includes(msg.id) : false
        }));
        setActiveMessages(mappedData);
      }
    } catch(e) { console.error("Mesajlar çekilemedi", e); }
  };

  useEffect(() => {
    const token = localStorage.getItem("esas_auth_token");
    if (!token) { router.replace("/"); return; }
    setUserToken(token);
    setUserName(localStorage.getItem("esas_user_name") || "Kullanıcı");
    fetchSessions(token);
  }, []);

  useEffect(() => {
    if (activeSessionId && userToken) {
      fetchMessages(activeSessionId, userToken);
      setEvidencePanel({show: false, pages: [], figures: [], currentIndex: 0, expandedFigure: null});
    }
  }, [activeSessionId, userToken]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isFullScreen) return;
      if (e.key === "ArrowRight") setEvidencePanel(prev => ({ ...prev, currentIndex: (prev.currentIndex + 1) % prev.pages.length }));
      if (e.key === "ArrowLeft") setEvidencePanel(prev => ({ ...prev, currentIndex: (prev.currentIndex - 1 + prev.pages.length) % prev.pages.length }));
      if (e.key === "Escape") { setIsFullScreen(false); setIsZoomed(false); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullScreen, evidencePanel.pages.length]);

  const handleLogout = () => {
    localStorage.clear();
    router.replace("/");
  };

  const handleNewSession = async (token = userToken) => {
    try {
      const res = await fetch(`${API_URL}/sessions`, { 
        method: "POST", 
        headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, 
        body: JSON.stringify({ title: "Yeni Sohbet" }) 
      });
      if (res.ok) {
        const data = await res.json();
        setSessions(prev => [data, ...prev]);
        setActiveSessionId(data.id);
        setActiveMessages([]);
        setReportMode(false);
        setSelectedForReport([]);
        setEvidencePanel({show: false, pages: [], figures: [], currentIndex: 0, expandedFigure: null});
        setIsMobileMenuOpen(false);
      }
    } catch(e) { showToast("Yeni sohbet oluşturulamadı.", "error"); }
  };

  const handleDeleteSession = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await fetch(`${API_URL}/sessions/${id}`, { method: "DELETE", headers: { "Authorization": `Bearer ${userToken}` }});
      const filtered = sessions.filter(s => s.id !== id);
      setSessions(filtered);
      if (filtered.length === 0) handleNewSession(userToken);
      else if (activeSessionId === id) setActiveSessionId(filtered[0].id);
    } catch(e) { showToast("Sohbet silinirken hata oluştu.", "error"); }
  };

  const updateSessionTitleLocally = (newTitle: string) => {
    setSessions(prev => prev.map(s => {
      if (s.id === activeSessionId && s.title === "Yeni Sohbet") {
        return { ...s, title: newTitle.substring(0, 20) + "..." };
      }
      return s;
    }));
  };

  const handleSendMessage = async (customPrompt?: string) => {
    const query = customPrompt || input;
    if ((!query.trim() && selectedImages.length === 0) || isLoading) return;
    
    abortControllerRef.current = new AbortController();
    const tempInput = query;
    const tempImages = [...selectedImages];
    
    setActiveMessages(prev => [...prev, { role: "user", content: tempInput, images: tempImages }]);
    updateSessionTitleLocally(tempInput || "Görsel Analizi");
    setInput(""); 
    setSelectedImages([]); 
    setIsLoading(true);

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: "POST", 
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${userToken}` },
        body: JSON.stringify({ 
          message: tempInput || "Görseldeki durumu detaylıca analiz et.", 
          images_b64: tempImages.map(extractBase64), 
          session_id: activeSessionId 
        }),
        signal: abortControllerRef.current.signal
      });
      
      if (!response.ok) throw new Error("Sunucu API Hatası");
      const data = await response.json();
      
      setActiveMessages(prev => [...prev, { 
        id: data.id, 
        role: "assistant", 
        content: data.answer, 
        pages: data.pages, 
        figures: data.figures 
      }]);
      fetchSessions(userToken); 
      
    } catch (error: any) { 
      if (error.name === 'AbortError') {
        showToast("Üretim durduruldu. Sorunuzu düzenleyebilirsiniz.", "info");
        setInput(tempInput);
        setSelectedImages(tempImages);
      } else {
        showToast(`Hata: ${error.message}`, "error"); 
      }
      setActiveMessages(prev => prev.slice(0, -1));
    } finally { 
      setIsLoading(false); 
      abortControllerRef.current = null;
    }
  };

  const stopGeneration = () => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
  };

  const submitFeedback = async (type: string, msgIndex: number, details: string = "") => {
    const targetAiMsg = activeMessages[msgIndex];
    const targetQueryMsg = activeMessages[msgIndex - 1];

    setActiveMessages(prev => prev.map((msg, i) => i === msgIndex ? { ...msg, feedbackGiven: true } : msg));
    
    if (targetAiMsg?.id) {
        const savedFeedbacks = JSON.parse(localStorage.getItem("esas_feedbacks") || "[]");
        if (!savedFeedbacks.includes(targetAiMsg.id)) {
            savedFeedbacks.push(targetAiMsg.id);
            localStorage.setItem("esas_feedbacks", JSON.stringify(savedFeedbacks));
        }
    }

    if (type === "down") {
      const queryText = targetQueryMsg?.role === 'user' ? targetQueryMsg.content : "Bilinmeyen Sorgu";
      fetch(`${API_URL}/admin/feedback`, { 
        method: "POST", 
        headers: { "Content-Type": "application/json" }, 
        body: JSON.stringify({ 
            query: queryText, 
            reason: details,
            response: targetAiMsg?.content || "", 
            pages: targetAiMsg?.pages || []        
        }) 
      });
    }
    showToast(type === "up" ? "Geri bildirim alındı, teşekkürler!" : "Hata bildirildi. İnceleyeceğiz.", "success");
    setFeedbackModal({show: false, msgIndex: null});
  };

  const handleDownloadReport = async () => {
    if (selectedForReport.length === 0) return showToast("En az bir analiz seçmelisiniz.", "error");
    setIsExporting(true); 
    showToast("PDF Profesyonel formatta hazırlanıyor...", "info");
    
    try {
      const analysesToReport = selectedForReport.map(idx => {
        const userMsg = activeMessages[idx - 1];
        const aiMsg = activeMessages[idx];
        return {
          question: userMsg?.role === 'user' ? userMsg.content : "Görsel İncelemesi",
          answer: aiMsg.content, 
          pages: aiMsg.pages || [], 
          figures: aiMsg.figures || [],
          user_images: userMsg?.images?.map(extractBase64) || []
        };
      });

      const response = await fetch(`${API_URL}/generate_pdf`, {
        method: "POST", 
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ analyses: analysesToReport, user_name: userName })
      });
      if (!response.ok) throw new Error("PDF sunucuda oluşturulamadı");
      
      const blob = await response.blob(); 
      const a = document.createElement('a'); 
      a.href = window.URL.createObjectURL(blob); 
      a.download = `ESAS_Denetim_Raporu_${new Date().getTime()}.pdf`;
      document.body.appendChild(a); 
      a.click(); 
      a.remove();
      
      showToast("PDF Başarıyla İndirildi!", "success"); 
      setReportMode(false); 
      setSelectedForReport([]);
    } catch (e) { 
      showToast("İndirme başarısız oldu. Sunucu bağlantısını kontrol edin.", "error"); 
    } finally { 
      setIsExporting(false); 
    }
  };

  if (isPageLoading) {
    return (
      <div className={`flex h-screen items-center justify-center ${isDark ? 'bg-[#09090b]' : 'bg-[#FAFAFA]'}`}>
        <div className="flex flex-col items-center gap-4">
          <Loader2 className={`animate-spin ${isDark ? 'text-blue-500' : 'text-blue-600'}`} size={44} />
          <span className={`font-semibold tracking-widest text-xs uppercase animate-pulse ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>Sistem Hazırlanıyor...</span>
        </div>
      </div>
    );
  }

  return (
    // DİNAMİK ANA KAPSAYICI - Temiz, Profesyonel ve Sönük Arka Planlar
    <div 
      className={`flex h-screen font-sans overflow-hidden relative transition-colors duration-500 ${isDark ? 'bg-[#09090b] text-zinc-200' : 'bg-[#FAFAFA] text-zinc-900'}`}
      onDragEnter={() => setIsDragging(true)}
      onDragOver={(e) => e.preventDefault()}
    >
      
      {/* ÇOK SÖNÜK ORTAM IŞIĞI (Ambient Light) - Göz yormaz, sadece çok hafif derinlik verir */}
      <div className={`absolute top-[-10%] left-[-10%] w-[50vw] h-[50vw] rounded-full blur-[140px] pointer-events-none z-0 transition-colors duration-500 ${isDark ? 'bg-blue-900/10' : 'bg-blue-500/5'}`}></div>
      <div className={`absolute bottom-[-10%] right-[-10%] w-[40vw] h-[40vw] rounded-full blur-[140px] pointer-events-none z-0 transition-colors duration-500 ${isDark ? 'bg-zinc-800/20' : 'bg-zinc-300/20'}`}></div>

      {/* SÜRÜKLE-BIRAK ARAYÜZÜ */}
      <AnimatePresence>
        {isDragging && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.95 }} 
            className={`absolute inset-0 z-[1000] backdrop-blur-sm m-4 rounded-[2rem] border-2 border-dashed flex flex-col items-center justify-center ${isDark ? 'bg-zinc-900/80 border-blue-500/50' : 'bg-white/80 border-blue-400/50'}`}
            onDragLeave={(e) => {
              if (e.clientX === 0 || e.clientY === 0) setIsDragging(false);
            }}
            onDrop={handleDrop}
          >
            <div className={`p-8 rounded-2xl shadow-xl flex flex-col items-center pointer-events-none ${isDark ? 'bg-zinc-900 border border-zinc-800' : 'bg-white border border-zinc-200'}`}>
              <ImagePlus size={48} className={`mb-3 animate-bounce ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
              <h2 className="text-xl font-bold tracking-tight">Görseli Buraya Bırakın</h2>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOAST BİLDİRİMİ */}
      <AnimatePresence>
        {toast.show && (
          <motion.div initial={{ opacity: 0, y: -50 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className={`fixed top-8 left-1/2 -translate-x-1/2 z-[1500] flex items-center px-6 py-4 rounded-xl shadow-lg text-white backdrop-blur-md border ${toast.type === 'error' ? 'bg-red-500/95 border-red-600' : toast.type === 'success' ? 'bg-emerald-600/95 border-emerald-700' : (isDark ? 'bg-zinc-800/95 border-zinc-700' : 'bg-zinc-900/95 border-zinc-800')}`}>
            <span className="text-sm font-medium tracking-wide">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MOBİL İÇİN ARKA PLAN OVERLAY */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setIsMobileMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* 🧱 SOL PANEL (Geçmiş ve Oturumlar) - Temiz ve Ciddi */}
      <div className={`fixed inset-y-0 left-0 z-50 w-80 border-r flex flex-col transform transition-all duration-300 md:relative md:translate-x-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'} ${isDark ? 'bg-zinc-950/90 border-zinc-800 shadow-2xl backdrop-blur-xl' : 'bg-white border-zinc-200 shadow-sm'}`}>
        <div className={`p-6 border-b ${isDark ? 'border-zinc-800' : 'border-zinc-100'}`}>
          <div className="flex items-center gap-3 mb-8">
            <div className={`p-2.5 rounded-xl ${isDark ? 'bg-blue-500/10 text-blue-500' : 'bg-blue-50 text-blue-600'}`}>
              <Building size={22} />
            </div>
            <h2 className={`text-xl font-bold tracking-tight flex-1 leading-tight ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}>
              Erişilebilirlik <br/> 
              <span className={`text-sm font-medium ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                Analiz Sistemi
              </span>
            </h2>
          </div>
          <button onClick={() => handleNewSession()} className={`w-full py-3 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-all active:scale-95 shadow-sm ${isDark ? 'bg-blue-600 hover:bg-blue-500 text-white' : 'bg-blue-600 hover:bg-blue-700 text-white'}`}>
            <Plus size={18} /> Yeni Sohbet
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-1 scrollbar-hide">
          <p className={`text-[11px] font-semibold uppercase tracking-wider mb-3 px-2 ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>Geçmiş Oturumlar</p>
          <AnimatePresence>
            {sessions.map(s => (
              <motion.div key={s.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} onClick={() => { setActiveSessionId(s.id); setIsMobileMenuOpen(false); }} className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all ${activeSessionId === s.id ? (isDark ? 'bg-zinc-900 border border-zinc-800 text-blue-400' : 'bg-zinc-100 border border-zinc-200 text-blue-700') : (isDark ? 'hover:bg-zinc-900/50 text-zinc-400' : 'hover:bg-zinc-50 text-zinc-600')}`}>
                <div className="flex flex-col truncate pr-2">
                  <span className="text-sm font-medium truncate">{s.title}</span>
                  <span className={`text-xs mt-0.5 ${activeSessionId === s.id ? (isDark ? 'text-blue-500/70' : 'text-blue-600/70') : (isDark ? 'text-zinc-600' : 'text-zinc-400')}`}>{s.date}</span>
                </div>
                <button onClick={(e) => handleDeleteSession(e, s.id)} className={`opacity-0 group-hover:opacity-100 p-1.5 rounded-md transition-all ${activeSessionId === s.id ? (isDark ? 'hover:bg-zinc-800 text-zinc-300' : 'hover:bg-white text-rose-500 shadow-sm') : (isDark ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-zinc-200 text-zinc-500')}`}><Trash2 size={14}/></button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <div className={`p-4 border-t ${isDark ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-200 bg-zinc-50'}`}>
          <div className={`flex items-center gap-3 p-3 rounded-xl transition-colors ${isDark ? 'bg-zinc-900/50 border border-zinc-800 hover:bg-zinc-900' : 'bg-white border border-zinc-200 shadow-sm hover:bg-zinc-50'}`}>
            <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold uppercase ${isDark ? 'bg-zinc-800 text-zinc-300' : 'bg-zinc-100 text-zinc-700'}`}>{userName.charAt(0)}</div>
            <div className="flex-1 flex flex-col overflow-hidden">
               <span className="text-sm font-medium truncate">{userName}</span>
            </div>
            <button onClick={handleLogout} className={`p-2 rounded-lg transition-colors ${isDark ? 'text-zinc-500 hover:text-red-400 hover:bg-red-500/10' : 'text-zinc-400 hover:text-red-600 hover:bg-red-50'}`}><LogOut size={16} /></button>
          </div>
        </div>
      </div>

      {/* 🧱 ANA CHAT ALANI */}
      <div className={`flex-1 flex flex-col relative transition-all duration-300 z-10 ${evidencePanel.show && !isFullScreen ? 'md:mr-[400px]' : ''}`}>
        
        {/* Chat Header - Minimalist */}
        <header className={`h-16 border-b flex items-center justify-between px-4 md:px-8 z-30 transition-colors backdrop-blur-md ${isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-[#FAFAFA]/80 border-zinc-200'}`}>
          <button onClick={() => setIsMobileMenuOpen(true)} className={`p-2 -ml-2 rounded-lg md:hidden ${isDark ? 'hover:bg-zinc-900 text-zinc-300' : 'hover:bg-zinc-200 text-zinc-700'}`}>
            <Menu size={20} />
          </button>

          <div className="flex items-center gap-2 ml-auto">
            {/* TEMA DEĞİŞTİRME BUTONU */}
            <button onClick={toggleTheme} className={`p-2 rounded-lg transition-all ${isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200' : 'text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800'}`} title="Temayı Değiştir">
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {reportMode ? (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 ml-2">
                <button onClick={() => {setReportMode(false); setSelectedForReport([]);}} disabled={isExporting} className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors ${isDark ? 'text-zinc-400 hover:bg-zinc-800' : 'text-zinc-500 hover:bg-zinc-200'}`}>İptal</button>
                <button onClick={handleDownloadReport} disabled={isExporting} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-white transition-all active:scale-95 shadow-sm ${isDark ? 'bg-blue-600 hover:bg-blue-500' : 'bg-blue-600 hover:bg-blue-700'}`}>
                  {isExporting ? <Loader2 className="animate-spin" size={14} /> : <Download size={14} />} 
                  Rapor ({selectedForReport.length})
                </button>
              </motion.div>
            ) : (
              <button onClick={() => setReportMode(true)} className={`flex items-center gap-2 px-4 py-2 ml-2 rounded-lg text-xs font-medium transition-all active:scale-95 border ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800' : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 shadow-sm'}`}>
                <LayoutDashboard size={14} /> <span className="hidden sm:inline">Rapor Oluştur</span><span className="sm:hidden">Rapor</span>
              </button>
            )}
          </div>
        </header>

        {/* Mesaj Listesi */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6 scrollbar-hide">
          
          {/* BOŞ EKRAN / ŞABLONLAR */}
          {activeMessages.length === 0 && !isLoading && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={`max-w-2xl mx-auto mt-10 md:mt-20 text-center p-8 md:p-10 rounded-[2rem] border ${isDark ? 'bg-zinc-900/50 border-zinc-800' : 'bg-white border-zinc-200 shadow-sm'}`}>
               <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 ${isDark ? 'bg-blue-500/10 text-blue-500' : 'bg-blue-50 text-blue-600'}`}><Accessibility size={32} /></div>
               <div>
                  <h3 className="text-xl font-semibold mb-2">Denetime Başlayalım</h3>
                  <p className={`text-sm max-w-sm mx-auto ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Saha fotoğrafını analiz edebilir veya örnek senaryolardan birini seçebilirsiniz.</p>
               </div>
               <div className="grid sm:grid-cols-2 gap-3 text-left mt-8">
                 {[
                   "Tekerlekli sandalye manevra alanı ölçüleri?", 
                   "Rampa eğimi ve sahanlık kuralları", 
                   "Engelli otoparkı standartları", 
                   "Hissedilebilir yüzey kuralları"
                 ].map(q => (
                   <button key={q} onClick={() => handleSendMessage(q)} className={`p-4 rounded-xl transition-all text-sm font-medium border ${isDark ? 'bg-zinc-900/50 border-zinc-800 hover:border-blue-500/50 hover:bg-zinc-800 text-zinc-300' : 'bg-zinc-50 border-zinc-200 hover:border-blue-300 hover:bg-blue-50/50 text-zinc-700'}`}>{q}</button>
                 ))}
               </div>
            </motion.div>
          )}

          {/* MESAJLAR */}
          {activeMessages.map((msg, i) => (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} key={i} className={`flex gap-3 max-w-4xl mx-auto ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
              
              {/* Rapor Seçim Butonu */}
              {reportMode && msg.role === 'assistant' && (
                <button onClick={() => setSelectedForReport(prev => prev.includes(i) ? prev.filter(x => x !== i) : [...prev, i])} className="self-start pt-2">
                  {selectedForReport.includes(i) 
                    ? <CheckCircle className="text-blue-500" size={24} /> 
                    : <Circle className={`${isDark ? 'text-zinc-600 hover:text-zinc-500' : 'text-zinc-300 hover:text-zinc-400'}`} size={24} />
                  }
                </button>
              )}
              
              {/* Avatar */}
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 border ${msg.role === 'user' ? (isDark ? 'bg-blue-600 text-white border-blue-500' : 'bg-blue-600 text-white border-blue-700') : (isDark ? 'bg-zinc-900 text-zinc-400 border-zinc-700' : 'bg-white text-zinc-600 border-zinc-200 shadow-sm')}`}>
                {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
              </div>
              
              {/* Mesaj Balonu */}
              <div className={`relative flex-1 p-5 rounded-2xl ${
                  msg.role === 'user' 
                  ? (isDark ? 'bg-blue-600 text-white rounded-tr-sm' : 'bg-blue-600 text-white rounded-tr-sm shadow-sm') 
                  : reportMode && selectedForReport.includes(i) 
                    ? (isDark ? 'bg-blue-900/10 border border-blue-500/50 rounded-tl-sm' : 'bg-blue-50/50 border border-blue-200 rounded-tl-sm')
                    : (isDark ? 'bg-zinc-900 border border-zinc-800 rounded-tl-sm' : 'bg-white border border-zinc-200 rounded-tl-sm shadow-sm')
                }`}>
                
                {/* Gönderilen Çoklu Görseller */}
                {msg.images && msg.images.length > 0 && (
                  <div className={`flex flex-wrap gap-2 mb-4 ${msg.role === 'user' ? 'justify-end' : ''}`}>
                    {msg.images.map((img, idx) => <img key={idx} src={formatImageSource(img)} className={`h-24 md:h-40 object-cover rounded-lg border ${isDark ? 'border-zinc-700' : 'border-zinc-200'}`} alt={`Upload ${idx}`} />)}
                  </div>
                )}
                
                <div className={`text-[14px] leading-relaxed ${msg.role === 'user' ? 'text-zinc-50' : (isDark ? 'text-zinc-300' : 'text-zinc-700')} markdown-container`}>
                  <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({node, ...props}) => <div className={`overflow-x-auto my-3 rounded-lg border ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}><table className="min-w-full border-collapse" {...props} /></div>,
                      th: ({node, ...props}) => <th className={`border-b px-4 py-2 font-semibold text-left text-xs uppercase ${isDark ? 'border-zinc-800 bg-zinc-900/50 text-zinc-300' : 'border-zinc-200 bg-zinc-50 text-zinc-600'}`} {...props} />,
                      td: ({node, ...props}) => <td className={`border-b px-4 py-2 text-sm ${isDark ? 'border-zinc-800' : 'border-zinc-100'}`} {...props} />,
                      strong: ({node, ...props}) => <strong className="font-semibold" {...props} />,
                      ul: ({node, ...props}) => <ul className="list-disc pl-5 space-y-1 my-2" {...props} />,
                      ol: ({node, ...props}) => <ol className="list-decimal pl-5 space-y-1 my-2" {...props} />,
                      a: ({node, ...props}) => <a className={`underline underline-offset-2 ${isDark ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'}`} {...props} />,
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                </div>
                
                {/* Yapay Zeka Etkileşim Barı */}
                {msg.role === 'assistant' && (
                  <div className={`mt-4 pt-3 border-t flex flex-wrap gap-4 items-center justify-between ${isDark ? 'border-zinc-800' : 'border-zinc-100'}`}>
                    <div>
                      {msg.pages && msg.pages.length > 0 && (
                        <button onClick={() => setEvidencePanel({show: true, pages: msg.pages || [], figures: msg.figures || [], currentIndex: 0, expandedFigure: null})} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${isDark ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white' : 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 shadow-sm'}`}>
                          <Eye size={14} /> Kaynak Gör ({msg.pages.length})
                        </button>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-1">
                      {!reportMode && !msg.feedbackGiven && (
                        <>
                           <button onClick={() => submitFeedback("up", i)} title="Doğru Bilgi" className={`p-1.5 rounded-md transition-colors ${isDark ? 'text-zinc-500 hover:bg-zinc-800 hover:text-emerald-400' : 'text-zinc-400 hover:bg-zinc-100 hover:text-emerald-600'}`}><Check size={16}/></button>
                           <button onClick={() => setFeedbackModal({show: true, msgIndex: i})} title="Hata Bildir" className={`p-1.5 rounded-md transition-colors ${isDark ? 'text-zinc-500 hover:bg-zinc-800 hover:text-red-400' : 'text-zinc-400 hover:bg-zinc-100 hover:text-red-500'}`}><Flag size={14}/></button>
                        </>
                      )}
                      {msg.feedbackGiven && <span className="text-[10px] font-medium text-zinc-500 px-2 flex items-center gap-1"><CheckCircle2 size={12} className="text-emerald-500"/> İletildi</span>}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          ))}

          {isLoading && (
            <div className={`flex gap-3 max-w-4xl mx-auto items-center ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 border ${isDark ? 'bg-zinc-900 text-zinc-400 border-zinc-700' : 'bg-white text-zinc-600 border-zinc-200 shadow-sm'}`}>
                 <Bot size={14} className="animate-pulse" />
              </div>
              <div className={`flex items-center gap-3 p-4 rounded-2xl border ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200 shadow-sm'}`}>
                <Loader2 className={`animate-spin ${isDark ? 'text-blue-500' : 'text-blue-600'}`} size={16} /> 
                <span className={`text-sm font-medium ${isDark ? 'text-zinc-300' : 'text-zinc-600'}`}>Yanıt oluşturuluyor...</span>
              </div>
            </div>
          )}

          <div className="h-32 w-full shrink-0 pointer-events-none"></div>
        </div>

        {/* INPUT ALANI (Alt Kısım) - Daha Hafif */}
        <div className={`absolute bottom-0 left-0 right-0 p-4 md:p-6 z-20 transition-all duration-300 ${reportMode ? 'opacity-30 pointer-events-none' : ''} ${isDark ? 'bg-gradient-to-t from-[#09090b] via-[#09090b]/90 to-transparent' : 'bg-gradient-to-t from-[#FAFAFA] via-[#FAFAFA]/90 to-transparent'}`}>
          <div className="max-w-4xl mx-auto flex flex-col gap-2">
            
            {/* Seçili Çoklu Görsel Önizlemesi */}
            <AnimatePresence>
              {selectedImages.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                  {selectedImages.map((img, idx) => (
                    <div key={idx} className={`relative shrink-0 p-1 rounded-xl border ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200 shadow-sm'}`}>
                      <img src={img} className="h-16 w-16 object-cover rounded-lg" alt="Preview" />
                      <button onClick={() => setSelectedImages(prev => prev.filter((_, i) => i !== idx))} className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full hover:bg-red-600 transition-colors"><X size={10}/></button>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ARAMA / GİRİŞ ÇUBUĞU */}
            <div className={`relative flex items-center rounded-2xl border transition-all ${isDark ? 'bg-zinc-900 border-zinc-800 focus-within:border-blue-500/50 focus-within:ring-2 focus-within:ring-blue-500/10' : 'bg-white border-zinc-200 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/10'}`}>
              
              <input type="file" accept="image/*" multiple ref={fileInputRef} onChange={handleImageUpload} className="hidden" />
              <input type="file" accept="image/*" capture="environment" ref={cameraInputRef} onChange={handleImageUpload} className="hidden" />
              
              <div className="relative flex items-center gap-1 ml-2 shrink-0">
                <button onClick={() => cameraInputRef.current?.click()} className={`p-2.5 rounded-xl transition-colors ${isDark ? 'text-zinc-400 hover:text-blue-400 hover:bg-zinc-800' : 'text-zinc-400 hover:text-blue-600 hover:bg-zinc-50'}`} title="Kamera">
                  <Camera size={20} />
                </button>
                
                <button onClick={() => fileInputRef.current?.click()} className={`p-2.5 rounded-xl transition-colors ${isDark ? 'text-zinc-400 hover:text-blue-400 hover:bg-zinc-800' : 'text-zinc-400 hover:text-blue-600 hover:bg-zinc-50'}`} title="Dosya Seç">
                  <Paperclip size={20} />
                </button>
              </div>
              
              <input 
                value={input} 
                onChange={e => setInput(e.target.value)} 
                onKeyDown={e => e.key === 'Enter' && handleSendMessage()} 
                placeholder={isLoading ? "Yapay zeka yanıtlıyor..." : "Bir soru sorun..."} 
                className={`w-full py-4 pr-16 pl-2 text-[14px] focus:outline-none bg-transparent ${isDark ? 'text-zinc-100 placeholder:text-zinc-500' : 'text-zinc-800 placeholder:text-zinc-400'}`} 
                disabled={isLoading} 
              />
              
              <div className="absolute right-2 flex gap-2">
                {isLoading ? (
                  <button onClick={stopGeneration} className="bg-red-500 text-white p-2.5 rounded-xl hover:bg-red-600 active:scale-95 transition-all" title="Durdur">
                    <StopCircle size={18} />
                  </button>
                ) : (
                  <button onClick={() => handleSendMessage()} disabled={!input.trim() && selectedImages.length === 0} className={`text-white p-2.5 rounded-xl active:scale-95 disabled:opacity-50 disabled:active:scale-100 transition-all ${isDark ? 'bg-blue-600 hover:bg-blue-500' : 'bg-blue-600 hover:bg-blue-700 shadow-sm'}`}>
                    <Send size={18} className="ml-0.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="text-center mt-1"><span className={`text-[10px] font-medium ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>Yapay zeka hata yapabilir. Önemli bilgileri kontrol edin.</span></div>
          </div>
        </div>
      </div>

      {/* RAG DOKÜMAN GEZGİNİ (SAĞ PANEL / TAM EKRAN MODU) */}
      <AnimatePresence>
        {evidencePanel.show && (
          <motion.div 
            initial={isFullScreen ? { opacity: 0 } : { x: 400 }} 
            animate={isFullScreen ? { opacity: 1 } : { x: 0 }} 
            exit={isFullScreen ? { opacity: 0 } : { x: 400 }} 
            className={isFullScreen ? `fixed inset-0 z-[2000] flex flex-col ${isDark ? 'bg-[#09090b]' : 'bg-[#FAFAFA]'}` : `fixed right-0 top-0 bottom-0 w-full md:w-[400px] border-l shadow-2xl z-[150] flex flex-col ${isDark ? 'bg-[#09090b] border-zinc-800' : 'bg-white border-zinc-200'}`}
          >
            
            <div className={`p-4 flex items-center justify-between shrink-0 ${isFullScreen ? 'absolute top-0 left-0 right-0 z-50 bg-black/50 backdrop-blur-md border-none' : `border-b ${isDark ? 'border-zinc-800' : 'border-zinc-100'}`}`}>
              <h3 className={`text-xs font-semibold uppercase tracking-wider flex items-center gap-2 ${isFullScreen ? 'text-white' : (isDark ? 'text-zinc-300' : 'text-zinc-700')}`}>
                <FileText size={16} className={isFullScreen ? 'text-white' : 'text-blue-500'}/> Kaynak Belge
              </h3>
              
              <div className="flex items-center gap-1">
                <button onClick={() => setIsFullScreen(!isFullScreen)} className={`p-2 rounded-lg transition-all hidden md:block ${isFullScreen ? 'text-white hover:bg-white/20' : (isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-blue-400' : 'text-zinc-500 hover:bg-zinc-100 hover:text-blue-600')}`} title={isFullScreen ? "Küçült" : "Tam Ekran"}>
                  {isFullScreen ? <ZoomOut size={16}/> : <Maximize2 size={16}/>}
                </button>
                <button onClick={() => {setEvidencePanel({show: false, pages: [], figures: [], currentIndex: 0, expandedFigure: null}); setIsFullScreen(false);}} className={`p-2 rounded-lg transition-all ${isFullScreen ? 'text-white hover:bg-red-500/80' : (isDark ? 'text-zinc-400 hover:bg-red-500/10 hover:text-red-400' : 'text-zinc-500 hover:bg-red-50 hover:text-red-600')}`}>
                  <X size={16}/>
                </button>
              </div>
            </div>
            
            <div className={`flex-1 overflow-y-auto p-4 relative ${isFullScreen ? 'flex items-center justify-center bg-black' : (isDark ? 'bg-[#09090b]' : 'bg-zinc-50/50')}`}>
               
               <div className={`${isFullScreen ? 'w-full h-full flex items-center justify-center p-4' : `p-2 rounded-2xl border relative group shadow-sm ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'}`}`}>
                  <img 
                    src={`/veri/sayfa_goruntuleri/p_${evidencePanel.pages[evidencePanel.currentIndex]}.png`} 
                    className={`${isFullScreen ? 'max-w-full max-h-screen object-contain drop-shadow-2xl' : `w-full rounded-xl cursor-pointer ${isDark ? 'opacity-90 hover:opacity-100 transition-opacity' : ''}`}`} 
                    onClick={() => !isFullScreen && setIsFullScreen(true)}
                    onError={(e) => (e.currentTarget.src = "https://placehold.co/400x560?text=Sayfa+Bulunamadi")} 
                  />
                  {!isFullScreen && (
                    <div className={`absolute top-4 left-4 px-3 py-1 text-[10px] font-bold rounded-lg shadow-sm border ${isDark ? 'bg-blue-900/80 text-blue-300 border-blue-700/50' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>SAYFA {evidencePanel.pages[evidencePanel.currentIndex]}</div>
                  )}
                  
                  {evidencePanel.pages.length > 1 && (
                    <div className={`absolute inset-y-0 left-0 right-0 flex items-center justify-between px-2 pointer-events-none ${isFullScreen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 transition-opacity'}`}>
                      <button onClick={(e) => {e.stopPropagation(); setEvidencePanel(p => ({...p, currentIndex: (p.currentIndex - 1 + p.pages.length) % p.pages.length}));}} className={`pointer-events-auto rounded-full flex items-center justify-center transition-all ${isFullScreen ? 'p-4 bg-white/10 text-white hover:bg-white/20 backdrop-blur-md' : `p-2 shadow-md active:scale-95 border ${isDark ? 'bg-zinc-800 text-zinc-200 hover:text-white border-zinc-700' : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'}`}`}><ChevronLeft size={isFullScreen ? 24 : 18}/></button>
                      <button onClick={(e) => {e.stopPropagation(); setEvidencePanel(p => ({...p, currentIndex: (p.currentIndex + 1) % p.pages.length}));}} className={`pointer-events-auto rounded-full flex items-center justify-center transition-all ${isFullScreen ? 'p-4 bg-white/10 text-white hover:bg-white/20 backdrop-blur-md' : `p-2 shadow-md active:scale-95 border ${isDark ? 'bg-zinc-800 text-zinc-200 hover:text-white border-zinc-700' : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'}`}`}><ChevronRight size={isFullScreen ? 24 : 18}/></button>
                    </div>
                  )}
               </div>
            </div>
            
            {isFullScreen && evidencePanel.pages.length > 1 && (
               <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-2 z-50">
                  {evidencePanel.pages.map((_, idx) => (
                    <button key={idx} onClick={() => setEvidencePanel(p => ({...p, currentIndex: idx}))} className={`h-1.5 rounded-full transition-all duration-300 ${idx === evidencePanel.currentIndex ? 'w-8 bg-white' : 'w-2 bg-white/30 hover:bg-white/60'}`} />
                  ))}
               </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* HATA BİLDİRİM MODALI */}
      <AnimatePresence>
        {feedbackModal.show && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[3000] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }} className={`rounded-3xl p-6 max-w-sm w-full shadow-2xl border ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-100'}`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${isDark ? 'bg-red-500/10 text-red-400' : 'bg-red-50 text-red-600'}`}><Flag size={24}/></div>
              <h3 className={`text-lg font-bold mb-1 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}>Hata Bildirimi</h3>
              <p className={`text-xs mb-5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Yanıtı geliştirmemize yardımcı olun. Sorun nedir?</p>
              <div className="space-y-2">
                {["Yanlış Bilgi / Veri", "Mevzuat Alakasız", "Görsel Uyumu Hatalı", "Eksik Bilgi"].map((reason) => (
                  <button key={reason} onClick={() => submitFeedback("down", feedbackModal.msgIndex!, reason)} className={`w-full text-left px-4 py-3 rounded-xl text-xs font-medium transition-all active:scale-95 border ${isDark ? 'bg-[#09090b] border-zinc-800 text-zinc-300 hover:border-red-500/50 hover:text-red-400' : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:border-red-200 hover:text-red-600'}`}>{reason}</button>
                ))}
              </div>
              <button onClick={() => setFeedbackModal({show: false, msgIndex: null})} className={`w-full mt-4 py-3 rounded-xl font-medium text-xs transition-all active:scale-95 ${isDark ? 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}`}>İptal</button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}