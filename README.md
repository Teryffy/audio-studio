<div align="center">

<img src="src/assets/brand.svg" alt="Pulse+ Logo" width="84" height="84" />

# Pulse+

**Профессиональная Web Audio API + AudioWorklet DSP-студия и нативное управление AirPods Pro 3 прямо в браузере**

![Version](https://img.shields.io/badge/Version-2.2.0-30d158?style=flat-square)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-0a84ff?style=flat-square)
![Web Audio API](https://img.shields.io/badge/DSP-Web_Audio_%2B_AudioWorklet-6366f1?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0_Strict-3178c6?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logoColor=000)
![Native Messaging](https://img.shields.io/badge/AirPods_Pro_3-Native_Messaging-000000?style=flat-square)

</div>

---

**Pulse+** — это полноценный браузерный аудиопроцессор реального времени для **Brave, Chrome, Edge, Opera и Vivaldi**, вдохновлённый инструментами уровня _Equalizer APO_, _Peace_, _SteelSeries Sonar_ и _Logic Pro_, выполненный в эстетике **macOS Tahoe (Liquid Glass)**.

Захват звука выполняется через `chrome.tabCapture` + Offscreen Document, поэтому обработка работает на **любых сайтах** — включая потоковые сервисы с CORS и DRM (**YouTube, Spotify, SoundCloud, Twitch, Netflix, Kick**). Для управления аппаратными режимами **AirPods Pro 3** используется безопасный **Native Messaging host** (`com.audiostudio.airpods`).

## Содержание

- [DSP-модули и возможности](#dsp-модули-и-возможности)
- [Быстрая панель (Popup)](#быстрая-панель-popup)
- [Управление AirPods Pro 3 (macOS и Windows)](#управление-airpods-pro-3-macos-и-windows)
  - [Установка на macOS (Brave / Chrome)](#установка-на-macos-brave--chrome)
  - [Установка на Windows (Brave / Chrome)](#установка-на-windows-brave--chrome)
  - [Удаление Native Messaging хоста](#удаление-native-messaging-хоста)
  - [Чек-лист ручной проверки](#чек-лист-ручной-проверки)
- [Схема обработки сигнала](#схема-обработки-сигнала)
- [Совместимость с «Ears: Bass Boost, EQ Any Audio!»](#совместимость-с-ears-bass-boost-eq-any-audio)
- [Быстрая установка и запуск расширения](#быстрая-установка-и-запуск-расширения)
- [Горячие клавиши](#горячие-клавиши)
- [Архитектура проекта](#архитектура-проекта)
- [Скрипты разработки](#скрипты-разработки)
- [Ограничения Manifest V3, Web Audio API и CLI](#ограничения-manifest-v3-web-audio-api-и-cli)

---

## DSP-модули и возможности

| Модуль                                 | Параметры и особенности                                                                                                                                                                                                                                                                                                                   |
| :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Parametric Equalizer (до 32 полос)** | 8 типов фильтров: `Low Shelf`, `High Shelf`, `Bell`, `Notch`, `Low Pass`, `High Pass`, `Band Pass`, `Peaking`. Интерактивный 60 FPS график с точной цифровой АЧХ (формулы RBJ biquad), перетаскивание точек (`Hz` / `dB`), колесо мыши для `Q`, двойной клик для добавления полосы, ПКМ для удаления, `Solo` и `Bypass` на каждую полосу. |
| **Dynamics Compressor**                | `Threshold`, `Ratio`, `Attack`, `Release`, `Knee`, `Makeup Gain`, параллельное смешивание **`Dry / Wet`** и живая кривая компрессии. 6 готовых пресетов: **Streaming, Music, Movies, Voice, Night, Gaming**.                                                                                                                              |
| **Brickwall Limiter**                  | Реальный **5 мс Lookahead Brickwall Limiter** внутри `AudioWorkletProcessor` с настраиваемым `Ceiling` (`-6 .. -0.1 dBFS`) и `Release` — исключает цифровой клиппинг даже при экстремальном Bass Boost.                                                                                                                                   |
| **Bass Processor**                     | Отдельный блок низких частот: **Bass** (`92 Hz`), **Sub Bass** (`46 Hz`), **Warmth** (мягкая ламповая гармоническая сатурация в AudioWorklet) и **Punch** (`150 Hz`).                                                                                                                                                                     |
| **Voice Enhancer**                     | **Voice Presence**, **Dialogue Boost**, **Noise Reduction** (soft downward expander в AudioWorklet), **Air** (`11 kHz`) и **Clarity**.                                                                                                                                                                                                    |
| **Stereo Width (Mid / Side)**          | Режимы **Mono**, **Normal**, **Wide**, **Ultra Wide** + плавный слайдер `0–200%` в AudioWorklet с сохранением фазовой моно-когерентности баса `< 140 Hz`.                                                                                                                                                                                 |
| **Loudness Normalization**             | Автоматическое выравнивание воспринимаемой громкости в реальном времени к целевому уровню **LUFS** (`-24 .. -9 LUFS`).                                                                                                                                                                                                                    |
| **Headphone AutoEQ (Harman)**          | Готовые параметрические профили коррекции АЧХ для 12 популярных моделей наушников (**AirPods Pro 2 / 1 / 3 / 4 / Max, EarPods, Sony WH-1000XM5/XM4, Sennheiser HD 650, Beyerdynamic DT 770/990, HyperX Cloud II, ATH-M50x**) — работают отдельным слоем поверх вашего EQ.                                                                 |
| **Виртуальный 3D-звук (HRTF)**         | Объёмная сцена вне головы через `PannerNode (HRTF)` + тыловой surround (L−R) + Bauer crossfeed (ITD и тень головы). 4 режима (**Мониторы, Кино 5.1, Игры 3D, Crossfeed**) и настройки глубины, угла колонок (`±15–90°`), дистанции (`0.6–3.0 м`) и crossfeed.                                                                             |
| **3D-пространство (Convolver Reverb)** | 5 пространств (**Комната, Студия, Plate, Зал, Концерт**) + студийные фильтры мокрого сигнала: **Low-Cut** (`20–1000 Hz`, срезает гулкий бас в хвосте), **High-Cut / Damping** (`1.5–20 kHz`), **Pre-Delay** (`0–120 мс`), **Decay** (`0.3–5.0 с`) и **Wet** (`0–100%`).                                                                   |
| **AirPods Pro 3 (Native Control)**     | Реальное переключение режимов наушников (**Выкл. / Прозрачность / Адаптивность / Шумоподавление**) и **Распознавания разговора** через Native Messaging host (`com.audiostudio.airpods`) поверх `pods-control` (macOS) и `librepods-ctl` (Windows).                                                                                       |
| **Микшер вкладок (0–300%)**            | В Popup видны все вкладки со звуком: отдельный ползунок громкости `0–300%`, кнопка Mute и быстрое переключение активной вкладки.                                                                                                                                                                                                          |
| **A/B-сравнение и Баланс L/R**         | Мгновенное переключение между слотами **A** и **B** (`A→B` копирование) + точный стерео-баланс левого/правого канала (`StereoPannerNode`).                                                                                                                                                                                                |
| **Pitch & Tempo и Lip-Sync Delay**     | Сдвиг тональности в реальном времени (`-12 .. +12` полутонов в AudioWorklet), скорость медиа (`0.5×–2.0×`) и задержка синхронизации звука `0–500 мс` для Bluetooth/стримов.                                                                                                                                                               |
| **Авто-ночной режим и Запись (REC)**   | Автоматическое включение **Night Mode + Limiter** по расписанию (через `chrome.alarms`) и запись обработанного звука вкладки в файл `.webm` (Opus 192 kbps) в 1 клик.                                                                                                                                                                     |
| **Визуализация 60 FPS**                | **FFT Spectrum Analyzer** (на фоне EQ и отдельным модулем), **Oscilloscope (Waveform)**, стерео-пикметры `OUT L / R`, индикатор `Gain Reduction` и оценка `LUFS`.                                                                                                                                                                         |

---

## Быстрая панель (Popup)

Во всплывающей панели при клике по иконке **Pulse+** доступны:

- **Мини-эквалайзер + живой FFT:** отображает полную кривую **всех полос (до 32)** и позволяет перетаскивать **3–5 опорных точек** (двойной клик сбрасывает точку в `0 dB`).
- **Карточка AirPods Pro 3:** управление шумом (`Выкл.`, `Прозрачность`, `Адаптивность`, `Шумоподавление`), `Распознавание разговора` (`Выкл.` / `Вкл.`), кнопка обновления статуса и раздельные диагностики («Нет хоста», «Нет CLI», «AirPods не подключены»).
- **Быстрые пресеты:** `Hot`, `Stable`, `Flat`, `Bass`, `Vocal` + A/B-сравнение + AutoEQ.
- **Микшер вкладок, Compressor (5 пресетов), Stereo Width, Bass Boost, Voice Clarity, Limiter.**
- **3D-комнаты (Wet, Low-Cut, High-Cut, Pre-Delay, Decay), Pitch/Tempo, Delay, Баланс L/R и запись `REC`.**
- **Сохранение и файлы:** «Сохранить», «В файл» (`.json`) и «Из файла» (бэкап или пресеты Ears).

---

## Управление AirPods Pro 3 (macOS и Windows)

Архитектура:

```text
Popup (React) → Service Worker → chrome.runtime.sendNativeMessage('com.audiostudio.airpods')
  → Node.js Native Host (4 байта UInt32LE + UTF-8 JSON, execFile с абсолютными путями, белый список команд)
  → CLI (macOS: pods-control | Windows: librepods-ctl.exe)
```

Расширение **не** использует Web Bluetooth, не ставит и не модифицирует драйверы и не меняет настройки Secure Boot.

### Установка на macOS (Brave / Chrome)

1. Установите `pods-control` (требуются Command Line Tools: `xcode-select --install`):
   ```bash
   brew install raulgg/tap/pods-control
   ```
2. Загрузите собранное расширение `dist/` в Brave (`brave://extensions`) или Chrome (`chrome://extensions`) и скопируйте **ID расширения** (32 символа, например `abcdefghijklmnopabcdefghijklmnop`). Его также можно скопировать прямо из карточки AirPods в Popup.
3. Запустите скрипт установки native-хоста (устанавливает обёртку с абсолютным путём к `node` и манифесты для **Brave** и **Chrome**):
   ```bash
   cd audio-studio/native-host/scripts
   ./install-macos.sh --extension-id <ВАШ_32_СИМВОЛЬНЫЙ_ID>
   ```
   - Чтобы установить только для одного браузера: добавьте `--browser brave` или `--browser chrome`.
   - Пути манифестов на macOS:
     - Brave: `~/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts/com.audiostudio.airpods.json`
     - Chrome: `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.audiostudio.airpods.json`
4. Подключите AirPods Pro 3 по Bluetooth (для `Распознавания разговора` выберите AirPods как устройство вывода звука macOS).

### Установка на Windows (Brave / Chrome)

1. Установите и запустите **LibrePods для Windows** из [`github.com/raab-ing/librepods-windows`](https://github.com/raab-ing/librepods-windows) (приложение должно работать в системном трее; рядом с ним устанавливается `%LOCALAPPDATA%\LibrePods\librepods-ctl.exe`).
   - _Драйвер KMDF и параметры Secure Boot настраиваются пользователем отдельно по инструкции самого LibrePods — наши скрипты их не трогают._
2. Загрузите `dist/` в Brave (`brave://extensions`) или Chrome (`chrome://extensions`) и скопируйте **ID расширения**.
3. В PowerShell (права администратора **не требуются** — запись идёт в `HKCU`) выполните:
   ```powershell
   cd audio-studio\native-host\scripts
   powershell -ExecutionPolicy Bypass -File .\install-windows.ps1 -ExtensionId <ВАШ_32_СИМВОЛЬНЫЙ_ID>
   ```
   - Для одного браузера: `-Browser brave` или `-Browser chrome`.
   - Если `librepods-ctl.exe` лежит в нестандартной папке: `-CliPath "C:\Path\To\librepods-ctl.exe"`.
   - Создаются `.bat`-обёртка, UTF-8 (без BOM) манифест в `%LOCALAPPDATA%\PulsePlus\AirPodsHost\` и ключи реестра:
     - Brave: `HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\com.audiostudio.airpods`
     - Chrome: `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.audiostudio.airpods`

> **Важное ограничение Windows (`librepods-ctl`):** по исходникам `raab-ing/librepods-windows` (`windows/shared/librepods-ctl.cpp` и `windows/main.cpp`) утилита `librepods-ctl.exe` отправляет команду в именованный канал `librepods_server` в одну сторону и ничего не читает в ответ, а официальной команды для «Распознавания разговора» в CLI нет (только `noise:off`, `noise:transparency`, `noise:adaptive`, `noise:anc`). Поэтому на Windows Pulse+ честно оставляет статус непрочитанным (не подсвечивает фейковый активный режим) и держит кнопки «Распознавание разговора» неактивными.

### Удаление Native Messaging хоста

- **macOS:**
  ```bash
  ./native-host/scripts/uninstall-macos.sh
  ```
- **Windows (PowerShell):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\native-host\scripts\uninstall-windows.ps1
  ```

### Чек-лист ручной проверки

1. **Без установленного хоста:** откройте Popup → карточка AirPods показывает бейдж **«Нет хоста»**, сообщение с ID расширения и кнопкой копирования, все кнопки режимов неактивны.
2. **С хостом, но без CLI:** установите хост без `pods-control` / `librepods-ctl.exe` → карточка показывает **«Нет CLI»** и подсказку по установке.
3. **С хостом и CLI, наушники отключены (macOS):** карточка показывает **«Не подключены»**, кнопки неактивны.
4. **Подключённые AirPods Pro 3 (macOS):**
   - Откройте Popup → отображается имя наушников, подсвечен реальный текущий режим и состояние «Распознавания разговора».
   - Если в настройках macOS отключено «Разрешить режим Выкл.», кнопка **Выкл.** неактивна.
   - Нажмите **Шумоподавление** → **Прозрачность** → **Адаптивность** → после каждого клика режим меняется в наушниках и перечитывается обратно.
   - Переключите **Распознавание разговора** (`Вкл.` / `Выкл.`) → состояние обновляется по факту чтения с наушников.
5. **Windows + запущенный LibrePods:** нажмите **Шумоподавление** / **Прозрачность** / **Адаптивность** / **Выкл.** → режим меняется в наушниках (видно в трее LibrePods), «Распознавание разговора» неактивно. Если закрыть LibrePods — появляется сообщение, что приложение не запущено.

---

## Схема обработки сигнала

```mermaid
flowchart LR
  SRC["Tab Audio Stream\n(chrome.tabCapture)"] --> PRE["Preamp Gain"]
  SRC -. "Click-free Bypass" .-> SUM["Master Sum"]
  PRE --> AUTOEQ["AutoEQ Headphone Correction"]
  AUTOEQ --> VOICE["Voice Enhancer\nHPF · Dialogue · Presence · Clarity · Air"]
  VOICE --> BASS["Bass Processor\nSub · Bass · Punch"]
  BASS --> EQ["Parametric EQ\n1..32 Biquad Filters"]
  EQ --> COMP["Parallel Compressor\nDynamics + Makeup + Dry/Wet"]
  COMP --> SPATIAL["Virtual 3D Spatial Audio\nHRTF Speakers + Rear Surround + Crossfeed"]
  SPATIAL --> AW["AudioWorkletProcessor\nNR · Pitch Shifter · Warmth · M/S Stereo · Loudness · 5ms Brickwall Limiter"]
  AW --> REV["3D Reverb\nPre-Delay → Low-Cut HPF → High-Cut LPF → Convolver"]
  REV --> DLY["Lip-Sync Delay + L/R Balance + Output + Tab Volume (0–300%)"]
  DLY --> SUM
  SUM --> ANA["AnalyserNode\n60 FPS FFT + Oscilloscope"]
  SUM --> REC["MediaRecorder (REC .webm)"]
  SUM --> DEST["AudioContext.destination"]
```

---

## Совместимость с «Ears: Bass Boost, EQ Any Audio!»

Pulse+ поддерживает двусторонний обмен пресетами с расширением **Ears: Bass Boost, EQ Any Audio!**:

- **Прямой импорт** — через «Из файла» в Popup или в разделе **Пресеты, Ears, Сайты и Бэкап → Импорт (Studio / Ears JSON)**.
- **Обратный экспорт** — кнопка **Экспорт в Ears** сохраняет пресет в формат `{ frequencies, gains, qs }`.

---

## Быстрая установка и запуск расширения

### Требования

- **Node.js >= 20.19** и **npm**
- Chromium-браузер версии **123+**: Brave, Google Chrome, Microsoft Edge, Opera, Vivaldi

### Сборка и загрузка

```bash
git clone https://github.com/Teryffy/audio-studio.git
cd audio-studio
npm install
npm test
npm run build
```

1. Откройте `brave://extensions` (или `chrome://extensions`).
2. Включите **Режим разработчика (Developer mode)**.
3. Нажмите **Загрузить распакованное (Load unpacked)** и выберите папку `dist/`.
4. Перезагрузите расширение (`↻`) после пересборки.

---

## Горячие клавиши

| Действие                                             | Сочетание по умолчанию                      |
| :--------------------------------------------------- | :------------------------------------------ |
| Включить / выключить DSP (Bypass) на текущей вкладке | `Alt + Shift + E`                           |
| Следующий пресет                                     | `Alt + Shift + .`                           |
| Предыдущий пресет                                    | `Alt + Shift + ,`                           |
| Отменить / Повторить в студии                        | `Ctrl / Cmd + Z` · `Ctrl / Cmd + Shift + Z` |

---

## Архитектура проекта

```text
native-host/
  src/
    host.mjs                   # Точка входа Native Messaging (stdin/stdout 4-byte framing, логи в stderr)
    framing.mjs                # Кодер/декодер 4-байтового UInt32LE + UTF-8 JSON
    protocol.mjs               # Белый список команд и формат ответов
    execCli.mjs                # Безопасный execFile с абсолютными путями и таймаутом
    macos.mjs                  # Адаптер pods-control (--json, перечитывание состояния)
    windows.mjs                # Адаптер librepods-ctl.exe (noise:*, честный отказ от неподдерживаемого)
    dispatcher.mjs             # Маршрутизатор запросов по ОС
  scripts/
    install-macos.sh           # Установка обёртки и манифеста для Brave/Chrome на macOS
    uninstall-macos.sh         # Удаление на macOS
    install-windows.ps1        # Установка .bat, манифеста и ключей HKCU для Brave/Chrome на Windows
    uninstall-windows.ps1      # Удаление на Windows
  tests/
    host.test.mjs              # Автотесты фрейминга, безопасности и хоста с фейковыми CLI
public/
  manifest.json                # Manifest V3 (tabCapture, offscreen, nativeMessaging, commands)
  icons/                       # PNG-иконки 16, 32, 48, 128 px
  worklets/dsp-processor.js    # AudioWorkletProcessor (Limiter, Stereo M/S, Warmth, Loudness, NR, Pitch)
src/
  audio-engine/                # AudioStudioGraph, Reverb IR (Low-Cut/High-Cut/Pre-Delay/Decay)
  background/                  # Service Worker, tabCapture, airpodsNative.ts, микшер, расписание, REC
  components/                  # EqCanvas, PopupEqCanvas, VisualizerCanvas, AirPodsCard, SpaceAndToolsPanel, ...
  dsp/                         # Типы DSP, biquadMath, AutoEQ, пресеты, earsCompat
  hooks/                       # useAudioStudio, useAirPods, useUndoRedo
  offscreen/                   # Offscreen Document хост Web Audio и 60 FPS стриминга
  options/                     # Полноэкранная DSP-станция Pulse+
  popup/                       # Быстрый Liquid Glass Popup
  services/                    # messages, airpodsTypes, siteMatcher
  storage/                     # chrome.storage.sync + local fallback + экспорт/импорт бэкапа
```

---

## Скрипты разработки

```bash
npm test              # Автотесты Native Messaging хоста с поддельными CLI (node --test)
npm run build         # TypeScript check + сборка pages, background и content в dist/
npm run typecheck     # Строгая проверка типов (strict: true)
npm run lint          # ESLint 10 (strictTypeChecked + react-hooks + native-host)
npm run format        # Форматирование Prettier
npm run format:check  # Проверка форматирования
npm run zip           # Сборка архива release/pulse-plus-<version>.zip
```

---

## Ограничения Manifest V3, Web Audio API и CLI

- **Обязательный user gesture для захвата вкладки:** Chromium не позволяет молча перехватывать звук фоновых вкладок без действия пользователя (иконка **Pulse+** или `Alt + Shift + E`).
- **Lookahead-задержка лимитера:** 5 мс lookahead-буфер предотвращает клиппинг.
- **macOS `pods-control`:** опирается на приватные API macOS; для «Распознавания разговора» AirPods должны быть выбраны как устройство вывода звука macOS.
- **Windows `librepods-ctl`:** требует запущенного приложения LibrePods (и установленного пользователем KMDF-драйвера); CLI не умеет возвращать статус и не имеет официальной команды для «Распознавания разговора».
