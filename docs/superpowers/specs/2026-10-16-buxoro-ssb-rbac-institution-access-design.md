# Buxoro SSB — muassasa loginlari va rolga asoslangan ruxsatlar dizayni

Sana: 2026-10-16

## Maqsad

Buxoro viloyati sog‘liqni saqlash yagona nazorat markaziga muassasa kesimida login-parol, ierarxik ko‘rish va xavfsiz ma’lumot kiritish tizimini qo‘shish.

Asosiy tamoyil: **ma’lumot pastdan yuqoriga kiritiladi, nazorat yuqoridan pastga amalga oshiriladi**.

## Foydalanuvchi rollari

### 1. `admin`
- Barcha hudud va muassasalarni ko‘radi.
- Foydalanuvchi yaratadi, bloklaydi, blokdan chiqaradi, o‘chiradi, rolini va muassasasini o‘zgartiradi.
- Parolni tiklaydi yoki vaqtinchalik yangi parol beradi.
- Muassasalar ierarxiyasini boshqaradi.
- Audit tarixini ko‘radi.
- Tizim sozlamalarini boshqaradi.

### 2. `leadership`
- Butun viloyat bo‘yicha barcha dashboard va hisobotlarni ko‘radi.
- Ma’lumot kiritmaydi va o‘zgartirmaydi.
- Foydalanuvchilarni boshqarmaydi.

### 3. `ttb`
- Faqat o‘z TTBsi va unga biriktirilgan quyi OP/OShPlarni ko‘radi.
- Ma’lumot kiritmaydi.

### 4. `shtb`
- Faqat o‘z SHTBsi va unga biriktirilgan quyi OP/OShPlarni ko‘radi.
- Ma’lumot kiritmaydi.

### 5. `institution`
- Mustaqil DPM yoki boshqa muassasa kabineti.
- Faqat o‘z muassasasini ko‘radi.
- Ruxsat berilgan ma’lumot kiritish shakllarini to‘ldiradi.

### 6. `op`
- Faqat o‘z OP kabinetini ko‘radi.
- Ma’lumot kirituvchi rol.

### 7. `oshp`
- Faqat o‘z OShP kabinetini ko‘radi.
- Ma’lumot kirituvchi rol.

## Muassasa ierarxiyasi

`institutions` jadvaliga `parent_id` qo‘shiladi.

Misol:

- Jondor TTB
  - 15-OP
  - 16-OP
  - 1-OShP
  - 2-OShP

TTB/SHTB foydalanuvchisi o‘z muassasasi va shu `parent_id` zanjiri ostidagi barcha quyi muassasalarni ko‘radi. OP/OShP yoki mustaqil muassasa faqat o‘z IDsi bilan cheklanadi.

## Foydalanuvchilar jadvali

Yangi `app_users` jadvali:

- `id`
- `username`
- `display_name`
- `password_hash`
- `role`
- `institution_id`
- `active`
- `blocked_at`
- `deleted_at`
- `must_change_password`
- `last_login_at`
- `failed_login_count`
- `created_by`
- `created_at`
- `updated_at`

Loginlar katta-kichik harfga bog‘liq bo‘lmaydi. Bir xil login qayta yaratilmaydi.

## Parol xavfsizligi

Parollar ochiq matn shaklida bazada saqlanmaydi. Node.js `crypto.scrypt` orqali salt bilan xeshlanadi.

Admin eski parolni ko‘ra olmaydi. Admin faqat yangi vaqtinchalik parol o‘rnatadi. `must_change_password=true` bo‘lsa foydalanuvchi keyingi bosqichda parolini almashtirishi talab qilinadi.

## Sessiya va bloklash

Mavjud HMAC sessiya cookie mexanizmi saqlanadi, lekin har bir himoyalangan so‘rovda sessiyadagi username bazadagi `app_users` bilan qayta tekshiriladi.

Natija:
- foydalanuvchi bloklansa, amaldagi sessiyasi ham keyingi so‘rovdan boshlab ishlamaydi;
- o‘chirilgan yoki `active=false` foydalanuvchi kira olmaydi;
- rol o‘zgarsa yangi rol darhol ishlaydi.

## API ruxsat siyosati

### Admin
Barcha APIlarga ruxsat.

### Rahbariyat
Faqat o‘qish (GET/HEAD). Butun viloyat ma’lumotlarini ko‘radi. POST/PUT/PATCH/DELETE taqiqlanadi.

### TTB/SHTB
Faqat scoped o‘qish endpointlari:
- `/api/session`
- `/api/institutions`
- `/api/nazorat/live`
- `/api/reports`

Natija o‘z ierarxiyasi bilan cheklanadi.

### OP/OShP/muassasa
Scoped o‘qish + faqat o‘z muassasasi uchun ma’lumot kiritish endpointlari.

## Jonli dashboardni filtrlash

`/api/nazorat/live` uchta manbani birlashtiradi:
- KPI
- Murojaatlar
- QR baholash

Admin va rahbariyatga to‘liq natija qaytariladi.

TTB/SHTB/OP/OShP/muassasa uchun natijalar `institution_id` bo‘yicha filtrlanadi. Agar tashqi manbada ID mos kelmasa, lokal reyestrdagi nom orqali xavfsiz fallback moslashtirish ishlatiladi. Faqat foydalanuvchi scope ichidagi muassasalar qaytariladi.

## Ma’lumot kiritish moduli

Yangi `institution_reports` jadvali:

- `id`
- `institution_id`
- `period`
- `section`
- `payload jsonb`
- `status`
- `created_by`
- `updated_by`
- `created_at`
- `updated_at`
- `submitted_at`

Bir muassasa uchun bir oy va bir bo‘lim kesimida bitta faol yozuv saqlanadi (`institution_id + period + section`).

OP/OShP/muassasa faqat o‘z yozuvini yaratadi yoki tahrirlaydi. TTB/SHTB faqat ko‘radi. Rahbariyat viloyat bo‘yicha ko‘radi. Admin barcha amallarni bajarishi mumkin.

## Admin panel

Yangi `/admin.html` sahifasi:

### Foydalanuvchilar
- login
- F.I.Sh./nomi
- rol
- biriktirilgan muassasa
- holati
- oxirgi kirish
- yaratish
- tahrirlash
- bloklash/blokdan chiqarish
- o‘chirish
- parolni tiklash

### Muassasa bog‘lanishi
- TTB/SHTB tanlash
- unga qarashli OP/OShPlarni biriktirish
- `parent_id`ni yangilash

### Audit
- kim
- qachon
- qaysi amalni bajargan
- qaysi foydalanuvchi yoki muassasaga taalluqli

## Frontend xatti-harakati

`/api/session` quyidagilarni qaytaradi:
- username
- displayName
- role
- roleLabel
- institution
- permissions

Frontend shunga qarab:
- admin uchun `Admin panel` tugmasini ko‘rsatadi;
- rahbariyat uchun ma’lumot kiritish elementlarini yashiradi;
- TTB/SHTB uchun faqat o‘z hududidagi muassasalarni ko‘rsatadi;
- OP/OShP uchun faqat o‘z kabinetini ko‘rsatadi;
- ruxsatsiz sahifa va APIga kirishda 403 ko‘rsatadi.

## Mavjud tizim bilan moslik

Mavjud `ADMIN_USERNAME` va `ADMIN_PASSWORD` birinchi migratsiyada bootstrap admin yaratish uchun ishlatiladi. Admin foydalanuvchisi bazada yaratilgandan keyin loginlar `app_users` orqali boshqariladi.

Mavjud KPI, QR va murojaat integratsiyalari saqlanadi. Yangi RBAC qatlam ular ustida ishlaydi.

## Audit talabi

Quyidagi amallar `audit_log`ga yoziladi:
- login muvaffaqiyatli/muvaffaqiyatsiz (maxfiy parolsiz)
- foydalanuvchi yaratish
- rol o‘zgartirish
- bloklash/blokdan chiqarish
- parol tiklash
- foydalanuvchini o‘chirish
- muassasa `parent_id` o‘zgarishi
- hisobot yaratish/tahrirlash/topshirish

## Xatolik va xavfsizlik qoidalari

- Login xatosida parol yoki foydalanuvchi mavjudligi oshkor qilinmaydi.
- Bloklangan foydalanuvchi API ishlata olmaydi.
- Scope tekshiruvi faqat frontendga ishonmaydi; server tomonda majburiy bajariladi.
- SQL so‘rovlar parametrli bo‘ladi.
- Parollar log yoki auditga yozilmaydi.
- Ruxsatsiz amal `403` bilan qaytariladi.

## Testlar

Unit testlar:
- parol hash/verify
- role permissions
- scope filtrlash
- username normalization

Integratsion tekshiruvlar:
- admin butun viloyatni ko‘radi
- leadership yozolmaydi
- TTB faqat o‘z OP/OShPlarini ko‘radi
- boshqa TTB ma’lumotini ko‘ra olmaydi
- OP/OShP faqat o‘z hisobotini yozadi
- bloklangan login ishlamaydi
- admin reset qilgan parol bilan kirish ishlaydi

## Implementatsiya chegarasi

Birinchi bosqichda klinik/shaxsiy bemor ma’lumoti kiritilmaydi. Tizim muassasa boshqaruv ko‘rsatkichlari va nazorat hisobotlariga mo‘ljallangan.

Mavjud `buxoro-ssb-dashboard.up.railway.app` production servisi ishini to‘xtatmaslik uchun implementatsiya alohida `feature/rbac-institution-access` branchida tayyorlanadi. Testlardan o‘tgach production branchga qo‘shiladi va Railway deploy holati tekshiriladi.
