# Buxoro SSB — monitoring dashboard

Buxoro viloyati Sog‘liqni saqlash boshqarmasi uchun tibbiyot muassasalari
(DPM, SHTB, TTB, OP, OShP) monitoringi. Node.js 22 + Express + PostgreSQL.

## Imkoniyatlar

- **RBAC** — rollar: `admin`, `leadership`, `ttb`, `shtb`, `institution`, `op`, `oshp`.
  Har bir rol faqat o‘z qamrovidagi ma’lumotni ko‘radi.
- **Rahbariyat boshqaruv paneli** (`/rahbariyat/xarita3d`) — faqat `leadership` roli uchun:
  markazda viloyatning 3D xaritasi, yon panellarda KPI, murojaat, QR baholash,
  hisobot va kunlik ko‘rsatkichlar. Viloyat → hudud → muassasa darajalari.
  Batafsil: [`docs/rahbariyat-3d-xarita.md`](docs/rahbariyat-3d-xarita.md).
- **Nazorat paneli**, muassasa kabineti, hisobotlar, QR baholash, murojaatlar.
- Tashqi manbalar bilan integratsiya: KPI, murojaatlar, QR, Ona-bola registri.

## Ishga tushirish

```bash
npm install
npm test
npm start
```

### Kerakli muhit o‘zgaruvchilari

| O‘zgaruvchi | Majburiy | Izoh |
|---|---|---|
| `DATABASE_URL` | ha | PostgreSQL ulanish satri |
| `AUTH_SECRET` | ha | Sessiya imzosi uchun tasodifiy uzun satr |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | ha (birinchi ishga tushirishda) | Boshlang‘ich administrator |
| `SSB_APPEALS_TOKEN` | yo‘q | Murojaatlar manbasi tokeni |
| `ONA_BOLA_STATS_URL`, `ONA_BOLA_STATS_TOKEN` | yo‘q | Ona-bola statistikasi |
| `PORT` | yo‘q | Standart 3000 |

Maxfiy qiymatlar faqat muhit o‘zgaruvchilarida — kodda saqlanmaydi.

## Deploy

Railway uchun `Dockerfile` va `railway.json` tayyor (healthcheck: `/api/health`).
Build paytida `npm test` ishlaydi.

## Testlar

```bash
npm test   # 93 ta test
```

Kirish nazorati testlari (`test/map3d-access.test.js`) rahbariyat sahifasiga
faqat `leadership` roli kira olishini tekshiradi.
