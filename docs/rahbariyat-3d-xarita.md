# Rahbariyat boshqaruv paneli (3D xarita + dashboard)

**Manzil:** `/rahbariyat/xarita3d` — faqat `leadership` roli. Bosh sahifadagi menyuda "◆ 3D xarita (rahbariyat)" havolasi shu rol uchun ko'rinadi.

## Ekran tuzilishi
- **Yuqori tasma:** o'rtacha KPI (katta raqam, holat belgisi, oldingi oyga nisbatan o'zgarish, mini-grafik), muassasalar soni, QR baholash, murojaatlar, hisobot topshirganlar, bugungi QR baholar.
- **Markazda 3D xarita:** har bir muassasa o'z tumani ichida minora (turi bo'yicha shakl, rang va belgi; halqa va nur rangi — KPI holati). Tuman balandligi — o'rtacha KPI. Tuman, minora yoki ro'yxat qatorini bosish — kontekstni o'zgartiradi.
- **Chap panel:** KPI holati taqsimoti, muassasa turlari, KPI dinamikasi (so'nggi 6 oy), ma'lumot manbalari holati.
- **O'ng panel:** hududlar reytingi, ogohlantirishlar, eng past/yuqori muassasalar, bugungi kun (14 kunlik grafik), murojaatlar, QR, hisobotlar, Ona-bola.
- **Uch daraja (kontekst):** viloyat → hudud → muassasa. Tanlangan darajaga qarab ikkala panel va yuqori tasma qayta hisoblanadi. Muassasa tanlanganda: KPI tarkibi (5 yo'nalish), viloyat/hudud/tur bo'yicha o'rni, o'rtachalar bilan taqqoslash, hisobot bo'limlari, bog'liq muassasalar.
- **Filtrlar:** KPI holati (yaxshi/o'rtacha/past/baholanmagan) yoki ogohlantirishni bosing — xaritada mos muassasalar ajraladi, qolganlari xiralashadi. Pastdagi turlar tugmalari muassasa turini yashiradi/ko'rsatadi.
- **Jadval ko'rinishi:** har kartada ⊞ tugmasi — grafik o'rniga aynan shu raqamlar jadvali (tooltip'siz ham hamma qiymat o'qiladi).

## Boshqaruv
Sichqoncha: chap tugma — aylantirish, o'ng tugma yoki Shift — siljitish, g'ildirak — masshtab. Sensorli ekran: bir barmoq — aylantirish, ikki barmoq — masshtab va siljitish. Klaviatura: strelkalar — aylantirish, `+`/`-` — masshtab, `Esc` — bir daraja yuqoriga. Asboblar: ⌂ umumiy ko'rinish, ⟳ aylantirish, ▶ avto-ko'rik (hududlarni 9 soniyadan navbatma-navbat ko'rsatadi), ⛶ to'liq ekran. `?kiosk=1` — zal ekrani rejimi: tugmalar va qidiruv yashirinadi, 15 soniya harakatsizlikdan keyin avto-ko'rik o'zi boshlanadi.

Telefonda panellar pastdan chiqadigan varaqqa ("Ko'rsatkichlar" tugmasi), yuqori tasma yon tomonga suriladi.

## Xavfsizlik
- Fayllar `public/` da emas, `private/rahbariyat/` da. `leadership-map.js` ularni faqat sessiyasi bor, parolini almashtirgan va roli `leadership` bo'lgan foydalanuvchiga beradi.
- Kirmagan foydalanuvchi → `/` ga yo'naltiriladi; parol almashtirish kutilayotgan → `/parol.html`; boshqa rollar → 403; autentifikatsiya bazasi ishlamasa → 503 (yopiq holda).
- Beriladigan fayllar qat'iy ro'yxatda (`ASSETS`); `..` va boshqa yo'llar 404.
- Sahifa mavjud CSP bilan ishlaydi: inline skript yo'q, CDN yo'q, veb-shrift yo'q, three.js (r128, MIT) shu papkaning o'zida.
- Muassasa nomlari tashqi manbadan keladi, shuning uchun hamma matn `textContent` orqali qo'yiladi (`innerHTML` ishlatilmaydi) — testlar buni tekshiradi.
- Sahifa faqat o'qiydi: `GET /api/...` so'rovlari, hech narsa yozmaydi.
- Administrator ham ko'rishi kerak bo'lsa: `leadership-map.js` dagi `MAP_ROLES` ni `new Set(['leadership','admin'])` qiling, `public/role-nav.js` dagi `role==='leadership'` shartini ham kengaytiring.

## Ma'lumot manbalari (yangi API yo'q)
| Ko'rsatkich | Manba | Eslatma |
|---|---|---|
| Muassasalar, hudud, tur | `/api/institutions` | RBAC-filtrli |
| KPI (ball, tarkib, o'rin) | `/api/nazorat/live?month=` → `kpi` | Chegaralar: 80+ yaxshi, 65–79,9 o'rtacha, 65 dan past |
| QR baholash (oylik) | `/api/nazorat/live` → `qr` | QR tizimiga administrator ulagan bo'lsa (sessiya 8 soat) |
| Murojaatlar (oylik) | `/api/nazorat/live` → `appeals` | `SSB_APPEALS_TOKEN` sozlangan bo'lsa |
| Hisobotlar | `/api/reports?period=` | 3 bo'lim: umumiy, kadrlar, IT va infratuzilma; "to'liq" — uchalasi topshirilgan |
| Bugungi kun, 14 kunlik oqim | `/api/qr`, `/api/appeals` | Server faqat eng so'nggi 200 ta baho va 300 ta murojaatni beradi. Limit to'lsa: eng eski kun to'liq emas ("≥" — kamida), undan oldingi kunlar "noma'lum", "hal qilingan" soni har kuni kamida. Izoh va murojaat matni sahifada ishlatilmaydi va xotirada saqlanmaydi |
| Ona-bola | `/api/ona-bola/status` | `ONA_BOLA_STATS_URL` sozlangan bo'lsa; aks holda karta ko'rinmaydi |
| KPI dinamikasi | `/api/nazorat/live` (oldingi oylar) | sahifa ochilganda 5 ta qo'shimcha so'rov, ketma-ket |

Manba ulanmagan yoki javob bermasa, tegishli katak/karta buni yozib ko'rsatadi ("manba ulanmagan"), qolgan ko'rsatkichlar ishlayveradi. KPI manbasi uzilsa chap panel tepasida alohida ogohlantirish chiqadi.

**Bu panel klinik kunlik statistikani (DMED) ko'rsatmaydi.** Loyihadagi `/dmed.html` DMED Superset dashboardlarini faqat foydalanuvchining o'z brauzeridagi OneID/JShShIR sessiyasi bilan ochadi; serverdan DMED ma'lumotini olish yo'li (API, token) yo'q. Shu sabab o'ng paneldan `/dmed.html` ga havola berilgan. "Kunlik" ma'lumot — mahalliy bazadagi QR baholar va murojaatlar. DMED uchun API/token berilsa, u ham shu paneldagi karta sifatida ulanadi.

## Yangilanish va yuk
- Oylik manbalar va Ona-bola har 5 daqiqada, kunlik oqim har 90 soniyada jimgina yangilanadi (faqat ochiq varaqada). "⟳" tugmasi qo'lda yangilaydi.
- `/api/nazorat/live` serverda keshlanmaydi va har chaqiruvda 3 ta tashqi manbaga so'rov ketadi. Dinamika uchun 5 ta oldingi oy so'raladi (natija sahifa ochiq turguncha saqlanadi). Yukni kamaytirish uchun `assets/xarita3d.js` dagi `TREND_MONTHS` ni kamaytiring (2 — faqat oldingi oy bilan taqqoslash).

## Hisob-kitob qoidalari
- Hudud KPI si — baholangan muassasalarning o'rtachasi; baholanmaganlar o'rtachaga kirmaydi va alohida sanaladi.
- Hududlar reytingi: teng ballar bir xil o'rin oladi (1 xonali yaxlitlashdan keyin).
- "KPI kamida 10 ball pasaygan" ogohlantirishi — o'tgan oyga nisbatan −10 ball yoki undan ko'p; chegara `map3d-core.js` dagi `DROP_POINTS` (o'zgartirish mumkin).
- Kun chegarasi — Toshkent vaqti (UTC+5).

## Cheklov
Muassasalar o'z tumani chegarasi ichida teng yoyib joylashtiriladi — bu aniq geokoordinata emas. Joylashuv deterministik (bir xil ro'yxat — bir xil xarita). Reyestrdagi `district` qiymati tanilmasa, muassasa Buxoro shahri hududiga qo'yiladi va "Hududi aniqlanmagan" ogohlantirishi chiqadi. Kogon tumani chizig'i ma'lumotda yo'q, shuning uchun uning muassasalari Kogon shahri chegarasi ichida ko'rsatiladi. WebGL ishlamasa 3D xarita o'rniga izoh chiqadi, panellar ishlaydi.

## Manbalar va litsenziya
Chegaralar: geoBoundaries (CC BY 4.0), `react-uzbekistan-map` (MIT) orqali. three.js: MIT.

## Fayllar
`leadership-map.js` (guard) · `private/rahbariyat/xarita3d.html` · `assets/xarita3d.js` (3D sahna, boshqaruv, yuklash) · `assets/dash-view.js` (kartalar va grafiklar, faqat DOM) · `assets/map3d-core.js` (sof hisob-kitob) · `assets/xarita3d.css` · `assets/geo3d.js` (chegaralar) · `assets/three.min.js` · testlar: `test/map3d-*.test.js`.
