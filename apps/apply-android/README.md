# Atlant Apply: Android ilovasi

Saytni telefondagi Chrome yordamida to‘liq ekranda ochadi (Trusted Web Activity).
Ekranlar, ma'lumotlar va yangilanishlar saytdan keladi, shuning uchun bu ilovani
qayta yig‘ish deyarli kerak bo‘lmaydi. Ilova saytga qo‘shadigan narsalar: telefon
ekranidagi belgi, o‘z nomi bilan keladigan bildirishnomalar, belgini bosib turganda
chiqadigan uchta tezkor havola va boshqa ilovalardagi «Ulashish» tugmasi orqali
hujjat yuborish.

- Tayyor fayl: `setup/Atlant-Apply-Android.apk` (imzolangan). «Apply setup files» ish
  jarayoni uni Windows va macOS o‘rnatuvchilari bilan birga `apply-setup` reliziga qo‘yadi.
- Sayt bu ilovani `/.well-known/assetlinks.json` orqali tasdiqlaydi
  (`apps/applyfuture/public/.well-known/assetlinks.json`). Imzo kaliti o‘zgarsa, u yerdagi
  barmoq izini ham yangilash kerak, aks holda ilovada manzil qatori ko‘rinadi.
- Sayt manzili o‘zgarsa: `app/src/main/res/values/strings.xml` va `res/xml/shortcuts.xml`.

## Qayta yig‘ish

Imzo kaliti repozitoriyda **yo‘q**, u egasida saqlanadi. Yangi versiya aynan shu kalit
bilan imzolanishi shart, bo‘lmasa telefon yangilanishni qabul qilmaydi.

```bash
export ANDROID_HOME=/path/to/android-sdk   # platforms;android-36, build-tools;36.0.0
gradle assembleRelease -Papply.keystore=/path/apply.keystore -Papply.password=...
cp app/build/outputs/apk/release/app-release.apk setup/Atlant-Apply-Android.apk
```

Yangi versiyada `app/build.gradle` dagi `versionCode` ni bittaga oshiring.
