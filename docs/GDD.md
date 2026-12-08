# Oyun Tasarım Belgesi (GDD) — Taslak v0.1

> Çalışma adı: **belirlenecek**
> Tür: 2D, gerçekçi hayatta kalma + strateji + gizem, silahsız
> Hedef kitle: 15–30 yaş, tüm dünya
> Platform: Web → Android → iOS (tek kod tabanı)

---

## 1. Tek cümlede oyun

Sana özel üretilen, **hiç bitmeyen** bir kriz dünyasında tek başına başlarsın; hayatta kalır, insan toplar, yerleşim kurar, bölgede güç kazanırsın — ve her dünyada **farklı olan büyük sırrı** okuyarak değil, **bularak ve birleştirerek** çözersin.

## 2. Temel kararlar (onaylandı)

| Konu | Karar |
|---|---|
| Dünya | Kalıcı. Oyuncu kaldığı yerden devam eder. Sıfırlanırsa tamamen yeni dünya üretilir. |
| Her oyuncu farklı | Ülke, karakter, kriz, insanlar, gruplar ve **büyük sır** her dünyada yeniden üretilir. |
| Sen yokken | **Seçenek C:** dünya yavaş akar (görevler, üretim, tüketim sürer), **büyük kriz anları oyuncu gelene kadar bekler**. Dönüşte görsel "sen yokken" özeti. |
| Silah | Yok. Çatışma: kaynak, toprak, itibar, ittifak, ihanet, bilgi. |
| Görünüm | Olgun, karanlık, sinematik. Çizgi film / sevimli stil yok. |
| Hikâye anlatımı | **Metin okuma oyunu değil.** Hikâye oynanışla anlatılır (bkz. §4). |

## 3. Oyun döngüleri

### Anlık döngü (dakikalar)
Haritada dolaş → topla / sök / keşfet → üsse dön → üret / onar / inşa et → insanlara görev ver.

### Gün döngüsü (bir oturum, 10–20 dk)
Sabah planla → gün içinde keşif ve iş → **olay** (fırtına, yangın, gelen bir araç, hastalanan biri) → akşam kararlar → gece riskleri.

### Uzun döngü (haftalar)
4 aşamada büyüme:

| Aşama | Ölçek | Odak |
|---|---|---|
| 1. Hayatta kal | Tek kişi | İhtiyaçlar, barınak, ilk ipuçları |
| 2. Grup | 5–15 kişi | Güven, görev dağılımı, sadakat |
| 3. Yerleşim | Mahalle / kasaba | Üretim zinciri, kurallar, zor kararlar |
| 4. Bölge | Rakip gruplar | Diplomasi, ticaret, nüfuz, bilgi kozu |

Kriz zamanla evrilir (ikinci dalga: göç, salgın, ekonomik çöküş, kış). Dünya asla durağan değildir.

## 4. "Okuma değil, oynama" kuralları

Hikâye ve sır **görerek, bularak, bağlayarak** ilerler.

1. **Ekranda en fazla 2 satır metin.** Uzun mektup, günlük, monolog yok.
2. **İpuçları fiziksel nesnelerdir:** yanık bir fatura, kilitli bir kamyon, çamurdaki lastik izi, gece fabrikada yanan bir ışık, telsizden gelen kısa bir ses, bir fotoğraf.
3. **Delil panosu:** Bulunan ipuçları görsel kartlar olarak panoya düşer. Oyuncu kartları sürükleyip **bağlar** (kişi ↔ yer ↔ olay). Doğru bağlantılar yeni hedefler, yerler veya kozlar açar. Yanlış bağlantılar insanları yanlış suçlamaya götürebilir — bunun bedeli vardır.
4. **İnsanlar konuşmaz, davranır:** NPC'nin ruh hâli yüz ifadesi/ikonla, güveni bir göstergeyle, yalanı davranış çelişkisiyle (dediği yerde değildi, eşyası eksik) belli olur. Diyaloglar tek cümlelik.
5. **Kararlar hızlı ve görseldir:** 2–3 ikonlu seçenek, sonucu haritada görülür (çadır yanar, grup büyür, bir bölge kapanır).
6. **Gecikmeli sonuçlar:** Bugün geri çevirdiğin kişi haftalar sonra rakip grubun başında çıkar. Dünya hafızalıdır.

## 5. Prosedürel dünya üretimi

Her yeni dünya bir **tohum (seed)** ile üretilir:

- **Yer:** gerçek ülke/bölge profili (iklim, mevsim, ekonomi, yapı tarzı, yiyecek).
- **Sen:** yaş 18–35, meslek, yetenekler, zaaflar, bağlar (borç, aile, geçmiş).
- **Kriz:** başlangıç olayı modülü (ör. kimya fabrikası patlaması + karantina, şehir çapında uzun karartma, sürüklenen konteyner gemisi, kilitlenen havalimanı, mahsur kalan dağ kasabası, sel, uydu çöküşü…).
- **İnsanlar:** her NPC'nin hedefi, korkusu, hafızası ve sırrı vardır.
- **Gruplar:** kendi çıkarlarıyla hareket eden 2–4 topluluk.
- **Büyük sır:** parçalardan birleşir — **Kim** (şirket / yetkili / tanıdık / sen) × **Neden** (para, örtbas, intikam, ihmal) × **Nasıl gizleniyor** (belge, tanık, sahte kayıt). İpuçları dünyaya dağıtılır. Herkesin sırrı farklı olduğu için çözüm rehberi yazılamaz.

## 6. Sistemler

- **İhtiyaçlar:** su, yiyecek, ısı, uyku, sağlık, moral.
- **Kaynaklar ve üretim:** toplama → işleme → yapı. Bozulma, aşınma, depolama sınırı.
- **Hava ve mevsim:** gerçek iklime bağlı; fırtına, sıcak dalgası, kış.
- **İnsanlar:** özellikler, ilişkiler, güven, sadakat, hastalık, yorgunluk.
- **İtibar ve nüfuz:** gruplar nezdinde ayrı ayrı; davranışların yayılır.
- **Bilgi:** sırlar ve deliller birer kaynak — sakla, paylaş, takas et, ifşa et.

## 7. Çevrimdışı ilerleme (Seçenek C)

- Oyuncu dönünce geçen süre hesaplanır, **yavaşlatılmış hızda** simüle edilir (üst sınır ör. 12 saat).
- Görevler tamamlanır, üretim ve tüketim işler, küçük olaylar çözülür.
- **Büyük kriz anları** bekletilir ve oyuncu gelince başlar.
- Dönüşte görsel özet: "Sen yokken" — ikonlar ve haritada işaretler, metin değil.
- Cihaz saati oynanmasına karşı süre sınırı ve tutarlılık kontrolü.

## 8. Görsel ve ses yönü

- **3D**, üçüncü şahıs yüksek açılı kamera (çevrilebilir, yakınlaştırılabilir), gerçekçi oranlar, soluk ve koyu palet.
- Dinamik ışık: güneş/ay döngüsü, el feneri, yangın, sis, yağmur; sinematik renk düzenleme, film greni.
- Duvarlar oyuncuyu gizlemez (kesit/cutaway).
- Arayüz: koyu, minimal, ince yazı tipi, ikon ağırlıklı.
- Ses: ortam sesi odaklı (rüzgâr, telsiz cızırtısı, uzak sesler); sinematik ama sakin müzik.

## 9. Teknik plan

| Katman | Seçim |
|---|---|
| Dil | TypeScript |
| Oyun motoru | Three.js (3D) |
| Derleme | Vite |
| Mobil paketleme | Capacitor (Android, sonra iOS) |
| Kayıt | Web: IndexedDB · Mobil: yerel dosya · Sonra: bulut kaydı |
| İçerik | Krizler, olaylar, ülkeler, sır parçaları **veri dosyalarında** (JSON) — kod değiştirmeden genişletilebilir |
| Test | Simülasyon mantığı için birim testleri; Playwright ile tarayıcı testi |

## 10. İlk prototip kapsamı (MVP)

Amaç: web'de oynanabilir, "bu oyun tutar mı" sorusunu cevaplayan bir dilim.

- [ ] Proje iskeleti (Phaser + Vite + TypeScript), web'de çalışır
- [ ] Tohumdan üretilen küçük bir kasaba haritası
- [ ] Karakter hareketi (dokun-yürü), toplama, envanter
- [ ] İhtiyaçlar: su, yiyecek, ısı, sağlık
- [ ] Gün/gece döngüsü ve basit hava
- [ ] Üs: barınak, depo, su toplayıcı
- [ ] 1 kriz modülü: **kimya fabrikası patlaması + karantina**
- [ ] 3–5 NPC (özellik, güven, görev)
- [ ] Büyük sır üretici (küçük ölçek) + 6–8 fiziksel ipucu + delil panosu
- [ ] Kalıcı kayıt ve Seçenek C çevrimdışı ilerleme
- [ ] Android APK derlemesi (Capacitor)

## 11. Kararlar ve açık sorular

Karara bağlananlar:
- **Diller:** ilk sürüm Türkçe + İngilizce.
- **Görseller:** tamamı kodla çiziliyor (Canvas 2D: şekil, ışık, gölge, doku, film greni). Görüntü üreten yapay zeka kullanılmıyor.

Açık:
- Oyunun adı (kod içinde çalışma adı: Crisis World)
- Gelir modeli (ücretsiz + tek seferlik tam sürüm önerildi)
