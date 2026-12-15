# GrandFit — мобильное приложение (Flutter / Dart)

Нативная оболочка над https://grandfit.unity.tj: все разделы и роли сайта работают в приложении
и обновляются вместе с сайтом, без перевыпуска APK.

Что добавляет приложение поверх браузера: иконка и заставка, полный экран, аппаратная кнопка «Назад»,
обновление потягиванием вниз, экран «нет интернета», открытие телефона / почты / WhatsApp / Telegram
в их приложениях. Сайт узнаёт приложение по `GrandFitApp` в User-Agent и прячет кнопки «Установить».

## Сборка

APK собирается автоматически в GitHub Actions (`.github/workflows/android.yml`) при каждом изменении
папки `mobile/` и публикуется в Releases как `GrandFit.apk`. Кнопка «Скачать для Android» на сайте
ведёт на `/download/android` → последний релиз.

Подпись релиза — секреты репозитория `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`. Без них APK подписывается временным ключом (устанавливается, но обновление
поверх старой версии потребует её удаления).

Локально (нужны Flutter SDK и Android SDK):

```bash
cd mobile
flutter create --org tj.unity.grandfit --project-name grandfit --platforms android,ios .
flutter pub get
dart run flutter_launcher_icons
dart run flutter_native_splash:create
flutter run
```

## iPhone

На iPhone приложение ставится через Safari: «Поделиться» → «На экран Домой» (PWA сайта).
Сборка iOS из этой папки возможна на Mac с Xcode и аккаунтом Apple Developer.
