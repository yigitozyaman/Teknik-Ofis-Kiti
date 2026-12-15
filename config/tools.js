window.OfisKit = window.OfisKit || {};

window.OfisKit.CONFIG = {
  appName: "Teknik Ofis Kiti",
  tools: [
    {
      id: "tarama-pdf",
      title: "PDF Oluşturma",
      shortTitle: "PDF Oluşturma",
      icon: "📄",
      description: "PDF ve görselleri birleştir, sayfaları sırala, üst/alt şerit ve etiket ekle, Türkçe OCR ile PDF üret.",
      path: "tools/tarama-pdf/index.html",
      status: "active"
    },
    {
      id: "sayfa-gruplama",
      title: "PDF & Görsel Sayfa Gruplayıcı",
      shortTitle: "Sayfa Gruplayıcı",
      icon: "📑",
      description: "PDF ve görselleri sayfa sayfa ayır, istediğin sayfalardan özel adlandırılmış gruplar oluştur, şerit/açıklama ekle ve grup grup PDF veya JPEG indir.",
      path: "tools/sayfa-gruplama/index.html",
      status: "active"
    },
    {
      id: "etiketmatik",
      title: "Görsel Adlandırma ve Sıralama",
      shortTitle: "Görsel Adlandırma",
      icon: "🏷️",
      description: "Görselleri sıralı numaralandırıp köşe etiketi bas, ön ekle yeniden adlandır ve ZIP olarak indir.",
      path: "tools/etiketmatik/index.html",
      status: "active"
    },
    {
      id: "klasor-sirtlik",
      title: "Klasör Sırtlığı Yazıcı",
      shortTitle: "Klasör Sırtlığı",
      icon: "🗂️",
      description: "Dar ve geniş klasörler için milimetrik A4 kesim çizgili sırtlık çıktısı ve PDF üretici.",
      path: "tools/klasor-sirtlik/index.html",
      status: "active"
    },
    {
      id: "kod-depo",
      title: "Kod & Eklenti Deposu",
      shortTitle: "Kod Deposu",
      icon: "💾",
      description: "AutoCAD LISP (.lsp), Excel makro (.bas, .xlam) ve metin (.txt) dosyalarını yedekle, not ekle ve geri indir.",
      path: "tools/kod-depo/index.html",
      status: "active"
    },
    {
      id: "kayit-tablosu",
      title: "PDF & Evrak Kayıt Tablosu",
      shortTitle: "Kayıt Tablosu",
      icon: "📋",
      description: "Üretilen PDF'leri ve dışarıdan sürüklenen dosyaları uzantısı, oluşturma tarihi ve eklenme tarihiyle takip et, ara ve sırala.",
      path: "tools/kayit-tablosu/index.html",
      status: "active"
    },
    {
      id: "hakedis-rapor",
      title: "Raporlar",
      shortTitle: "Raporlar",
      icon: "📊",
      description: "Kayıt Tablosu veya JSON yedeğinden hakediş, sözleşme, keşif, iş teslimi ve ilave iş raporlarını oluştur; isim eşleştir, CSV, Markdown ve PDF olarak indir.",
      path: "tools/hakedis-rapor/index.html",
      status: "active"
    }
  ]
};
