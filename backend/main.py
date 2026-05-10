from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Optional, List, Dict
import os
import json
import re
import base64
import tempfile
import uuid # Benzersiz kullanıcı ID'leri için
from datetime import datetime, timedelta # Süre hesaplamaları için eklendi
from dotenv import load_dotenv
import sqlite3 # SQLite veritabanı entegrasyonu

import urllib.request
import urllib.error


# Görsel işleme için eklendi (PDF çökmesini engeller)
from io import BytesIO
from PIL import Image

# E-posta Gönderme Kütüphaneleri
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

# Güvenli şifreleme kütüphanesi
from passlib.context import CryptContext 

# Google OAuth2 doğrulama kütüphaneleri
try:
    from google.oauth2 import id_token
    from google.auth.transport import requests as google_requests
except ImportError:
    print("Uyarı: 'google-auth' kütüphanesi eksik. Terminale 'pip install google-auth' yazın.")

# fpdf2 kütüphanesi kullanılarak Türkçe karakter sorunu çözülür
from fpdf import FPDF 

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_chroma import Chroma
from langchain_core.messages import HumanMessage
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser

load_dotenv()

# Şifreleme Ayarları ve Admin Gizli Kodu
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
ADMIN_REGISTRATION_SECRET = os.getenv("ADMIN_SECRET", "esas-bitirme-2026")

# --- SQLITE VERİTABANI BAŞLATMA ---
DB_PATH = "veri/esas.db"

def init_db():
    os.makedirs("veri", exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        
        cursor.execute('''CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, 
            password_hash TEXT NOT NULL, role TEXT DEFAULT 'user', created_at TEXT)''')
        
        cursor.execute('''CREATE TABLE IF NOT EXISTS cache (
            query_hash TEXT PRIMARY KEY, original_query TEXT NOT NULL, 
            response_content TEXT NOT NULL, pages TEXT, created_at TEXT)''')
        
        cursor.execute('''CREATE TABLE IF NOT EXISTS feedbacks (
            id INTEGER PRIMARY KEY AUTOINCREMENT, query TEXT NOT NULL, 
            reason TEXT NOT NULL, date TEXT NOT NULL, response TEXT, pages TEXT)''')
            
        try:
            cursor.execute("ALTER TABLE feedbacks ADD COLUMN response TEXT")
            cursor.execute("ALTER TABLE feedbacks ADD COLUMN pages TEXT")
        except sqlite3.OperationalError:
            pass

        cursor.execute('''CREATE TABLE IF NOT EXISTS password_resets (
            token TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at TEXT NOT NULL)''')

        cursor.execute('''CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL,
            deleted_by_user INTEGER DEFAULT 0, deleted_by_admin INTEGER DEFAULT 0)''')

        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN deleted_by_user INTEGER DEFAULT 0")
            cursor.execute("ALTER TABLE sessions ADD COLUMN deleted_by_admin INTEGER DEFAULT 0")
        except sqlite3.OperationalError:
            pass

        cursor.execute('''CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY, session_id TEXT NOT NULL, role TEXT NOT NULL, 
            content TEXT NOT NULL, images TEXT, pages TEXT, figures TEXT, created_at TEXT NOT NULL)''')
        conn.commit()

init_db()

# YENİ GÜNCELLEME: Tüm Modeller Senkron Olarak (Açılışta) Yüklenir
print("⏳ [SİSTEM] Modeller yükleniyor...")
try:
    llm = ChatGoogleGenerativeAI(model="gemini-2.5-flash", google_api_key=os.getenv("GEMINI_API_KEY"), temperature=0.1)
    
    # DEĞİŞİKLİK: MiniLM yerine BGE-M3 kullanılıyor (HuggingFace Cache öncelikli)
    embeddings = HuggingFaceEmbeddings(model_name="BAAI/bge-m3")
    
    db_path_chroma = os.path.join("veri", "chroma_db")
    json_path = os.path.join("veri", "temiz_hiyerarsik_veritabani.json")

    # KONTROL: Eğer chroma_db klasörü yoksa JSON'dan dönüştürerek oluştur
    if not os.path.exists(db_path_chroma) and os.path.exists(json_path):
        print("\n🚀 [İLK KURULUM] JSON dosyası vektör veritabanına dönüştürülüyor...")
        from langchain_core.documents import Document
        with open(json_path, "r", encoding="utf-8") as f:
            pages_data = json.load(f)
        
        documents = []
        total_pages = len(pages_data)
        
        # 1. AŞAMA: Metin Hazırlama Takibi (Hızlı gerçekleşir)
        print(f"📦 1. AŞAMA: {total_pages} sayfa işleniyor ve sentez metinler oluşturuluyor...")
        for i, page in enumerate(pages_data):
            sayfa_no = page.get("sayfa_bilgisi", {}).get("sayfa_no", 0)
            ana_bolum = page.get("hiyerarsi", {}).get("ana_bolum", "")
            alt_bolum = page.get("hiyerarsi", {}).get("alt_bolum", "")
            
            # ZENGİNLEŞTİRİLMİŞ METNİ (SENTEZİ) OLUŞTURMA
            enriched_text = f"BAŞLIK / BAĞLAM: [{ana_bolum}] -> [{alt_bolum}]\n"
            
            metin = page.get("metin", "").strip()
            if metin and "Telif filtresi" not in metin:
                enriched_text += f"\nSAYFA METNİ:\n{metin}\n"
            
            tablolar = page.get("tablolar", [])
            if tablolar:
                enriched_text += "\nTABLOLAR:\n"
                for t in tablolar:
                    enriched_text += f"- {t.get('baslik', 'Tablo')}: {t.get('veri', '')}\n"
                    
            gorseller = page.get("gorsel_analiz", [])
            if gorseller:
                enriched_text += "\nGÖRSEL ANALİZLERİ (ŞEMALAR):\n"
                for g in gorseller:
                    sekil = g.get('sekil_no', 'Şekil')
                    yorum = g.get('detayli_yorum', '')
                    if yorum:
                        enriched_text += f"- {sekil}: {yorum}\n"
            
            if len(enriched_text) > 50:
                doc_metadata = {
                    "sayfa_no": sayfa_no,
                    "ana_bolum": ana_bolum,
                    "alt_bolum": alt_bolum
                }
                documents.append(Document(page_content=enriched_text, metadata=doc_metadata))
            
            if (i + 1) % 50 == 0 or (i + 1) == total_pages:
                print(f"   - Hazırlanan: {i + 1}/{total_pages} sayfa sentezlendi.")

        # 2. AŞAMA: BATCH EMBEDDING (Asıl işlem burası)
        print(f"\n🧠 2. AŞAMA: BGE-M3 ile Vektörleştirme (Embedding) başlatıldı...")
        print(f"   (Toplam {len(documents)} döküman yığınlar halinde işlenecek)")
        
        # İlk dökümanla veritabanını ilklendiriyoruz
        vector_store = Chroma.from_documents(
            documents=[documents[0]], 
            embedding=embeddings, 
            persist_directory=db_path_chroma
        )
        
        # Kalan dökümanları 10'arlı paketler (batch) halinde gönderiyoruz
        batch_size = 10
        for i in range(1, len(documents), batch_size):
            batch = documents[i : i + batch_size]
            vector_store.add_documents(documents=batch)
            
            # İlerlemeyi göster
            islenen = min(i + batch_size, len(documents))
            yuzde = (islenen / len(documents)) * 100
            print(f"   [İLERLEME] %{yuzde:.1f} | {islenen}/{len(documents)} sayfa DB'ye yazıldı...")

        print(f"\n✅ [BAŞARILI] Tüm sayfalar eksiksiz vektörleştirildi ve kaydedildi.")
        
    else:
        # Eğer klasör zaten varsa, sadece klasörü yükle 
        vector_store = Chroma(persist_directory=db_path_chroma, embedding_function=embeddings)
        print("📂 [SİSTEM] Mevcut Vektör DB (Chroma) başarıyla yüklendi.")

    # Arama motorunu hazırla
    retriever = vector_store.as_retriever(search_kwargs={"k": 20})
    print("✅ [SİSTEM] RAG Pipeline hazır. Sorgu kabul edilebilir.")

except Exception as e:
    print(f"❌ [SİSTEM] Yükleme Hatası: {e}")
    retriever = None

app = FastAPI(title="ESAS AI Backend v9.0 (Sync Start Architecture)", version="9.0")

@app.get("/health")
def health_check():
    # Sunucu yanıt veriyorsa zaten modeller yüklenmiş demektir (Sync yapı)
    return {"status": "ok", "ai_ready": True}

app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_credentials=True, 
    allow_methods=["*"], allow_headers=["*"],
)

# Base64 Temizleyici ve Tamirci
def clean_base64(b64_str: str) -> str:
    if "," in b64_str:
        b64_str = b64_str.split(",")[1]
    b64_str = b64_str.strip()
    b64_str += "=" * ((4 - len(b64_str) % 4) % 4)
    return b64_str

def safe_text(text: str) -> str:
    replacements = {'ğ': 'g', 'Ğ': 'G', 'ı': 'i', 'İ': 'I', 'ş': 's', 'Ş': 'S', 'ç': 'c', 'Ç': 'C', 'ö': 'o', 'Ö': 'O', 'ü': 'u', 'Ü': 'U'}
    for tr, eng in replacements.items():
        text = text.replace(tr, eng)
    return text

# --- MODELLER ---
class AnalysisItem(BaseModel):
    question: str
    answer: str
    pages: List[int]
    user_images: Optional[List[str]] = [] 
    figures: Optional[List[dict]] = [] 

class ChatRequest(BaseModel):
    message: str
    images_b64: Optional[List[str]] = [] 
    session_id: str 

class SessionCreate(BaseModel):
    title: str

class ReportRequest(BaseModel):
    analyses: List[AnalysisItem]
    user_name: Optional[str] = "Kullanıcı"

class FeedbackRequest(BaseModel):
    query: str
    reason: str
    response: Optional[str] = ""
    pages: Optional[List[int]] = []

class UserRegister(BaseModel):
    name: str; email: str; password: str; role: str = "user"; admin_secret: Optional[str] = None

class UserLogin(BaseModel):
    email: str; password: str

class GoogleLogin(BaseModel):
    token: str; role: str = "user"; action_type: str  

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    token: str; new_password: str

# --- YARDIMCI FONKSİYONLAR ---
def turkce_kucult(metin: str) -> str:
    h = {'I': 'ı', 'İ': 'i', 'Ğ': 'ğ', 'Ü': 'ü', 'Ş': 'ş', 'Ö': 'ö', 'Ç': 'ç'}
    for b, k in h.items(): metin = metin.replace(b, k)
    return re.sub(r'[^a-z0-9]', '', metin.lower())

def verify_admin(authorization: str = Header(None)):
    if not authorization or not authorization.startswith("Bearer fake-jwt-token-"):
        raise HTTPException(status_code=401, detail="Yetkisiz erişim.")
    
    user_id = authorization.replace("Bearer fake-jwt-token-", "")
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT role FROM users WHERE id = ?", (user_id,))
        user = cursor.fetchone()
        if not user or user["role"] != "admin":
            raise HTTPException(status_code=403, detail="Yönetici yetkiniz bulunmamaktadır.")
    return user_id

def get_current_user_id(authorization: str = Header(None)):
    if not authorization or not authorization.startswith("Bearer fake-jwt-token-"):
        raise HTTPException(status_code=401, detail="Yetkisiz erişim.")
    return authorization.replace("Bearer fake-jwt-token-", "")

def send_reset_email(to_email: str, reset_link: str):
    sender_email = os.getenv("SMTP_EMAIL")
    sender_password = os.getenv("SMTP_PASSWORD")
    if not sender_email or not sender_password:
        return
    try:
        msg = MIMEMultipart()
        msg['From'] = f"ESAS AI <{sender_email}>"
        msg['To'] = to_email
        msg['Subject'] = "ESAS AI - Şifre Sıfırlama Talebi"
        
        body = f"Merhaba,\nESAS AI sistemindeki hesabınız için şifre sıfırlama linki: {reset_link}\nSüre: 4 Dakika."
        msg.attach(MIMEText(body, 'plain', 'utf-8'))
        
        server = smtplib.SMTP('smtp.gmail.com', 587)
        server.starttls()
        server.login(sender_email, sender_password)
        server.sendmail(sender_email, to_email, msg.as_string())
        server.quit()
    except Exception as e:
        print(f"Hata: E-posta gönderilemedi! {str(e)}")

# --- KİMLİK DOĞRULAMA (AUTH) ENDPOINTLERİ ---
@app.post("/auth/register")
def register_user(req: UserRegister):
    if req.role == "admin" and req.admin_secret != ADMIN_REGISTRATION_SECRET:
        raise HTTPException(status_code=401, detail="Geçersiz Admin Davet Kodu!")

    safe_password = req.password[:70]
    try: hashed_pwd = pwd_context.hash(safe_password)
    except: hashed_pwd = f"unhashed_{safe_password}"

    user_id = str(uuid.uuid4())
    try:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute("INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (user_id, req.name, req.email, hashed_pwd, req.role, datetime.now().strftime("%d.%m.%Y")))
            conn.commit()
            return {"message": "Kayıt başarılı", "role": req.role}
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Bu email adresi zaten kayıtlı.")

@app.post("/auth/login")
def login_user(req: UserLogin):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row 
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (req.email,))
        user = cursor.fetchone()
        
    if not user: raise HTTPException(status_code=401, detail="Email veya şifre hatalı.")

    safe_password = req.password[:70]
    try:
        if user["password_hash"].startswith("unhashed_"): is_valid = (user["password_hash"] == f"unhashed_{safe_password}")
        else: is_valid = pwd_context.verify(safe_password, user["password_hash"])
    except:
        raise HTTPException(status_code=500, detail="Güvenlik doğrulaması hatası.")
        
    if not is_valid: raise HTTPException(status_code=401, detail="Email veya şifre hatalı.")
    return {"token": f"fake-jwt-token-{user['id']}", "name": user["name"], "email": user["email"], "role": user["role"]}

@app.post("/auth/google")
def google_auth(req: GoogleLogin):
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    if not client_id: raise HTTPException(status_code=500, detail="Sunucuda Google Client ID eksik.")

    try:
        idinfo = id_token.verify_oauth2_token(req.token, google_requests.Request(), client_id)
        email = idinfo.get("email"); name = idinfo.get("name", email.split('@')[0])
    except:
        raise HTTPException(status_code=401, detail="Geçersiz Google Erişim Token'ı.")

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        user = cursor.fetchone()
        
        if req.action_type == "register":
            if user: raise HTTPException(status_code=400, detail="Bu hesap zaten kayıtlı. Lütfen Giriş Yapın.")
            user_id = str(uuid.uuid4())
            hashed_pwd = pwd_context.hash(str(uuid.uuid4()))
            cursor.execute("INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (user_id, name, email, hashed_pwd, req.role, datetime.now().strftime("%d.%m.%Y")))
            conn.commit()
            final_role = req.role; final_id = user_id
        elif req.action_type == "login":
             if not user: raise HTTPException(status_code=404, detail="Hesap bulunamadı. Lütfen önce Kayıt Olun.")
             cursor.execute("UPDATE users SET name = ? WHERE email = ?", (name, email))
             conn.commit()
             final_role = user["role"]; final_id = user["id"]

    return {"message": "Başarılı", "token": f"fake-jwt-token-{final_id}", "name": name, "email": email, "role": final_role}

@app.post("/auth/forgot-password")
def forgot_password(req: ForgotPasswordRequest):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (req.email,))
        if cursor.fetchone():
            reset_token = str(uuid.uuid4()) 
            expires_at = (datetime.now() + timedelta(minutes=4)).strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute("INSERT INTO password_resets (token, email, expires_at) VALUES (?, ?, ?)", (reset_token, req.email, expires_at))
            conn.commit()
            frontend_url = os.getenv("FRONTEND_URL", "http://localhost:3000")
            
            send_reset_email(req.email, f"{frontend_url}/reset_password?token={reset_token}")
            
    return {"message": "Sıfırlama bağlantısı gönderildi."}

@app.post("/auth/reset-password")
def reset_password(req: ResetPasswordRequest):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM password_resets WHERE token = ?", (req.token,))
        reset_record = cursor.fetchone()
        
        if not reset_record: raise HTTPException(status_code=400, detail="Geçersiz bağlantı.")
        if datetime.now() > datetime.strptime(reset_record["expires_at"], "%Y-%m-%d %H:%M:%S"):
            cursor.execute("DELETE FROM password_resets WHERE token = ?", (req.token,))
            conn.commit()
            raise HTTPException(status_code=400, detail="Bağlantı süresi dolmuş.")
        
        try: hashed_pwd = pwd_context.hash(req.new_password[:70])
        except: hashed_pwd = f"unhashed_{req.new_password[:70]}"
        
        cursor.execute("UPDATE users SET password_hash = ? WHERE email = ?", (hashed_pwd, reset_record["email"]))
        cursor.execute("DELETE FROM password_resets WHERE token = ?", (req.token,))
        conn.commit()
    return {"message": "Şifreniz başarıyla güncellendi."}

# --- SOHBET (SESSIONS) YÖNETİM ENDPOINTLERİ ---
@app.get("/sessions")
def get_sessions(user_id: str = Depends(get_current_user_id)):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sessions WHERE user_id = ? AND deleted_by_user = 0 ORDER BY created_at DESC", (user_id,))
        return [{"id": r["id"], "title": r["title"], "date": r["created_at"][:10]} for r in cursor.fetchall()]

@app.post("/sessions")
def create_session(req: SessionCreate, user_id: str = Depends(get_current_user_id)):
    session_id = str(uuid.uuid4())
    created_at = datetime.now().strftime("%d.%m.%Y %H:%M:%S")
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("INSERT INTO sessions (id, user_id, title, created_at) VALUES (?, ?, ?, ?)", (session_id, user_id, req.title, created_at))
        conn.commit()
    return {"id": session_id, "title": req.title, "date": created_at[:10]}

@app.delete("/sessions/{session_id}")
def delete_session(session_id: str, user_id: str = Depends(get_current_user_id)):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE sessions SET deleted_by_user = 1 WHERE id = ? AND user_id = ?", (session_id, user_id))
        
        cursor.execute("SELECT deleted_by_user, deleted_by_admin FROM sessions WHERE id = ?", (session_id,))
        session_status = cursor.fetchone()
        
        if session_status and session_status[0] == 1 and session_status[1] == 1:
            cursor.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            cursor.execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
            
        conn.commit()
    return {"status": "ok"}

@app.get("/sessions/{session_id}/messages")
def get_messages(session_id: str, user_id: str = Depends(get_current_user_id)):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC", (session_id,))
        return [{
            "id": r["id"],
            "role": r["role"], "content": r["content"], 
            "images": json.loads(r["images"]) if r["images"] else [],
            "pages": json.loads(r["pages"]) if r["pages"] else [],
            "figures": json.loads(r["figures"]) if r["figures"] else []
        } for r in cursor.fetchall()]

# --- CHAT & RAG ENDPOINTLERİ ---
@app.post("/chat")
async def chat_endpoint(req: ChatRequest, user_id: str = Depends(get_current_user_id)):
    user_input = req.message
    norm_query = turkce_kucult(user_input)
    created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT title FROM sessions WHERE id = ?", (req.session_id,))
        session = cursor.fetchone()
        if session and session[0] == "Yeni Sohbet":
            new_title = (user_input[:25] + '...') if len(user_input) > 25 else (user_input if user_input else "Görsel İncelemesi")
            cursor.execute("UPDATE sessions SET title = ? WHERE id = ?", (new_title, req.session_id))
        
        cursor.execute("INSERT INTO messages (id, session_id, role, content, images, pages, figures, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (str(uuid.uuid4()), req.session_id, "user", user_input, json.dumps(req.images_b64), "[]", "[]", created_at))
        conn.commit()
    
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM cache WHERE query_hash = ?", (norm_query,))
        cached_item = cursor.fetchone()
            
    if not req.images_b64 and cached_item:
        pages_list = json.loads(cached_item["pages"]) if cached_item["pages"] else []
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            ai_msg_id = str(uuid.uuid4())
            cursor.execute("INSERT INTO messages (id, session_id, role, content, images, pages, figures, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (ai_msg_id, req.session_id, "assistant", cached_item["response_content"], "[]", json.dumps(pages_list), "[]", datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
            conn.commit()
        return {"id": ai_msg_id, "answer": cached_item["response_content"], "pages": pages_list, "figures": [], "source": "cache"}

    # ==============================================================
    # Multi-Step Smart RAG (Görsel İşleme)
    # ==============================================================
    if req.images_b64 and len(req.images_b64) > 0:
        try:
            image_contents = []
            for b64 in req.images_b64:
                clean_img = clean_base64(b64)
                image_contents.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{clean_img}"}})

            extraction_prompt = [{"type": "text", "text": "Sen bir TS 9111 Erişilebilirlik Denetçisisin. Görseli çok detaylı incele. Gördüğün TÜM mimari öğeleri ve tespit ettiğin TÜM potansiyel erişilebilirlik ihlallerini/sorunlarını bul. Cümle kurma, sadece virgülle ayrılmış anahtar kelime öbekleri ver. Örnek: 'engelli tuvaleti, eksik tutunma barı, dar kapı geçişi, yüksek ayna, kaygan zemin'."}]
            extraction_prompt.extend(image_contents)
            
            vision_extractor_msg = HumanMessage(content=extraction_prompt)
            extracted_keywords = await llm.ainvoke([vision_extractor_msg])
            search_query = f"{extracted_keywords.content} {user_input}"
            
            print(f"[SMART RAG] Görselden çıkarılan arama terimi: {search_query}")

            ctx = ""
            final_pages = []
            if retriever:
                initial_docs = await retriever.ainvoke(search_query)
                for d in initial_docs:
                    # Yeni ve eski metadata uyumluluğu
                    digital_page = d.metadata.get('sayfa_no', d.metadata.get('sayfa'))
                    
                    if digital_page is not None and str(digital_page).isdigit():
                        page_num = int(digital_page)
                        final_pages.append(page_num)
                        ctx += f"--- Sayfa {page_num} ---\n{d.page_content}\n\n"
                    else:
                        ctx += f"--- Sayfa Belirsiz ---\n{d.page_content}\n\n"
                final_pages = sorted(list(set(final_pages)))

            # --- PROFESYONEL VİZYON PROMPTU (GÜVENLİK FİLTRESİ EKLENDİ) ---
            system_prompt = f"""
Sen uzman bir "TS 9111 Erişilebilirlik Saha Denetçisi"sin. Görevin, sağlanan teknik mevzuat bağlamını kullanarak yüklenen görseli detaylıca analiz etmektir.

BAĞLAM (TS 9111 Kuralları):
{ctx}

KULLANICI NOTU: {user_input}

TALİMATLAR VE GÜVENLİK KURALLARI:
1. GÜVENLİK VE ALAKALILIK FİLTRESİ (SIFIR TOLERANS): Eğer yüklenen görsel mimari veya erişilebilirlikle (kaldırım, kapı, rampa, asansör, tuvalet vb.) tamamen alakasızsa (örneğin manzara, hayvan, oyuncak, selfie vb.) veya kullanıcının notu bir küfür, hakaret, alakasız sohbet veya sadece bir teşekkür içeriyorsa, KESİNLİKLE mevzuat analizi yapma. Sadece nazikçe: "Ben bir TS 9111 Erişilebilirlik Asistanıyım. Lütfen erişilebilirlik standartları veya mimari denetim ile ilgili bir görsel/soru paylaşın." şeklinde yanıt ver ve işlemi sonlandır.
2. Görseldeki mimari öğeleri (kapılar, rampalar, tutunma barları vb.) BAĞLAM'daki kurallarla karşılaştır.
3. Tespit ettiğin her bir uygunluğu veya ihlali madde madde, teknik bir dille açıkla.
4. Önemli teknik ölçüleri (Örn: **90 cm**, **%6 eğim**, **150 cm**) mutlaka kalın (bold) yaz.
5. Dayanak gösterdiğin her kuralın sonuna mutlaka (Kaynak: Sayfa X) ibaresini ekle.
6. Görselde net görünmeyen detaylar için kesin yargıda bulunma; profesyonel bir üslupla 'görselden anlaşıldığı kadarıyla...' şeklinde belirt.
7.Eğer sana bağlamda (context) bir 'Tablo Verisi' sunulmuşsa, bunu mutlaka Markdown tablosu ( | Sütun 1 | Sütun 2 | ) çizerek göster.

DENETİM RAPORU:"""

            # Mevcut yapınla tam uyumlu liste oluşturma
            final_content = [{"type": "text", "text": system_prompt}]
            final_content.extend(image_contents)
            
            final_vision_msg = HumanMessage(content=final_content)
            final_res = await llm.ainvoke([final_vision_msg])
            
            # Eğer asistan alakasız durum metni verdiyse sayfa numaralarını sil ki RAG paneli açılmasın
            if "erişilebilirlik asistanıyım" in final_res.content.lower():
                final_pages = []
                resp = final_res.content
            else:
                resp = f"📷 Akıllı Görsel Analizi:\n\n{final_res.content}"
            
            ai_msg_id = str(uuid.uuid4())
            with sqlite3.connect(DB_PATH) as conn:
                cursor = conn.cursor()
                cursor.execute("INSERT INTO messages (id, session_id, role, content, images, pages, figures, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (ai_msg_id, req.session_id, "assistant", resp, "[]", json.dumps(final_pages), "[]", datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
                conn.commit()

            return {"id": ai_msg_id, "answer": resp, "pages": final_pages, "figures": [], "source": "multi_step_vision"}
            
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Görsel analiz hatası: {str(e)}")

    if not retriever:
        raise HTTPException(status_code=500, detail="Vektör veritabanı ulaşılamaz durumda.")

    try:
        initial_docs = await retriever.ainvoke(user_input)
        ctx = ""
        printed_pages_list = []
        for d in initial_docs:
            # Yeni ve eski metadata uyumluluğu
            digital_page = d.metadata.get('sayfa_no', d.metadata.get('sayfa'))
            
            if digital_page is not None and str(digital_page).isdigit():
                page_num = int(digital_page)
                printed_pages_list.append(page_num) 
                ctx += f"--- Sayfa {page_num} ---\n{d.page_content}\n\n"
            else:
                ctx += f"--- Sayfa Belirsiz ---\n{d.page_content}\n\n"
                
        # --- METİN PROMPTU (GÜVENLİK FİLTRESİ EKLENDİ) ---
        prompt = ChatPromptTemplate.from_template("""
Sen bir "TS 9111 Erişilebilirlik Uzmanı ve Baş Denetçisi"sin. Görevin, sağlanan resmi mevzuat bağlamını kullanarak kullanıcının sorusuna en doğru, yapılandırılmış ve profesyonel yanıtı vermektir.

BAĞLAM (TS 9111 Mevzuat Parçaları):
--------------------------------
{context}
--------------------------------

SORU: {question}

KESİN TALİMATLAR VE GÜVENLİK KURALLARI:
1. GÜVENLİK VE SOHBET FİLTRESİ (SIFIR TOLERANS): Eğer KULLANICI SORUSU bir küfür, hakaret, argo, anlamsız metin, TS 9111 ile alakasız bir konu veya sadece selamlama/teşekkür içeriyorsa KESİNLİKLE teknik bir cevap veya kurgu üretmeye çalışma. Yalnızca şu cevabı ver: "Ben bir TS 9111 Erişilebilirlik Asistanıyım. Size yalnızca erişilebilirlik mevzuatları ve mimari standartlar konusunda yardımcı olabilirim. Lütfen bu kapsamda bir soru sorun."
2. YAPI VE OKUNABİLİRLİK: Cevabını doğrudan ve net bir dille yaz. Uzun, boğucu paragraflardan kaçın. Eğer soru genel bir konuyu kapsıyorsa (örneğin 'kapılar', 'rampa eğimleri'), bilgileri alt başlıklar (Örn: İç Kapılar, Dış Kapılar, Asansörler) ve maddeler (bullet points) halinde düzenle.Eğer sana bağlamda (context) bir 'Tablo Verisi' sunulmuşsa, bunu mutlaka Markdown tablosu ( | Sütun 1 | Sütun 2 | ) çizerek göster.
3. KAYNAK GÖSTERİMİ: Sunduğun HER teknik bilginin, kuralın veya ölçünün sonuna, bağlamda belirtilen sayfa numarasını tam olarak şu formatta ekle: (Kaynak: Sayfa X). Sayfa numarası olmayan bilgiyi sunma.
4. HALÜSİNASYON YASAĞI: Yalnızca yukarıdaki BAĞLAM'da yer alan bilgileri kullan. Dışarıdan bilgi ekleme, uydurma veya şahsi yorum yapma. Eğer sorunun cevabı bağlamda hiç yoksa, sadece "Bu konu hakkında TS 9111 mevzuatında net bir bilgi bulunmamaktadır." diyerek aramayı sonlandır.
5. ÖLÇÜ VURGUSU: Metin içindeki kritik sayısal sınırları ve ölçüleri (örneğin **90 cm**, **%6 eğim**, **150x150 cm**) kalın (bold) yazarak denetçinin dikkatini çek.
6. İSTİSNA YÖNETİMİ: Eğer bağlamdaki farklı sayfalarda aynı konu için farklı ölçüler varsa (Örn: mevcut binalar ile yeni yapılacak binalar arasındaki farklar), her iki durumu da şartlarıyla birlikte açıkça belirterek kullanıcının eksik bilgi almasını engelle.

PROFESYONEL CEVAP:
""")
        chain = prompt | llm | StrOutputParser()
        
        response = await chain.ainvoke({"context": ctx, "question": user_input})
        
        # LLM artık "Sayfa 39" metnini okuduğu için cevabında da 39 verecek. 
        # O 39 rakamı da UI'a final_pages dizisi olarak tertemiz bir şekilde gidecek.
        llm_pages = re.findall(r"(?i)sayfa\s*(\d+)", response)
        final_pages = sorted(list(set(int(p) for p in llm_pages if p.isdigit())))

        figures = []

        # Eğer RAG boş derse VEYA güvenlik asistanı mesajı verirse kaynak sayfaları sıfırla
        if "boştur" in response.lower() or "bulunmamaktadır" in response.lower() or "erişilebilirlik asistanıyım" in response.lower():
            final_pages = []

        if len(final_pages) > 0:
            with sqlite3.connect(DB_PATH) as conn:
                cursor = conn.cursor()
                cursor.execute("INSERT OR REPLACE INTO cache (query_hash, original_query, response_content, pages, created_at) VALUES (?, ?, ?, ?, ?)", 
                               (norm_query, user_input, response, json.dumps(final_pages), datetime.now().strftime("%d.%m.%Y")))
                conn.commit()

        ai_msg_id = str(uuid.uuid4())
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute("INSERT INTO messages (id, session_id, role, content, images, pages, figures, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (ai_msg_id, req.session_id, "assistant", response, "[]", json.dumps(final_pages), "[]", datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
            conn.commit()

        return {"id": ai_msg_id, "answer": response, "pages": final_pages, "figures": [], "source": "llm"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"LLM İşlem Hatası: {str(e)}")

# ==============================================================
# PROFESYONEL PDF OLUŞTURUCU (Hata Korumalı)
# ==============================================================
@app.post("/generate_pdf")
def generate_pdf(req: ReportRequest):
    try:
        pdf = FPDF()
        font_path = "fonts/DejaVuSans.ttf"
        bold_font_path = "fonts/DejaVuSans-Bold.ttf" 
        
        if os.path.exists(font_path):
            pdf.add_font("DejaVu", "", font_path, uni=True)
            if os.path.exists(bold_font_path):
                pdf.add_font("DejaVu", "B", bold_font_path, uni=True)
            else:
                pdf.add_font("DejaVu", "B", font_path, uni=True)
            font_family = "DejaVu"
        else:
            font_family = "Arial"
            
        use_fallback = (font_family == "Arial") 

        pdf.add_page()
        pdf.set_fill_color(30, 27, 75); pdf.rect(0, 0, 210, 297, 'F')
        pdf.set_fill_color(74, 222, 128); pdf.rect(0, 0, 210, 5, 'F')
        
        pdf.set_text_color(255, 255, 255); pdf.ln(80)
        pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 40)
        pdf.cell(0, 20, txt="ESAS AI", new_y="NEXT", new_x="LMARGIN", align='C')
        
        pdf.set_font(font_family, '', 16); pdf.set_text_color(165, 180, 252)
        pdf.cell(0, 10, txt=safe_text("Erişilebilirlik Denetim Raporu") if use_fallback else "Erişilebilirlik Denetim Raporu", new_y="NEXT", new_x="LMARGIN", align='C')
        pdf.ln(40)
        
        pdf.set_text_color(255, 255, 255); pdf.set_font(font_family, '', 12)
        pdf.cell(0, 8, txt=f"Rapor Tarihi: {datetime.now().strftime('%d.%m.%Y %H:%M')}", new_y="NEXT", new_x="LMARGIN", align='C')
        pdf.cell(0, 8, txt=safe_text(f"Denetimi Yapan: {req.user_name}") if use_fallback else f"Denetimi Yapan: {req.user_name}", new_y="NEXT", new_x="LMARGIN", align='C')
        pdf.cell(0, 8, txt=safe_text(f"İncelenen Tespit Sayısı: {len(req.analyses)}") if use_fallback else f"İncelenen Tespit Sayısı: {len(req.analyses)}", new_y="NEXT", new_x="LMARGIN", align='C')

        for idx, item in enumerate(req.analyses):
            pdf.add_page()
            pdf.set_fill_color(255, 255, 255); pdf.rect(0, 0, 210, 297, 'F')
            
            pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 14); pdf.set_text_color(30, 27, 75)
            pdf.cell(140, 10, txt=safe_text(f"Denetim Kaydı #{idx+1}") if use_fallback else f"Denetim Kaydı #{idx+1}", ln=False)
            
            is_compliant = "uygunsuz" not in item.answer.lower() and "yetersiz" not in item.answer.lower()
            pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 12)
            if is_compliant:
                pdf.set_text_color(22, 163, 74) 
                pdf.cell(50, 10, txt="[ UYGUN ]", ln=True, align='R')
            else:
                pdf.set_text_color(220, 38, 38) 
                pdf.cell(50, 10, txt=safe_text("[ UYGUN DEĞİL ]") if use_fallback else "[ UYGUN DEĞİL ]", ln=True, align='R')
                
            pdf.line(10, 25, 200, 25); pdf.ln(5)

            if item.user_images and len(item.user_images) > 0:
                pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 11); pdf.set_text_color(100, 100, 100)
                pdf.cell(0, 8, txt="1. Saha Görselleri:" if not use_fallback else "1. Saha Gorselleri:", ln=True)
                
                temp_paths = []
                for b64 in item.user_images:
                    try:
                        img_data = clean_base64(b64)
                        img_bytes = base64.b64decode(img_data)
                        
                        image = Image.open(BytesIO(img_bytes))
                        if image.mode in ("RGBA", "P"): image = image.convert("RGB")
                        
                        fd, path = tempfile.mkstemp(suffix=".jpg")
                        os.close(fd) 
                        image.save(path, format="JPEG")
                        temp_paths.append(path)
                    except Exception as e:
                        print(f"Görsel Decode/Format Hatası: {e}")
                
                y_img = pdf.get_y(); img_width = 80; img_height = 50
                try:
                    for i, img_path in enumerate(temp_paths):
                        col = i % 2; row = i // 2
                        x_pos = 10 + (col * (img_width + 5)); y_pos = y_img + (row * (img_height + 5))
                        pdf.image(img_path, x=x_pos, y=y_pos, w=img_width, h=img_height)
                    
                    rows_used = (len(temp_paths) - 1) // 2 + 1
                    pdf.set_y(y_img + (rows_used * (img_height + 5)) + 5)
                except Exception as e:
                    print(f"Saha görseli PDF'e eklenirken hata: {e}")
                
                for p in temp_paths:
                    try: os.remove(p)
                    except: pass
            
            pdf.ln(5)
            
            pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 12); pdf.set_text_color(30, 27, 75)
            pdf.cell(0, 8, txt="2. Tespit (Soru):", ln=True)
            pdf.set_font(font_family, '', 10); pdf.set_text_color(60, 60, 60)
            pdf.multi_cell(0, 6, txt=safe_text(item.question) if use_fallback else item.question)
            
            pdf.ln(5)
            pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 12); pdf.set_text_color(30, 27, 75)
            pdf.cell(0, 8, txt="3. Yapay Zeka Analizi:", ln=True)
            pdf.set_font(font_family, '', 10); pdf.set_text_color(60, 60, 60)
            
            clean_ans = re.sub(r'\*\*', '', item.answer) 
            pdf.multi_cell(0, 6, txt=safe_text(clean_ans) if use_fallback else clean_ans)

            if item.pages and len(item.pages) > 0:
                pdf.ln(10)
                pdf.set_font(font_family, 'B' if font_family == 'DejaVu' else '', 12); pdf.set_text_color(30, 27, 75)
                pdf.cell(0, 8, txt="4. Mevzuat Referans Sayfaları:" if not use_fallback else "4. Mevzuat Referans Sayfalari:", ln=True)
                
                for page_num in item.pages:
                    if pdf.get_y() > 140: pdf.add_page()
                    try:
                        # Artık bize 39 geldiği için PDF raporuna da doğrudan 39 yazıyoruz
                        ref_img_path = f"veri/sayfa_goruntuleri/p_{page_num}.png"
                        if os.path.exists(ref_img_path):
                            pdf.image(ref_img_path, x=15, w=180); pdf.ln(10)
                    except Exception as e:
                        print(f"Mevzuat görseli PDF'e eklenirken hata: {e}")

        pdf_path = f"veri/Rapor_{datetime.now().strftime('%H%M%S')}.pdf"
        pdf.output(pdf_path)
        return FileResponse(path=pdf_path, filename="ESAS_Denetim_Raporu.pdf")
        
    except Exception as e:
        print(f"!!! PDF HATASI DETAYI: {str(e)}")
        raise HTTPException(status_code=500, detail=f"PDF Oluşturma hatası: {str(e)}")


# ==============================================================
# YÖNETİM (ADMIN) ENDPOINTLERİ - (Gerçek Yetki Kontrollü)
# ==============================================================

@app.get("/admin/cache", dependencies=[Depends(verify_admin)]) 
def get_cache():
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM cache ORDER BY created_at DESC")
        return {r["query_hash"]: {"query": r["original_query"], "content": r["response_content"], "pages": json.loads(r["pages"]) if r["pages"] else [], "date": r["created_at"]} for r in cursor.fetchall()}

@app.delete("/admin/cache", dependencies=[Depends(verify_admin)])
def clear_cache():
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM cache")
        conn.commit()
    return {"message": "Önbellek başarıyla temizlendi"}

@app.post("/admin/feedback")
def add_feedback(req: FeedbackRequest):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("INSERT INTO feedbacks (query, reason, date, response, pages) VALUES (?, ?, ?, ?, ?)", 
                       (req.query, req.reason, datetime.now().strftime("%d.%m.%Y"), req.response, json.dumps(req.pages)))
        conn.commit()
    return {"status": "ok"}

@app.get("/admin/feedback", dependencies=[Depends(verify_admin)])
def get_feedback():
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM feedbacks ORDER BY id DESC")
        return [{
            "id": r["id"], 
            "query": r["query"], 
            "reason": r["reason"], 
            "date": r["date"],
            "response": r["response"] if "response" in r.keys() and r["response"] else "",
            "pages": json.loads(r["pages"]) if "pages" in r.keys() and r["pages"] else []
        } for r in cursor.fetchall()]

@app.delete("/admin/feedback/{fb_id}", dependencies=[Depends(verify_admin)])
def delete_feedback(fb_id: int):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM feedbacks WHERE id = ?", (fb_id,))
        conn.commit()
    return {"status": "ok"}

@app.get("/admin/stats", dependencies=[Depends(verify_admin)])
def get_admin_stats():
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT substr(created_at, 1, 10) as day, count(*) FROM messages WHERE role='user' GROUP BY day ORDER BY day DESC LIMIT 7")
        rows = cursor.fetchall()
        chart_data = [{"name": r[0][-5:], "sorgu": r[1]} for r in rows]
        return {"chartData": chart_data[::-1]}

@app.get("/admin/all_sessions", dependencies=[Depends(verify_admin)])
def get_all_sessions():
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        
        cursor.execute('''SELECT s.id, s.title, s.created_at, u.name as user_name, u.email 
                          FROM sessions s JOIN users u ON s.user_id = u.id 
                          WHERE s.deleted_by_admin = 0
                          ORDER BY s.created_at DESC''')
        sessions = cursor.fetchall()
        
        cursor.execute("SELECT * FROM messages ORDER BY created_at ASC")
        all_msgs = cursor.fetchall()
        
        msgs_by_session = {}
        for m in all_msgs:
            sid = m["session_id"]
            if sid not in msgs_by_session: 
                msgs_by_session[sid] = []
            msgs_by_session[sid].append({
                "id": m["id"],
                "role": m["role"], 
                "content": m["content"], 
                "images": json.loads(m["images"]) if m["images"] else [],
                "pages": json.loads(m["pages"]) if m["pages"] else []
            })
        
        users_dict = {}
        for s in sessions:
            email = s["email"]
            if email not in users_dict:
                users_dict[email] = {
                    "user_name": s["user_name"],
                    "user_email": email,
                    "sessions": []
                }
            users_dict[email]["sessions"].append({
                "id": s["id"], 
                "title": s["title"], 
                "date": s["created_at"],
                "messages": msgs_by_session.get(s["id"], [])
            })
        
        return list(users_dict.values())

@app.delete("/admin/sessions/{session_id}", dependencies=[Depends(verify_admin)])
def admin_delete_session(session_id: str):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE sessions SET deleted_by_admin = 1 WHERE id = ?", (session_id,))
        
        cursor.execute("SELECT deleted_by_user, deleted_by_admin FROM sessions WHERE id = ?", (session_id,))
        session_status = cursor.fetchone()
        
        if session_status and session_status[0] == 1 and session_status[1] == 1:
            cursor.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            cursor.execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
            
        conn.commit()
    return {"status": "ok"}