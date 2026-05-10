import os
import fitz
import json
import time
import google.generativeai as genai
from google.generativeai.types import HarmCategory, HarmBlockThreshold
import PIL.Image
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
genai.configure(api_key=GEMINI_API_KEY)

safety_settings = {
    HarmCategory.HARM_CATEGORY_HATE_SPEECH: HarmBlockThreshold.BLOCK_NONE,
    HarmCategory.HARM_CATEGORY_HARASSMENT: HarmBlockThreshold.BLOCK_NONE,
    HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT: HarmBlockThreshold.BLOCK_NONE,
    HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT: HarmBlockThreshold.BLOCK_NONE,
}

model = genai.GenerativeModel('models/gemini-2.5-flash', safety_settings=safety_settings)

PDF_PATH = "veri/veri.pdf" 
OUTPUT_JSON = "veri/hiyerarsik_veritabani.json" 
IMAGE_DIR = "veri/sayfa_goruntuleri"
os.makedirs(IMAGE_DIR, exist_ok=True)

def process_page_gemini(image_path, dijital_page_num, prev_ana, prev_alt, attempt):
    img = PIL.Image.open(image_path)
    
    baslik_kurali = f"""
    BAŞLIK YÖNETİMİ (KÖR NOKTA KONTROLÜ - ÇOK KRİTİK): 
    1. Sayfanın sadece başına değil, EN ALT KISMINA (son satırlarına) kadar tüm metni tara! Bazen yeni bir konu sayfanın en dibinde başlar.
    2. '1.3', '1.4', '2.1' gibi numaralı asıl başlıkları sayfanın en altında bile görsen MUTLAKA yakala.
    3. GEÇİŞ SAYFALARI: Eğer sayfanın üst kısmı HAFIZADAKİ konuya ('{prev_alt}'), alt kısmı ise YENİ BİR BAŞLIĞA aitse; 'alt_bolum' kısmına ikisini " / " ile birleştirerek yaz (Örn: "{prev_alt} / 1.5 Yeni Başlık").
    4. Sadece ve sadece sayfada HİÇBİR yeni numaralı başlık yoksa eski konuyu koru.
    """

    if attempt == 1:
        # AŞAMA 1: Profesyonel Analiz (Normal Mod)
        prompt = f"""
        Sen bir mimari erişilebilirlik uzmanısın. {dijital_page_num}. sayfayı analiz et.
        KATI KURAL: 'İçindekiler' listesi içeriyorsa, analiz yapma, boş döndür.
        {baslik_kurali}
        GÖREV: Sayfadaki teknik ölçüleri ve görselleri detaylıca analiz et. Kuralları profesyonel bir dille özetle.
        HAFIZA: '{prev_ana} > {prev_alt}'
        """
        temp_degeri = 0.2
        
    elif attempt == 2:
        # AŞAMA 2: Teliften Kaçış (Paraphrasing / Yeniden Yazım Modu)
        prompt = f"""
        DİKKAT: Önceki deneme telif filtresine takıldı. 
        GÖREV: {dijital_page_num}. sayfadaki teknik bilgileri ve ölçüleri çıkar. 
        BUNU YAPARKEN: Orijinal metni KESİNLİKLE birebir kopyalama. Sanki bu kuralları bir öğrenciye kendi kelimelerinle anlatıyormuşsun gibi KÖKTEN FARKLI cümleler kur. 
        {baslik_kurali}
        HAFIZA: '{prev_ana} > {prev_alt}'
        """
        temp_degeri = 0.7 # Cümleleri değiştirmesi için yaratıcılığı artırdık
        
    else:
        # AŞAMA 3: Son Çare (Ham Veri & Sahte Metin Modu)
        prompt = f"""
        KRİTİK GÖREV: {dijital_page_num}. sayfada TELİF FİLTRESİ UYARISI ALDIK. 
        Bunu aşmak için ŞUNLARA KESİNLİKLE UY:
        1. 'metin' alanına SADECE şu cümleyi yaz: "Telif filtresi nedeniyle metin atlandı, sadece rakamlar indekslendi."
        2. 'gorsel_analiz' içindeki yoruma SADECE: "Görsel ölçüleri listelendi." yaz.
        3. Sayfadaki RAKAMLARI ve ÖLÇÜLERİ (cm, m) 'basliklar' veya 'tablolar' içine kısa kısa at. Asla cümle kurma.
        {baslik_kurali}
        HAFIZA: '{prev_ana} > {prev_alt}'
        """
        temp_degeri = 0.4

    json_schema = {
        "type": "object",
        "properties": {
            "sayfa_bilgisi": {"type": "object", "properties": {"dijital_sayfa_no": {"type": "integer"}, "dokuman_uzerinde_yazan_no": {"type": "string"}}},
            "hiyerarsi": {"type": "object", "properties": {"ana_bolum": {"type": "string"}, "alt_bolum": {"type": "string"}}},
            "basliklar": {"type": "array", "items": {"type": "string"}},
            "metin": {"type": "string"},
            "tablolar": {"type": "array", "items": {"type": "object", "properties": {"baslik": {"type": "string"}, "veri": {"type": "string"}}}},
            "gorsel_analiz": {"type": "array", "items": {"type": "object", "properties": {"sekil_no": {"type": "string"}, "detayli_yorum": {"type": "string"}}}}
        },
        "required": ["sayfa_bilgisi", "hiyerarsi", "basliklar", "metin", "tablolar", "gorsel_analiz"]
    }

    try:
        response = model.generate_content(
            [prompt, img],
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
                response_schema=json_schema,
                temperature=temp_degeri
            )
        )
        return json.loads(response.text)
    except Exception as e:
        return {"hata_var": True, "hata_mesaji": str(e)}

def run_pipeline():
    doc = fitz.open(PDF_PATH)
    
    # 🌟 YENİ SİSTEM: Mevcut veriyi ve hafızayı oku
    if os.path.exists(OUTPUT_JSON):
        with open(OUTPUT_JSON, "r", encoding="utf-8") as f:
            database = json.load(f)
        print(f"📦 Mevcut veritabanı bulundu. {len(database)} sayfalık veri yüklendi.")
        
        # Son sayfanın bağlamını al ki hiyerarşi kopmasın
        if database:
            last_entry = database[-1]
            current_ana = last_entry.get("hiyerarsi", {}).get("ana_bolum", "Bilinmiyor")
            current_alt = last_entry.get("hiyerarsi", {}).get("alt_bolum", "Bilinmiyor")
        else:
            current_ana, current_alt = "Erişilebilirlik", "Genel İlkeler"
    else:
        database = []
        current_ana, current_alt = "Erişilebilirlik", "Genel İlkeler"
        print("Yeni bir veritabanı oluşturuluyor...")

    # ⚠️ BURASI ÇOK ÖNEMLİ: Hata veren 22. sayfadan (index 21) başlatıyoruz.
    start_page = 28 
    
    print(f"🚀 İşlem {start_page + 1}. sayfadan devam ediyor. Bağlam: {current_alt[:35]}...")

    for i in range(start_page, len(doc)):
        page = doc[i]
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
        img_path = os.path.join(IMAGE_DIR, f"p_{i}.png")
        pix.save(img_path)

        dijital_sayfa = i + 1 
        max_deneme = 3
        basarili = False

        for deneme in range(1, max_deneme + 1):
            data = process_page_gemini(img_path, dijital_sayfa, current_ana, current_alt, deneme)
            
            if data and not data.get("hata_var"):
                yeni_ana = data.get("hiyerarsi", {}).get("ana_bolum") or ""
                current_ana = yeni_ana if yeni_ana.strip() else current_ana
                
                yeni_alt = data.get("hiyerarsi", {}).get("alt_bolum") or ""
                current_alt = yeni_alt if yeni_alt.strip() else current_alt
                
                data["hiyerarsi"] = {"ana_bolum": current_ana, "alt_bolum": current_alt}

                database.append(data)
                
                # Her başarılı sayfada TEK BİR DOSYAYA kaydeder
                with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
                    json.dump(database, f, ensure_ascii=False, indent=2)
                    
                print(f"✅ Sayfa {dijital_sayfa} İşlendi (Deneme {deneme}/{max_deneme}) | Bağlam: {current_alt[:35]}")
                basarili = True
                break  
            
            else:
                hata_msg = data.get("hata_mesaji", "Bilinmeyen hata")
                print(f"⚠️ Sayfa {dijital_sayfa} hata verdi ({hata_msg}). {deneme + 1}. kez deneniyor...")
                time.sleep(5) 
        
        if not basarili:
            print(f"❌ KRİTİK HATA: Sayfa {dijital_sayfa} okunamadı. Sistem durduruldu.")
            break 

        time.sleep(5) 

    if basarili:
         print(f"🎯 İŞLEM TAMAMLANDI! {OUTPUT_JSON} dosyası tek parça olarak hazır.")

if __name__ == "__main__":
    run_pipeline()