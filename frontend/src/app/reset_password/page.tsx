"use client";
import React, { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Lock, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle, ArrowRight, ShieldCheck, Check } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// Canlı Şifre Kuralları İçin Yardımcı UI Bileşeni
const PasswordRule = ({ met, text }: { met: boolean; text: string }) => (
  <div className={`flex items-center gap-2 text-xs font-bold transition-all duration-300 ${met ? 'text-emerald-600' : 'text-slate-400'}`}>
    <div className={`w-4 h-4 rounded-full flex items-center justify-center border transition-all duration-300 ${met ? 'bg-emerald-100 border-emerald-500' : 'bg-white border-slate-300'}`}>
      {met ? <Check size={10} strokeWidth={4} /> : <div className="w-1.5 h-1.5 rounded-full bg-slate-200" />}
    </div>
    {text}
  </div>
);

export default function ResetPasswordPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "idle" | "error" | "success", msg: string }>({ type: "idle", msg: "" });

  // Token kontrolü
  useEffect(() => {
    if (!token) {
      setStatus({ type: "error", msg: "Geçersiz veya eksik sıfırlama bağlantısı. Lütfen e-postanızı kontrol edin." });
    }
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Şifre Güvenlik Kuralları Denetimi (Kayıt ekranı ile birebir aynı)
    const hasLength = newPassword.length >= 8;
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);

    if (!hasLength || !hasUpper || !hasNumber || !hasSpecial) {
      setStatus({ type: "error", msg: "Lütfen tüm şifre güvenlik kurallarına uyunuz." });
      return;
    }

    // Şifre eşleşme kontrolü
    if (newPassword !== confirmPassword) {
      setStatus({ type: "error", msg: "Girdiğiniz şifreler birbiriyle eşleşmiyor." });
      return;
    }

    setIsLoading(true);
    setStatus({ type: "idle", msg: "" });

    try {
      const res = await fetch(`${API_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: newPassword })
      });

      const data = await res.json();

      if (!res.ok) {
        // Backend'den gelen 4 dakikalık süre aşımı hatasını burada yakalıyoruz
        throw new Error(data.detail || "Şifre güncellenemedi.");
      }

      setStatus({ type: "success", msg: "Şifreniz başarıyla güncellendi! Giriş sayfasına yönlendiriliyorsunuz..." });
      
      // 3 saniye sonra giriş sayfasına atıyoruz
      setTimeout(() => {
        window.location.replace("/");
      }, 3000);

    } catch (err: any) {
      setStatus({ type: "error", msg: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      {/* Arka Plan Süslemeleri */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-5%] w-[50vw] h-[50vw] bg-blue-100/50 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-5%] w-[40vw] h-[40vw] bg-teal-100/40 rounded-full blur-[120px]" />
      </div>

      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }} 
        animate={{ opacity: 1, scale: 1 }} 
        className="w-full max-w-md bg-white/80 backdrop-blur-2xl rounded-[2.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.05)] border border-white p-8 sm:p-12 relative z-10"
      >
        <div className="text-center mb-10">
          <div className="w-20 h-20 bg-indigo-600 text-white rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-xl shadow-indigo-200">
            <ShieldCheck size={40} />
          </div>
          <h2 className="text-3xl font-black text-slate-800 tracking-tight">Yeni Şifre</h2>
          <p className="text-slate-500 font-medium mt-2 leading-relaxed">
            Hesabınız için yeni ve güvenli bir şifre belirleyin.
          </p>
        </div>

        <AnimatePresence mode="wait">
          {status.type !== "idle" && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95 }}
              className={`p-5 mb-8 rounded-2xl flex items-start gap-4 border ${
                status.type === "error" 
                ? "bg-red-50 border-red-100 text-red-700" 
                : "bg-teal-50 border-teal-100 text-teal-800"
              }`}
            >
              {status.type === "error" ? <AlertCircle className="shrink-0 mt-0.5" size={20} /> : <CheckCircle2 className="shrink-0 mt-0.5" size={20} />}
              <p className="font-bold text-sm leading-tight">{status.msg}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {status.type !== "success" && token && (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Şifre Kutusu */}
            <div className="relative group flex flex-col gap-2">
              <div className="relative">
                <Lock className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-600 transition-colors" size={20} />
                <input 
                  type={showPassword ? "text" : "password"} 
                  placeholder="Yeni Şifreniz" 
                  value={newPassword} 
                  onChange={(e) => setNewPassword(e.target.value)} 
                  required 
                  disabled={isLoading}
                  className="w-full pl-14 pr-14 py-4 bg-white border border-slate-200 rounded-full focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-600 transition-all font-bold text-slate-700 placeholder:text-slate-400"
                />
                <button 
                  type="button" 
                  onClick={() => setShowPassword(!showPassword)} 
                  className="absolute right-5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>

              {/* Şifre Kuralları Menüsü */}
              <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-100 mt-1 space-y-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 text-left">Şifre Güvenlik Kriterleri</p>
                <PasswordRule met={newPassword.length >= 8} text="En az 8 karakter uzunluğu" />
                <PasswordRule met={/[A-Z]/.test(newPassword)} text="En az 1 büyük harf (A-Z)" />
                <PasswordRule met={/[0-9]/.test(newPassword)} text="En az 1 rakam (0-9)" />
                <PasswordRule met={/[!@#$%^&*(),.?":{}|<>]/.test(newPassword)} text="En az 1 özel sembol (!, @, # vb.)" />
              </div>
            </div>

            {/* Şifre Onay Kutusu */}
            <div className="relative group">
              <Lock className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-600 transition-colors" size={20} />
              <input 
                type={showPassword ? "text" : "password"} 
                placeholder="Şifreyi Tekrar Girin" 
                value={confirmPassword} 
                onChange={(e) => setConfirmPassword(e.target.value)} 
                required 
                disabled={isLoading}
                className="w-full pl-14 pr-4 py-4 bg-white border border-slate-200 rounded-full focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-600 transition-all font-bold text-slate-700 placeholder:text-slate-400"
              />
            </div>

            <button 
              type="submit" 
              disabled={isLoading} 
              className="w-full mt-6 py-4 rounded-full font-black text-white bg-indigo-600 hover:bg-indigo-700 shadow-xl shadow-indigo-100 flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-70"
            >
              {isLoading ? (
                <Loader2 className="animate-spin" size={22} />
              ) : (
                <>
                  <span>Şifremi Güncelle</span>
                  <ArrowRight size={20} />
                </>
              )}
            </button>
          </form>
        )}

        {(!token || status.type === "error") && !isLoading && status.type !== "success" && (
           <button 
             onClick={() => window.location.href = "/"} 
             className="w-full mt-6 py-4 rounded-full font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all active:scale-[0.98]"
           >
             Giriş Sayfasına Dön
           </button>
        )}
      </motion.div>
    </div>
  );
}