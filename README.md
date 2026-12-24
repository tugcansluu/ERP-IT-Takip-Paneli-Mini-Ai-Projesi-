# ERP & IT İş Takip Paneli (Mini Ai Projesi)

Tarayıcı üzerinde sunucu ve veritabanı gerektirmeden çalışan önceliklendirme, not alma ve AI destekli iş takip paneli.

## Özellikler

- **Önceliklendirme & Odak Yönetimi:** KPI özet kartları, hızlı Inbox girişi (`Enter`), Günün Top 3'ü sabitleme, P1–P4 önceliklendirme, SLA gecikme takibi ve sistem/statü bazlı filtreleme.
- **Tam Ekran Not Stüdyosu:** Görev notları ve bağımsız kategorili serbest notlar; Oku / Bölünmüş / Düzenle modları, Markdown desteği, tıklanabilir yapılacaklar listesi (`- [ ]`), SQL/kod bloğu kopyalama ve `Ctrl+V` / sürükle-bırak ile görsel ekleme.
- **Çoklu Sağlayıcı AI Asistan:** Google Gemini, OpenAI, Anthropic, OpenRouter veya yerel (Ollama vb.) OpenAI uyumlu sunuculara doğrudan tarayıcıdan bağlanma ve mevcut iş listesini bağlam olarak gönderme.
- **Canlı Tasarım Stüdyosu:** Hazır tema paketleri, koyu/açık mod, canlı renk seçiciler, özel logo yükleme ve tema kodu dışa/içe aktarma.
- **Liquid Glass Optik Motoru:** Canvas 2D + SVG `feDisplacementMap` tabanlı Snell kenar kırılması, sürüklenebilir aktif sekme baloncuğu ve katlanabilir cam ayar kapsülü.
- **Yerel Veri Saklama & Yedekleme:** Tüm veriler yalnızca tarayıcının `localStorage` alanında tutulur; tek tıkla JSON yedek alınabilir ve geri yüklenebilir (API anahtarları yedek dosyasına dahil edilmez).

## Proje Yapısı

```text
├── index.html              # Ana sayfa iskeleti ve SVG kırılma filtre tanımları
├── css/
│   ├── style.css           # Temel arayüz, temalar, çekmeceler ve Not Stüdyosu stilleri
│   └── liquid-glass.css    # Animasyonlu arka plan ve cam çerçeve (liquid glass) katmanı
├── js/
│   ├── app.js              # Görev yönetimi, Not Stüdyosu, Markdown motoru ve AI Asistan
│   └── liquid-glass.js     # Snell kırılma haritası üreteci ve sekme baloncuğu motoru
├── .gitignore
└── README.md
```

## Kullanım

1. Repoyu indirin veya klonlayın:
   ```bash
   git clone https://github.com/<kullanici-adin>/<repo-adin>.git
   ```
2. `index.html` dosyasını doğrudan modern bir tarayıcıda (tercihen Chrome / Edge) açın.
3. Canlı yayınlamak için GitHub repo ayarlarından **Settings → Pages → Deploy from a branch (`main` / `root`)** seçeneğini aktif edebilirsiniz.

## Kullanılan Teknolojiler

- HTML5, CSS3, Tailwind CSS (CDN), Lucide Icons (CDN)
- Saf JavaScript (Vanilla JS)
- Canvas 2D API & SVG Filters (`feDisplacementMap`, `feColorMatrix`)
- Tarayıcı `localStorage` API

## Ekran Görüntüleri
<img width="1917" height="910" alt="image" src="https://github.com/user-attachments/assets/ff27c825-9ee6-4b40-8e90-1ae4ad8de605" />



<img width="1914" height="906" alt="image" src="https://github.com/user-attachments/assets/b7546bb3-a0c1-4514-97c2-71161a9006e5" />



<img width="1913" height="909" alt="image" src="https://github.com/user-attachments/assets/5a84051d-ef27-4fa5-a19c-4edb214d7562" />



<img width="1121" height="142" alt="image" src="https://github.com/user-attachments/assets/a926b72d-61e0-4514-9eb2-9e1a514cb43e" />



<img width="1916" height="912" alt="image" src="https://github.com/user-attachments/assets/4441a0d2-d928-46e7-85e9-a2428f619069" />



<img width="1915" height="911" alt="image" src="https://github.com/user-attachments/assets/99526663-6477-485b-8bed-144ffd74b7e7" />



