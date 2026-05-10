import json
import re
import os

def create_semantic_chunks(input_path, output_path):
    print("⏳ Veri optimizasyonu başlatıldı... Lütfen bekleyin.")
    
    # 1. Mevcut JSON'ı Oku
    with open(input_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    chunks = []

    # 2. Her Bir Sayfayı Döngüye Al
    for page in data:
        sayfa_no = page.get('sayfa_bilgisi', {}).get('dijital_sayfa_no', 0)
        ana_bolum = page.get('hiyerarsi', {}).get('ana_bolum', '')
        alt_bolum = page.get('hiyerarsi', {}).get('alt_bolum', '')

        # Her parçaya (chunk) eklenecek temel kimlik kartı
        base_metadata = {
            "sayfa_no": sayfa_no,
            "ana_bolum": ana_bolum,
            "alt_bolum": alt_bolum
        }

        # --- A. METİN İŞLEME (Cümle Cümle Ayırma) ---
        metin = page.get('metin', '')
        if metin and "Telif filtresi" not in metin:
            # Metni noktalardan, soru işaretlerinden veya ünlemlerden sonra böl
            # (re kütüphanesi kelime sonundaki noktayı anlar, sayıları 1.5 gibi bozmaz)
            sentences = re.split(r'(?<=[.!?])\s+', metin.strip())
            
            for i, sentence in enumerate(sentences):
                # 15 karakterden kısa anlamsız boşlukları/harfleri filtrele
                if len(sentence) > 15: 
                    chunk = {
                        "chunk_id": f"S{sayfa_no}-M{i+1}",
                        "text": sentence.strip(),
                        "metadata": {
                            **base_metadata,
                            "kaynak_tipi": "metin"
                        }
                    }
                    chunks.append(chunk)

        # --- B. TABLO İŞLEME ---
        tablolar = page.get('tablolar', [])
        for i, tablo in enumerate(tablolar):
            chunk = {
                "chunk_id": f"S{sayfa_no}-T{i+1}",
                "text": f"Tablo Verisi ({tablo.get('baslik', 'Başlıksız')}): {tablo.get('veri', '')}",
                "metadata": {
                    **base_metadata,
                    "kaynak_tipi": "tablo",
                    "ilave_bilgi": tablo.get('baslik', '')
                }
            }
            chunks.append(chunk)

        # --- C. GÖRSEL ANALİZ İŞLEME ---
        gorseller = page.get('gorsel_analiz', [])
        for i, gorsel in enumerate(gorseller):
            chunk = {
                "chunk_id": f"S{sayfa_no}-G{i+1}",
                "text": f"Görsel Analizi ({gorsel.get('sekil_no', 'Şekil')}): {gorsel.get('detayli_yorum', '')}",
                "metadata": {
                    **base_metadata,
                    "kaynak_tipi": "gorsel_analiz",
                    "ilave_bilgi": gorsel.get('sekil_no', '')
                }
            }
            chunks.append(chunk)

    # 3. Yeni JSON Dosyasını Diske Kaydet
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(chunks, f, ensure_ascii=False, indent=4)

    print(f"✅ İŞLEM TAMAMLANDI!")
    print(f"📊 Toplam {len(chunks)} adet semantik, metadata etiketli parça (chunk) üretildi.")
    print(f"📁 Dosya '{output_path}' konumuna kaydedildi.")

if __name__ == "__main__":
    # ../.. ile scripts ve data_ingestion klasörlerinden dışarı çıkıp ana klasöre ulaşıyoruz
    INPUT_FILE = "../../backend/veri/hiyerarsik_veritabani.json"
    OUTPUT_FILE = "../../backend/veri/esas_rag_veritabani.json"
    
    # Klasörün varlığından emin ol (Üst klasördeki backend/veri'ye bakar)
    os.makedirs("../../backend/veri", exist_ok=True)
    
    create_semantic_chunks(INPUT_FILE, OUTPUT_FILE)