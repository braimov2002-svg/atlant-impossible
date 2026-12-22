# ApplyFuture: iPhone va Android ilovasi

Ekranlar saytnikining o‘zi (`apps/applyfuture`), lekin ular ilovaning ichida turadi: ilova internet sekin bo‘lsa ham darrov
ochiladi, ma'lumotni esa o‘sha bitta serverdan oladi. Shuning uchun hisob, hujjatlar va arizalar telefonda, Windows’da va
brauzerda bir xil. Telefonning o‘zidan ishlatiladigan narsalar ([Capacitor](https://capacitorjs.com) 9 va ikkita kichik modul):

| Nima | Android | iPhone |
| --- | --- | --- |
| Hisob kaliti telefonning himoyalangan xotirasida | Keystore | Keychain |
| Hujjat telefonning o‘z dasturida ochiladi, xohlagan papkaga saqlanadi | bor | bor |
| Kamera bilan hujjat olish | bor | bor |
| Google bilan kirish telefon brauzerida, keyin ilovaga qaytadi | bor | bor |
| «Orqaga» tugmasi yoki barmoq harakati | bor | bor |
| Boshqa ilovadan «Ulashish» orqali hujjat yuborish | bor | hali yo‘q |
| Xatlardagi sayt havolasi ilovada ochiladi | bor | Apple hisobi ochilgach |
| Push-xabar | 3-bosqichda | 3-bosqichda |

## Papkalar

- `src/bridge.ts`: ekranlarni telefon bilan bog‘laydi (`apps/applyfuture/src/client/phone.ts` nimani so‘rasa, shuni beradi).
- `scripts/www.mjs`: tayyor saytni ilova ichiga joylaydi.
- `android/`, `ios/`: ikki loyiha. O‘zimiz yozganlari: `PhonePlugin`, `Safe`, belgilar va ruxsatlar.
- `test/phone.mjs`: ilovani emulyatorda odamdek ishlatib ko‘radi. GitHub’da «ApplyFuture on phones» nomi bilan o‘zi ishlaydi,
  ekran suratlari o‘sha yerda qoladi.
- `setup/ApplyFuture-Android.apk`: sinov uchun tayyor, imzolangan fayl. Saytdagi `/install` sahifasi shuni beradi.

## Android faylini qayta yig‘ish

Kerak: Node 24, Java 21, Android SDK (`platforms;android-37.0`, `build-tools;36.0.0`). Repozitoriy papkasida:

```bash
npm install
npm run build -w @applyfuture/app
npm run sync -w @applyfuture/mobile
cd apps/applyfuture-mobile/android
./gradlew assembleRelease -Papply.keystore=/path/apply.keystore -Papply.password=...
cp app/build/outputs/apk/release/app-release.apk ../setup/ApplyFuture-Android.apk
```

Windows’da oxirgi ikki qator: `gradlew.bat assembleRelease ...` va `copy app\build\outputs\apk\release\app-release.apk ..\setup\ApplyFuture-Android.apk`.
Google Play uchun `assembleRelease` o‘rniga `bundleRelease`: fayl `app/build/outputs/bundle/release` ichida, `.aab` bo‘lib chiqadi.

Imzo kaliti repozitoriyda **yo‘q**, u egasida saqlanadi. Yangi versiya aynan shu kalit bilan imzolanishi shart, bo‘lmasa telefon
yangilanishni qabul qilmaydi. Kalitning barmoq izi saytda ham turadi: `apps/applyfuture/public/.well-known/assetlinks.json`.

## iPhone

Faqat Mac’da, Xcode 27 bilan: `npm run sync -w @applyfuture/mobile`, keyin `apps/applyfuture-mobile/ios/App/App.xcodeproj` ni oching.
Simulyatorda hisobsiz ishlaydi. Haqiqiy iPhone’ga yoki App Store’ga qo‘yish uchun Apple Developer hisobi kerak (yiliga 99 dollar).

## Yangi versiya

Raqam uch joyda bir xil bo‘lishi shart, testlar buni tekshiradi: shu papkadagi `package.json`, iPhone loyihasi
(`MARKETING_VERSION`) va `apps/applyfuture/src/shared/limits.ts` dagi `PHONE_APP.newest`. Ilova serverdan yangisi chiqqanini biladi;
`PHONE_APP.oldest` dan eski ilova esa yangilashni so‘raydi va boshqa ishlamaydi.
