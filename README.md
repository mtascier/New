# Crisis World (çalışma adı)

Silahsız, gerçekçi bir hayatta kalma + strateji oyunu. Kimya fabrikasındaki patlamadan sonra
karantinaya alınmış bir kasabada, her oyuncuya özel üretilen kalıcı bir dünyada geçer.

- **Motor:** TypeScript + Three.js (3D), Vite
- **Görseller:** tamamı kodla üretilir (dokular, modeller, ışık); hazır görsel ya da görüntü üreten yapay zeka yok
- **Diller:** Türkçe, İngilizce
- **Platform:** Web (şu an), Android ve iOS (Capacitor ile, sırada)

## Geliştirme

```bash
npm install
npm run dev          # yerel geliştirme sunucusu
npm test             # birim testleri
npm run build        # dist/ (Three.js paketin içinde)
npx vite build --mode artifact   # dist-artifact/ (Three.js CDN'den)
```

## Kontroller

- Dokun / tıkla: yürü, bir şeye dokunarak ara
- Sürükle: kamerayı çevir · İki parmak / tekerlek: yakınlaş
- Masaüstünde WASD / ok tuşları

Tasarım belgesi: [`docs/GDD.md`](docs/GDD.md)
