# Сборка IPA для iPhone — пошагово

Репозиторий уже готов: `main`, один коммит, 232 файла, workflow `.github/workflows/iphone.yml` внутри.
Всё остальное делается в браузере, без macOS.

---

## 1. Создать репозиторий на GitHub

1. Открой https://github.com/new
2. Repository name: `veyra-iphone`
3. Visibility: **Private**
4. **Не** ставь галочки «Add a README», «Add .gitignore», «Choose a license» — репозиторий должен быть пустым.
5. Create repository

## 2. Запушить исходники

В PowerShell, из папки проекта:

```powershell
cd C:\Users\S0lrka\Downloads\veyra-src
git remote add origin https://github.com/ТВОЙ_НИК/veyra-iphone.git
git push -u origin main
```

При первом push Git попросит авторизацию. Пароль от аккаунта **не подойдёт** —
нужен Personal Access Token:

- https://github.com/settings/tokens → **Generate new token (classic)**
- Scope: `repo`
- Срок: 30 дней
- В окне Git Credential Manager: Username — ник, Password — сам токен

Либо, если установлен GitHub Desktop / gh CLI — просто выбери «Add existing repository».

## 3. Запустить сборку

1. Открой свой репозиторий на GitHub → вкладка **Actions**
2. Слева выбери **iPhone**
3. Справа кнопка **Run workflow** → ветка `main` → **Run workflow**
4. Сборка идёт ~10–15 минут (лимит workflow — 70 минут)

## 4. Скачать IPA

1. Дождись зелёной галочки
2. Внизу страницы сборки — блок **Artifacts**
3. Скачай **Veyra-iPhone-unsigned.zip**
4. Распакуй → внутри `Veyra-iPhone-unsigned.ipa`

Артефакт хранится 7 дней, потом удаляется.

## 5. Установить на iPhone через Sideloadly

1. Скачай Sideloadly: https://sideloadly.io
2. Подключи iPhone кабелем, разблокируй, нажми «Доверять этому компьютеру»
3. Перетащи `Veyra-iPhone-unsigned.ipa` в окно Sideloadly
4. Введи свой Apple ID в поле Apple account
5. Нажми **Start**

На iPhone после установки:
**Настройки → Основные → VPN и управление устройством → Доверять разработчику**

Приложение работает на iOS 16.4+.

---

## Важные ограничения

- **Бесплатный Apple ID** = подпись живёт **7 дней**, потом приложение перестанет
  запускаться и его нужно переподписать тем же Apple ID. Платный Developer
  Program ($99/год) даёт 1 год.
- Команды продления подписи внутри Veyra нет — только через Sideloadly заново.
- Чтобы не потерять данные между переподписями — используй **тот же Apple ID**
  и тот же Bundle ID (`app.veyra.mobile` уже задан).
- Sideloadly также требует установленный **iTunes** (или Apple Devices) для драйверов.
- В бесплатном тарифе GitHub Actions минуты macOS расходуются с множителем ×10
  (то есть ~10 минут сборки ≈ 100 минут квоты). Приватный репозиторий = 2000
  минут/месяц бесплатно — на две-три сборки хватит.

## Если сборка упала

Сборка Xcode на реальном iPhone авторами ещё не проверялась (так написано в
`IPHONE.md`), поэтому первый запуск вполне может выдать ошибку. Пришли мне лог
упавшего шага — разберу и поправлю конфиги (`src-tauri/tauri.ios.conf.json`,
`Info.ios.plist`, `ios/audio.m`, `Cargo.toml` под target iOS).

## Что проверено локально

- `npm ci` — 107 пакетов, ок
- `npm run build` — TypeScript-проверка + vite, 2246 модулей, сборка успешна
  (то есть JS/TS-часть корректна и CI на ней не споткнётся)
