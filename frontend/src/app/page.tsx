"use client";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence, Variants } from "framer-motion";
import { 
  Mail, Lock, User, ArrowRight, Loader2, 
  Eye, EyeOff, CheckCircle2, AlertCircle, Accessibility, 
  Car, Trash2, TrendingUp, Anchor, AlertOctagon, VolumeX, BusFront, Castle, Landmark, FileQuestion, Check
} from "lucide-react";
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const GOOGLE_CLIENT_ID = "511082850714-pj1nelr4ejvflu4d4pnrpkj6lgqvnbc8.apps.googleusercontent.com";

const features = [
  { id: 1, icon: <Car size={32} className="text-white" />, problem: "Kaldırım işgalleri ve hatalı araç parkları, engelli bireyleri trafiğin aktığı tehlikeli taşıt yollarına inmeye zorluyor.", bg: "bg-red-600" },
  { id: 2, icon: <Trash2 size={32} className="text-white" />, problem: "Görme engelliler için döşenen kılavuz çizgilerin ortasındaki direk, ağaç ve çöp kutuları büyük bir kaza riski yaratıyor.", bg: "bg-orange-600" },
  { id: 3, icon: <TrendingUp size={32} className="text-white" />, problem: "Standart dışı, çok dik ve tırabzansız olarak inşa edilen rampalar, erişilebilirlik sağlamaktan ziyade hayati tehlike oluşturuyor.", bg: "bg-rose-600" },
  { id: 4, icon: <Anchor size={32} className="text-white" />, problem: "Metro ve üst geçitlerdeki engelli asansörlerinin sürekli arızalı veya kilitli olması, ulaşımı imkansız hale getiriyor.", bg: "bg-purple-700" },
  { id: 5, icon: <AlertOctagon size={32} className="text-white" />, problem: "Erişilebilir tuvaletlerin depo olarak kullanılması veya kilitli tutulması, sosyal hayata katılımın önündeki en büyük engellerden biri.", bg: "bg-pink-700" },
  { id: 6, icon: <VolumeX size={32} className="text-white" />, problem: "Yaya geçitlerinde sesli sinyalizasyon eksikliği, görme engellilerin güvenle karşıdan karşıya geçebilmesini engelliyor.", bg: "bg-indigo-700" },
  { id: 7, icon: <BusFront size={32} className="text-white" />, problem: "Otobüslerde rampaların bozuk olması veya durağa yanaşılmaması, tekerlekli sandalye kullanıcılarını toplu taşımadan dışlıyor.", bg: "bg-amber-700" },
  { id: 8, icon: <Castle size={32} className="text-white" />, problem: "Tarihi çevrelerde koruma kararları bahane edilerek erişilebilirliğin göz ardı edilmesi, bu bölgeleri girilmez kılıyor.", bg: "bg-sky-700" },
  { id: 9, icon: <Landmark size={32} className="text-white" />, problem: "Standart yükseklikteki hizmet bankoları ve ATM ekranları, tekerlekli sandalyedeki bireylerin finansal bağımsızlığını ortadan kaldırıyor.", bg: "bg-emerald-700" },
  { id: 10, icon: <FileQuestion size={32} className="text-white" />, problem: "Binalarda eksik olan Braille alfabeli yönlendirmeler ve flaşörlü alarmlar, acil durumlarda engellileri tehlike altında bırakıyor.", bg: "bg-cyan-700" }
];

// Canlı Şifre Kuralları İçin Yardımcı UI Bileşeni
const PasswordRule = ({ met, text }: { met: boolean; text: string }) => (
  <div className={`flex items-center gap-2 text-xs font-bold transition-all duration-300 ${met ? 'text-emerald-600' : 'text-slate-400'}`}>
    <div className={`w-4 h-4 rounded-full flex items-center justify-center border transition-all duration-300 ${met ? 'bg-emerald-100 border-emerald-500' : 'bg-white border-slate-300'}`}>
      {met ? <Check size={10} strokeWidth={4} /> : <div className="w-1.5 h-1.5 rounded-full bg-slate-200" />}
    </div>
    {text}
  </div>
);

export default function LoginPage() {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <LoginFormContent />
    </GoogleOAuthProvider>
  );
}

function LoginFormContent() {
  const router = useRouter();

  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false); 
  const [showPassword, setShowPassword] = useState(false);
  const [toast, setToast] = useState<{show: boolean, msg: string, type: "error"|"success"|"info"}>({show: false, msg: "", type: "success"});
  const [isErrorShake, setIsErrorShake] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [formData, setFormData] = useState({ name: "", email: "", password: "" });
  const [currentFeatureIndex, setCurrentFeatureIndex] = useState(0);
  
  // YENİ GÜNCELLEME: Sunucu Hazırlık Durumu (Şov Ekranı İçin)
  const [isServerReady, setIsServerReady] = useState(false);

  // Sunucu Hazırlık Kontrolü (Açılış Şovu)
  useEffect(() => {
    let intervalId: NodeJS.Timeout;
    
    const checkServerHealth = async () => {
      try {
        const res = await fetch(`${API_URL}/health`);
        if (res.ok) {
          setIsServerReady(true);
          if (intervalId) clearInterval(intervalId);
        }
      } catch (error) {
        setIsServerReady(false);
      }
    };

    checkServerHealth();
    intervalId = setInterval(checkServerHealth, 2000);

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  // Oturum Kontrolü (Sayfa Yüklendiğinde geri gelmeyi engeller)
  useEffect(() => {
    // Eğer sunucu uyanmamışsa yönlendirme yapma (Hayalet yönlendirmeyi önler)
    if (!isServerReady) return;

    const token = localStorage.getItem("esas_auth_token");
    const role = localStorage.getItem("esas_role");
    if (token) {
        window.location.replace(role === "admin" ? "/admin" : "/chat");
    }
  }, [isServerReady]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentFeatureIndex((prevIndex) => (prevIndex + 1) % features.length);
    }, 7000);
    return () => clearInterval(timer);
  }, []); 

  const handleManualChange = (index: number) => setCurrentFeatureIndex(index);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (isErrorShake) setIsErrorShake(false);
  };

  const showToast = useCallback((msg: string, type: "error" | "success" | "info") => {
    setToast({ show: true, msg, type });
    setTimeout(() => setToast({ show: false, msg: "", type: "success" }), 4000);
  }, []);

  const triggerShake = () => {
    setIsErrorShake(true);
    setTimeout(() => setIsErrorShake(false), 500);
  };

  const validateForm = () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      showToast("Lütfen geçerli bir e-posta adresi girin.", "error");
      return false;
    }
    
    if (!isForgotPassword) {
      if (!isLogin) {
        const hasLength = formData.password.length >= 8;
        const hasUpper = /[A-Z]/.test(formData.password);
        const hasNumber = /[0-9]/.test(formData.password);
        const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(formData.password);
        
        if (!hasLength || !hasUpper || !hasNumber || !hasSpecial) {
          showToast("Lütfen şifre güvenlik kurallarına uyunuz.", "error");
          return false;
        }
      } else {
        if (formData.password.length < 6) {
          showToast("Şifreniz hatalı veya eksik.", "error");
          return false;
        }
      }
    }
    return true;
  };

  const handleErrorResponse = (err: any) => {
    if (err.message.includes("Failed to fetch") || err.message.includes("NetworkError")) {
      showToast("Yapay zeka motoru şu an yanıt veremiyor, lütfen birazdan tekrar deneyin.", "error");
    } else {
      showToast(err.message, "error");
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) { triggerShake(); return; }

    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email })
      });

      if (!res.ok) {
         const data = await res.json();
         throw new Error(data.detail || "İstek gönderilemedi.");
      }

      showToast("Şifre sıfırlama bağlantısı e-posta adresinize gönderildi.", "success");
      setTimeout(() => {
        setIsForgotPassword(false);
        setIsLogin(true);
      }, 3000);

    } catch (err: any) {
      handleErrorResponse(err);
      triggerShake();
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFocusedField(null);
    
    if (!validateForm()) {
      triggerShake();
      return;
    }

    localStorage.removeItem("esas_auth_token");
    localStorage.removeItem("esas_user_name");
    localStorage.removeItem("esas_role");

    setIsLoading(true);

    try {
      const endpoint = isLogin ? "/auth/login" : "/auth/register";
      const payload = isLogin 
        ? { email: formData.email, password: formData.password }
        : { name: formData.name, email: formData.email, password: formData.password, role: "user" };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Bağlantı hatası oluştu.");

      if (isLogin) {
        showToast(`Hoş geldin, ${data.name}! Sisteme giriliyor...`, "success");
        localStorage.setItem("esas_auth_token", data.token);
        localStorage.setItem("esas_user_name", data.name);
        localStorage.setItem("esas_role", data.role);
        
        setTimeout(() => {
            window.location.replace(data.role === "admin" ? "/admin" : "/chat");
        }, 1000);

      } else {
        showToast("Kayıt başarılı! Şimdi giriş yapabilirsiniz.", "success");
        setTimeout(() => {
          setIsLogin(true);
          setFormData({ name: "", email: "", password: "" });
        }, 2000);
      }
    } catch (err: any) {
      handleErrorResponse(err);
      triggerShake();
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSuccess = useCallback(async (credentialResponse: any) => {
    localStorage.removeItem("esas_auth_token");
    localStorage.removeItem("esas_user_name");
    localStorage.removeItem("esas_role");

    setIsGoogleLoading(true);
    showToast("Google ile doğrulanıyor...", "info");

    try {
      const res = await fetch(`${API_URL}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          token: credentialResponse.credential, 
          role: "user",
          action_type: isLogin ? "login" : "register"
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Google işlemi başarısız.");

      showToast(`Google ile bağlandın, ${data.name}!`, "success");
      localStorage.setItem("esas_auth_token", data.token);
      localStorage.setItem("esas_user_name", data.name);
      localStorage.setItem("esas_role", data.role);
      
      setTimeout(() => {
        window.location.replace(data.role === "admin" ? "/admin" : "/chat");
      }, 1000);

    } catch (err: any) {
      handleErrorResponse(err);
      setIsGoogleLoading(false);
    }
  }, [isLogin, showToast]);

  const googleLoginButton = useMemo(() => {
    return (
      <div className={`w-full flex justify-center py-2 rounded-full overflow-hidden transition-all shadow-sm border border-slate-200 bg-white relative z-40 hover:bg-slate-50 active:scale-[0.98] pointer-events-auto`}>
          <GoogleLogin
            onSuccess={handleGoogleSuccess}
            onError={() => {
              showToast("Google girişi iptal edildi veya hata oluştu.", "error");
              setIsGoogleLoading(false);
            }}
            theme="outline"
            size="large"
            shape="pill"
            width="380"
            text={isLogin ? "signin_with" : "signup_with"}
          />
      </div>
    );
  }, [isLogin, handleGoogleSuccess, showToast]);

  const formVariants: Variants = {
    hidden: { opacity: 0, y: 15 },
    visible: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -15 }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 lg:p-8 relative overflow-hidden font-sans">
      
      {/* 🧱 ARKA PLAN SÜSLEMELERİ */}
      <div className="absolute inset-0 pointer-events-none z-0">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: "linear" }} className="absolute top-[-10%] left-[-5%] w-[50vw] h-[50vw] bg-blue-100/50 rounded-full blur-[120px]" />
        <motion.div animate={{ rotate: -360 }} transition={{ duration: 70, repeat: Infinity, ease: "linear" }} className="absolute bottom-[-10%] right-[-5%] w-[40vw] h-[40vw] bg-teal-100/40 rounded-full blur-[120px]" />
      </div>

      <AnimatePresence>
        {toast.show && (
          <motion.div initial={{ opacity: 0, y: -50 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} 
            className={`fixed top-8 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 px-6 py-4 rounded-2xl shadow-2xl text-white font-bold text-sm backdrop-blur-md ${toast.type === "error" ? "bg-red-500" : toast.type === "info" ? "bg-slate-800" : "bg-teal-500"}`}>
            {toast.type === "error" ? <AlertCircle size={20}/> : toast.type === "info" ? <Loader2 className="animate-spin" size={20}/> : <CheckCircle2 size={20}/>}
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="w-full max-w-[1150px] min-h-[680px] flex bg-white/70 backdrop-blur-2xl rounded-[3rem] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] overflow-hidden relative z-10 border border-white">
        
        {/* SOL PANEL: BİLGİ KARTLARI (Her zaman görünür) */}
        <div className="hidden lg:flex w-[45%] relative overflow-hidden flex-col text-white">
          <AnimatePresence>
            {features.map((feature, index) => (
              index === currentFeatureIndex && (
                <motion.div key={`bg-${feature.id}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.5, ease: "easeInOut" }} className={`absolute inset-0 ${feature.bg} z-0`} />
              )
            ))}
          </AnimatePresence>
          <div className="absolute top-[-10%] right-[-10%] w-64 h-64 bg-white/10 rounded-full blur-3xl z-10 pointer-events-none" />
          <div className="absolute bottom-[-10%] left-[-10%] w-64 h-64 bg-black/10 rounded-full blur-3xl z-10 pointer-events-none" />

          <div className="relative z-20 flex flex-col h-full p-12 w-full text-white">
            <div className="mb-auto">
              <div className="flex items-center gap-3 mb-2 bg-white/10 w-fit p-3 rounded-2xl backdrop-blur-md shadow-sm border border-white/10">
                <Accessibility size={28} />
                <h1 className="text-3xl font-black tracking-tight uppercase">Esas</h1>
              </div>
              <p className="text-white/70 text-[10px] font-bold tracking-[0.3em] uppercase ml-1">ERİŞİLEBİLİRLİK STANDARTLARI ANALİZ SİSTEMİ</p>
            </div>

            <div className="flex-1 flex flex-col justify-center">
              <AnimatePresence mode="wait">
                <motion.div key={features[currentFeatureIndex].id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.05 }} transition={{ duration: 1.2, ease: [0.4, 0, 0.2, 1] }} className="space-y-8">
                  <motion.div initial={{ rotate: -10, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} transition={{ delay: 0.2, duration: 0.8 }} className="w-20 h-20 bg-white/10 backdrop-blur-xl rounded-[2rem] flex items-center justify-center border border-white/20 shadow-2xl">
                    {features[currentFeatureIndex].icon}
                  </motion.div>
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-white/50 font-bold text-xs uppercase tracking-widest"><AlertCircle size={14} /> GÜNDELİK HAYAT ENGELLERİ</div>
                    <h3 className="text-[28px] lg:text-[32px] font-black leading-[1.25] tracking-tight text-white drop-shadow-md">{features[currentFeatureIndex].problem}</h3>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="mt-auto pt-8 flex items-center justify-between">
              <div className="flex gap-2">
                {features.map((_, index) => (
                  <button key={index} onClick={() => handleManualChange(index)} aria-label={`Bilgi ${index + 1}`} className={`h-1.5 rounded-full transition-all duration-1000 ease-in-out cursor-pointer ${index === currentFeatureIndex ? "w-12 bg-white" : "w-3 bg-white/30 hover:bg-white/50"}`} />
                ))}
              </div>
              <span className="text-[11px] font-black font-mono opacity-50 tracking-tighter">{String(currentFeatureIndex + 1).padStart(2, '0')} / 10</span>
            </div>
          </div>
        </div>

        {/* SAĞ PANEL: FORM VEYA YÜKLEME EKRANI */}
        <div className="w-full lg:w-[55%] p-8 sm:p-12 md:p-16 flex flex-col justify-center relative z-20 bg-white/40">
          
          <AnimatePresence mode="wait">
            {!isServerReady ? (
              // ⏳ YÜKLEME (ŞOV) EKRANI
              <motion.div 
                key="loading-screen"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.05 }}
                transition={{ duration: 0.5, ease: "easeInOut" }}
                className="flex flex-col items-center justify-center h-full text-center space-y-6"
              >
                <div className="w-24 h-24 bg-indigo-50 rounded-[2rem] flex items-center justify-center shadow-inner border border-indigo-100">
                   <Loader2 className="animate-spin text-indigo-600" size={40} />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-slate-800 tracking-tight">Sistem Başlatılıyor</h3>
                  <p className="text-slate-500 font-medium text-sm mt-2 max-w-xs mx-auto">
                    Bu işlem biraz zaman alabilir...
                  </p>
                </div>
              </motion.div>
            ) : (
              // ✅ ORİJİNAL FORM EKRANI
              <motion.div 
                key="form-screen"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className="w-full max-w-md mx-auto relative"
              >
                <div className="mb-10 text-center">
                  <h3 className="text-4xl font-black text-slate-800 tracking-tight mb-2">
                    {isForgotPassword ? "Şifremi Sıfırla" : isLogin ? "Sisteme Giriş" : "Kayıt Olun"}
                  </h3>
                  <p className="text-slate-500 font-medium">
                    {isForgotPassword 
                      ? "E-posta adresinizi girin, size şifre sıfırlama bağlantısı gönderelim." 
                      : isLogin ? "Kullanıcı panelinize erişmek için bilgilerinizi doğrulayın." 
                      : "Erişilebilirlik analizlerine başlamak için hesabınızı oluşturun."}
                  </p>
                </div>

                <form onSubmit={isForgotPassword ? handleForgotPassword : handleSubmit} className="space-y-4 relative z-40 pointer-events-auto">
                  <AnimatePresence mode="popLayout">
                    {!isLogin && !isForgotPassword && (
                      <motion.div key="name" variants={formVariants} initial="hidden" animate="visible" exit="exit" className="relative group">
                        <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" size={20} />
                        <input type="text" name="name" placeholder="Adınız Soyadınız" value={formData.name} onChange={handleInputChange} onFocus={() => setFocusedField("name")} onBlur={() => setFocusedField(null)} required={!isLogin} className="w-full pl-12 pr-4 py-4 bg-white border border-slate-200 rounded-full focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-bold text-slate-700 placeholder:text-slate-400"/>
                      </motion.div>
                    )}

                    <motion.div key="email" variants={formVariants} initial="hidden" animate="visible" exit="exit" className="relative group">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" size={20} />
                      <input type="email" name="email" placeholder="E-posta Adresiniz" value={formData.email} onChange={handleInputChange} onFocus={() => setFocusedField("email")} onBlur={() => setFocusedField(null)} required className="w-full pl-12 pr-4 py-4 bg-white border border-slate-200 rounded-full focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-bold text-slate-700 placeholder:text-slate-400"/>
                    </motion.div>

                    {!isForgotPassword && (
                      <motion.div key="password" variants={formVariants} initial="hidden" animate="visible" exit="exit" className="relative group flex flex-col gap-2">
                        <div className="relative">
                          <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" size={20} />
                          <input type={showPassword ? "text" : "password"} name="password" placeholder="Şifreniz" value={formData.password} onChange={handleInputChange} onFocus={() => setFocusedField("password")} onBlur={() => setFocusedField(null)} required className="w-full pl-12 pr-12 py-4 bg-white border border-slate-200 rounded-full focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-bold text-slate-700 placeholder:text-slate-400"/>
                          <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition-colors">{showPassword ? <EyeOff size={20} /> : <Eye size={20} />}</button>
                        </div>

                        {/* Şifre Kuralları Menüsü */}
                        <AnimatePresence>
                          {!isLogin && (
                            <motion.div 
                              initial={{ height: 0, opacity: 0 }} 
                              animate={{ height: "auto", opacity: 1 }} 
                              exit={{ height: 0, opacity: 0 }} 
                              className="overflow-hidden px-2"
                            >
                              <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-100 mt-1 space-y-2">
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Şifre Güvenlik Kriterleri</p>
                                <PasswordRule met={formData.password.length >= 8} text="En az 8 karakter uzunluğu" />
                                <PasswordRule met={/[A-Z]/.test(formData.password)} text="En az 1 büyük harf (A-Z)" />
                                <PasswordRule met={/[0-9]/.test(formData.password)} text="En az 1 rakam (0-9)" />
                                <PasswordRule met={/[!@#$%^&*(),.?":{}|<>]/.test(formData.password)} text="En az 1 özel sembol (!, @, # vb.)" />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {!isForgotPassword && isLogin && (
                    <div className="flex justify-end pt-1">
                      <button type="button" onClick={() => setIsForgotPassword(true)} className="text-sm font-bold text-indigo-600 hover:text-indigo-800 transition-colors">Şifremi unuttum</button>
                    </div>
                  )}

                  <button type="submit" disabled={isLoading || isGoogleLoading} className="w-full mt-4 py-4 rounded-full font-black text-white flex items-center justify-center gap-3 transition-all group disabled:opacity-70 disabled:cursor-not-allowed bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200 shadow-lg active:scale-[0.98]">
                    {isLoading ? (
                      <Loader2 className="animate-spin" size={22} />
                    ) : (
                      <>
                        {isForgotPassword ? "Sıfırlama Linki Gönder" : isLogin ? "Giriş Yap" : "Kaydı Tamamla"}
                        <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                      </>
                    )}
                  </button>

                  {isForgotPassword && (
                    <button type="button" onClick={() => setIsForgotPassword(false)} className="w-full mt-2 py-4 rounded-full font-bold text-slate-500 flex items-center justify-center transition-all hover:bg-slate-100 active:scale-[0.98]">Giriş ekranına dön</button>
                  )}
                </form>

                {!isForgotPassword && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    <div className="relative mt-8 mb-6 z-40 pointer-events-auto">
                      <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200"></div></div>
                      <div className="relative flex justify-center text-sm"><span className="px-4 bg-slate-50 text-slate-400 font-bold text-xs uppercase tracking-widest">veya</span></div>
                    </div>

                    {isGoogleLoading ? (
                      <div className="w-full py-4 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-md">
                         <Loader2 className="animate-spin text-indigo-600" size={24} />
                         <span className="ml-3 font-bold text-slate-700">Yönlendiriliyor...</span>
                      </div>
                    ) : (
                      googleLoginButton
                    )}
                  </motion.div>
                )}
                
                {!isForgotPassword && (
                  <div className="mt-8 text-center pt-2 relative z-40 pointer-events-auto">
                    <button type="button" onClick={() => {setIsLogin(!isLogin); setFocusedField(null);}} className="text-sm font-bold text-slate-500 hover:text-slate-800 transition-colors underline underline-offset-4 decoration-slate-300">
                      {isLogin ? "Henüz bir hesabınız yok mu? Kayıt Olun" : "Zaten üye misiniz? Giriş Yapın"}
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}