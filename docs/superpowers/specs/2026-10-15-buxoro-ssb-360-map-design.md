# Buxoro SSB 360° xarita dashboard — dizayn spetsifikatsiyasi

## Maqsad
Buxoro viloyati sog‘liqni saqlash boshqarmasi uchun xarita asosidagi yagona nazorat dashboard yaratish. Rahbar xaritada tuman/shaharni tanlaydi, undan keyin muassasani tanlaydi va shu muassasa bo‘yicha to‘liq 360° boshqaruv ko‘rinishini oladi.

## Asosiy foydalanuvchi oqimi
1. Asosiy sahifada Buxoro viloyati xaritasi ko‘rinadi.
2. Tuman yoki shahar tanlanadi.
3. Tanlangan hududdagi muassasalar ro‘yxati chiqadi.
4. Muassasa tanlanganda “Muassasa 360°” paneli ochiladi.
5. Panelda barcha mavjud nazorat yo‘nalishlari kartalar, jadvallar va holat indikatorlari bilan ko‘rsatiladi.
6. Har bir ko‘rsatkichning manbasi va holati aniq belgilanadi: jonli API, qo‘lda kiritilgan, import qilingan, yoki ulanmagan.

## Muassasa 360° modullari
### 1-bosqich — production uchun majburiy
- Muassasa pasporti
- Kadrlar
- Bemorlar va biriktirilgan aholi
- Qabullar
- Kasalliklar
- Statsionar
- DMED / raqamlashtirish
- Qurilmalar / AKT
- Murojaatlar / QR baholash
- KPI

### 2-bosqich
- Onalik va bolalik
- Skrining va profilaktika
- Laboratoriya
- Diagnostika
- Dori vositalari
- Moliya
- Pullik xizmatlar
- Xarid va shartnomalar
- Bino va infratuzilma
- Transport

### 3-bosqich
- Sifat ko‘rsatkichlari
- Infeksiya va sanitariya nazorati
- O‘lim va og‘ir holatlar
- Telemeditsina
- Zoom / yig‘ilish intizomi
- Xavf va ogohlantirishlar

## Ma’lumot manbalari
### Mavjud jonli manbalar
- KPI tizimi
- Murojaatlar tizimi
- QR baholash tizimi

### Ulanishi rejalashtirilgan manbalar
- DMED Superset dashboardlar
- Ona-bola registry
- boshqa rasmiy tizimlar va fayl importlari

Hech bir ulanmagan manba 0 bilan almashtirilmaydi. UI’da “Ma’lumot ulanmagan” yoki “Ma’lumot olinmadi” holati ko‘rsatiladi.

## Xarita modeli
- Buxoro viloyati tuman/shahar chegaralari haqiqiy GIS/SVG geoma’lumot asosida ishlatiladi.
- Hudud bosilganda u tanlangan holatga o‘tadi va o‘sha hudud muassasalari filtrlab ko‘rsatiladi.
- Muassasalarning aniq GPS koordinatalari faqat tasdiqlangan ma’lumot mavjud bo‘lganda pin sifatida ko‘rsatiladi.
- GPS ma’lumoti bo‘lmagan muassasalar uchun sun’iy koordinata yaratilmaydi.

## Muassasa 360° paneli
### Yuqori qism
- Muassasa nomi
- Muassasa turi
- Hudud
- Rahbar
- Holat
- Hisobot oyi
- Ma’lumot manbalari holati

### Asosiy ko‘rsatkichlar
- KPI ball
- DMED faolligi
- Elektron retsept
- QR baho
- Ochiq murojaatlar
- Kadrlar bandligi
- Qabul soni
- Statsionar bandlik

### Ichki tablar
- Umumiy
- Kadrlar
- Bemorlar
- Qabullar
- Kasalliklar
- Statsionar
- Raqamlashtirish
- AKT va qurilmalar
- Murojaatlar
- KPI
- Hujjatlar

## Holat indikatorlari
- Yashil: norma/barqaror
- Sariq: nazorat talab qiladi
- Qizil: rahbar e’tibori kerak
- Kulrang: ma’lumot ulanmagan

Threshold qiymatlar imkon qadar rasmiy mezondan olinadi. Rasmiy mezon bo‘lmasa, UI’da “namunaviy mezon” deb alohida ko‘rsatiladi.

## Arxitektura
### Frontend
- Asosiy xarita sahifasi
- Hudud va muassasa tanlash
- 360° drawer/modal yoki yon panel
- modul kartalari va jadvallar
- oy, hudud, tur va qidiruv filtrlari

### Backend
- mavjud login sessiyasi saqlanadi
- `/api/nazorat/live` mavjud aggregator sifatida ishlatiladi
- yangi normalizatsiya qatlamida turli manbalarning muassasa yozuvlari rasmiy ID orqali bog‘lanadi
- nom o‘xshashligi faqat yordamchi tavsiya bo‘lishi mumkin, avtomatik birlashtirish uchun ishlatilmaydi

### Database
- institutions
- institution_aliases
- institution_metrics
- institution_sources
- institution_devices
- institution_staff_summary
- institution_patient_summary
- institution_activity_summary
- alerts

Mavjud jadvallar buzilmasdan migratsiya qilinadi.

## Ma’lumot sifati qoidalari
- taxminiy yoki sun’iy raqam production “jonli” rejimda ko‘rsatilmaydi
- mavjud bo‘lmagan qiymat `N/A` yoki “ulanmagan” bo‘ladi
- manba va olingan vaqt har bir jonli blokda ko‘rinadi
- foydalanuvchi qo‘lda kiritgan qiymat “Qo‘lda kiritilgan” deb belgilanadi

## Xavfsizlik
- DMED/OneID/JShShIR credentiallari frontendga yozilmaydi
- secret qiymatlar GitHub’ga commit qilinmaydi
- Railway secret/environment variables ishlatiladi
- login sessiyasi server tomonda boshqariladi

## Production migratsiya strategiyasi
- amaldagi production URL saqlanadi
- eski frontendni birdan o‘chirib yuborish o‘rniga, yangi 360° frontend avval shu branchda tayyorlanadi
- deploy muvaffaqiyatli tekshirilgach, eski kod olib tashlanadi
- Railway rollback imkoniyati saqlanadi

## 1-bosqich acceptance criteria
- xarita ochiladi va tuman/shaharlar tanlanadi
- tanlangan hududga tegishli muassasalar chiqadi
- muassasa tanlanganda 360° panel ochiladi
- KPI, QR va murojaatlar jonli manbalardan chiqadi
- qolgan 1-bosqich modullari aniq schema bilan tayyor bo‘ladi va mavjud ma’lumot bo‘lsa ko‘rsatadi
- ulanmagan ma’lumotlar soxta 0 bilan almashtirilmaydi
- mobil va desktop ko‘rinish ishlaydi
- login va mavjud production URL saqlanadi
- Railway healthcheck muvaffaqiyatli o‘tadi

## Testlash
- xarita hudud tanlash testi
- muassasa filter testi
- 360° panel ochilish testi
- jonli API fallback/error testlari
- N/A ko‘rsatish testi
- login sessiyasi testi
- mobil layout smoke test
- production healthcheck

## Keyingi bosqich
Ushbu spetsifikatsiya tasdiqlangach, alohida implementation plan tuziladi va kodlash boshlanadi.
