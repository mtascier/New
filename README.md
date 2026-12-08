# Crisis World (çalışma adı)

Silahsız, gerçekçi bir hayatta kalma + strateji oyunu. Kimya fabrikasındaki patlamadan sonra
karantinaya alınmış bir kasabada, her oyuncuya özel üretilen kalıcı bir dünyada geçer.

- **Motor:** TypeScript + Three.js (3D), Vite
- **Görseller:** Poly Haven'ın fotoğraftan taranmış CC0 dokuları, gökyüzü ve eşya modelleri (`public/res/`, kaynaklar `public/res/CREDITS.md`); bina cepheleri, pencereler ve kir bu fotoğrafların üstüne kodla işlenir. Görüntü üreten yapay zeka kullanılmaz.
- **Karakter:** Mixamo hareket yakalama animasyonları (geçici olarak three.js örneklerindeki Mixamo mankeni; kendi karakterimiz `public/res/mixamo/` altına gelince `src/three/assets.ts` içindeki `MIXAMO` ayarı ile geçilir)
- **Diller:** Türkçe, İngilizce
- **Platform:** Web (şu an), Android ve iOS (Capacitor ile, sırada)

## Geliştirme

```bash
npm install
npm run dev          # yerel geliştirme sunucusu
npm test             # birim testleri
python3 scripts/fetch_assets.py   # CC0 dokuları/modelleri yeniden indirir (Pillow gerekir)
npm run build        # dist/ (Three.js paketin içinde)
npx vite build --mode artifact   # dist-artifact/ (Three.js CDN'den)
```

## Kontroller

- Telefonda: ekranın sol altında başparmağını sürükle → yürü (hafif itiş yürüme, tam itiş koşma)
- Sağ tarafta kaydır: kamerayı çevir · İki parmak / tekerlek: yakınlaş
- Bir şeye dokun: oraya git ve ara / kullan
- Masaüstünde WASD / ok tuşları (Shift: yavaş yürü), fareyle sürükle: kamera
- Sol üstteki hedef kartı ve altın ışık sütunu bir sonraki adımı gösterir

Tasarım belgesi: [`docs/GDD.md`](docs/GDD.md)
