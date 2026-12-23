# ERP & IT İş Takip Paneli

Tarayıcı üzerinde sunucu ve veritabanı gerektirmeden çalışan, **iOS 27 Liquid Glass** esintili önceliklendirme, not alma ve AI destekli iş takip paneli.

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
│   └── liquid-glass.css    # Animasyonlu arka plan ve iOS 27 cam çerçeve katmanı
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
