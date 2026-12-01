# Омбор — Android

Телефон учун дастур. У Омбор сайтини телефондаги Chrome ёрдамида тўлиқ
экранда очади (Trusted Web Activity). Экранлар, маълумотлар ва янгиланишлар
сайтдан келади, шунинг учун бу дастурни қайта йиғиш деярли керак бўлмайди.

- Тайёр файл: `release/Ombor-Android.apk` (имзоланган). «Ombor setup files»
  иш жараёни уни Windows ва macOS ўрнатувчилари билан бирга `ombor-setup`
  релизига қўяди.
- Сайт бу дастурни `/.well-known/assetlinks.json` орқали тасдиқлайди
  (`apps/ombor/public/.well-known/assetlinks.json`). Имзо калити ўзгарса, у
  ердаги бармоқ изини ҳам янгилаш керак, акс ҳолда манзил қатори кўринади.

## Қайта йиғиш

Имзо калити репозиторийда **йўқ** — у эгасида сақланади. Янги версия айнан
шу калит билан имзоланиши шарт, бўлмаса телефон янгиланишни қабул қилмайди.

```bash
export ANDROID_HOME=/path/to/android-sdk   # platforms;android-35, build-tools;35.0.0
gradle assembleRelease -Pombor.keystore=/path/ombor.keystore -Pombor.password=...
cp app/build/outputs/apk/release/app-release.apk release/Ombor-Android.apk
```

Янги версияда `app/build.gradle` даги `versionCode` ни биттага оширинг.
