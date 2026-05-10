# ESAS AI - Erişilebilirlik Standartları Analiz Sistemi ♿

Bu proje, **TS 9111** mevzuatını baz alarak mimari erişilebilirlik denetimi yapan bir **Multimodal RAG** sistemidir.

## 🛠️ Mimari Özellikler
- **Vektörleştirme:** BAAI/BGE-M3 (8192 Token Kapasiteli)
- **Veri Yapısı:** Hiyerarşik Sayfa Bazlı JSON (Contextual Enrichment)
- **Model:** Gemini 2.5 Flash
- **Veritabanı:** ChromaDB (Vektör) & SQLite (Sohbet)

## 🚀 Kurulum
1. Gerekli kütüphaneleri yükleyin: `pip install -r requirements.txt`
2. `.env.example` dosyasını `.env` olarak yeniden adlandırın ve kendi anahtarlarınızı girin.
3. Veritabanını oluşturmak için: `python data_ingestion.py`
4. Sistemi başlatın: `python main.py` (veya .bat dosyasını kullanın)

## 📊 Veri Yapısı
Proje, PDF belgelerini doğrudan okumak yerine, önceden işlenmiş ve hiyerarşik olarak etiketlenmiş `temiz_hiyerarsik_veritabani.json` dosyasını kullanır. Bu sayede bağlam kaybı önlenmiştir.