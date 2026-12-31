<div align="center">

<img src="src/assets/brand.svg" alt="Pulse+ Logo" width="84" height="84" />

# Pulse+

**Профессиональная Web Audio API + AudioWorklet DSP-студия прямо в браузере**

![Version](https://img.shields.io/badge/Version-2.0.0-30d158?style=flat-square)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-0a84ff?style=flat-square)
![Web Audio API](https://img.shields.io/badge/DSP-Web_Audio_%2B_AudioWorklet-6366f1?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0_Strict-3178c6?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logoColor=000)
![Ears Compatible](https://img.shields.io/badge/Ears_EQ-JSON_Compatible-30d158?style=flat-square)

</div>

---

**Pulse+** — это полноценный браузерный аудиопроцессор реального времени для **Brave, Chrome, Edge, Opera и Vivaldi**, вдохновлённый инструментами уровня _Equalizer APO_, _Peace_, _SteelSeries Sonar_ и _Logic Pro_, выполненный в эстетике **macOS Tahoe (Liquid Glass)**.

Захват звука выполняется через `chrome.tabCapture` + Offscreen Document, поэтому обработка работает на **любых сайтах** — включая потоковые сервисы с CORS и DRM (**YouTube, Spotify, SoundCloud, Twitch, Netflix, Kick**).

## Содержание

- [DSP-модули и возможности](#dsp-модули-и-возможности)
- [Быстрая панель (Popup)](#быстрая-панель-popup)
- [Схема обработки сигнала](#схема-обработки-сигнала)
- [Совместимость с «Ears: Bass Boost, EQ Any Audio!»](#совместимость-с-ears-bass-boost-eq-any-audio)
- [Быстрая установка и запуск](#быстрая-установка-и-запуск)
- [Горячие клавиши](#горячие-клавиши)
- [Архитектура проекта](#архитектура-проекта)
- [Скрипты разработки](#скрипты-разработки)
- [Ограничения Manifest V3, Web Audio API и AirPods](#ограничения-manifest-v3-web-audio-api-и-airpods)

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
| **Микшер вкладок (0–300%)**            | В Popup видны все вкладки со звуком: отдельный ползунок громкости `0–300%`, кнопка Mute и быстрое переключение активной вкладки.                                                                                                                                                                                                          |
| **A/B-сравнение и Баланс L/R**         | Мгновенное переключение между слотами **A** и **B** (`A→B` копирование) + точный стерео-баланс левого/правого канала (`StereoPannerNode`).                                                                                                                                                                                                |
| **3D-комнаты (Convolver Reverb)**      | Свёрточная реверберация с 4 акустическими пространствами (**Комната, Студия, Зал, Концерт**) и регулировкой `Wet`.                                                                                                                                                                                                                        |
| **Pitch & Tempo и Lip-Sync Delay**     | Сдвиг тональности в реальном времени (`-12 .. +12` полутонов в AudioWorklet), скорость медиа (`0.5×–2.0×`) и задержка синхронизации звука `0–500 мс` для Bluetooth/стримов.                                                                                                                                                               |
| **Авто-ночной режим и Запись (REC)**   | Автоматическое включение **Night Mode + Limiter** по расписанию (через `chrome.alarms`) и запись обработанного звука вкладки в файл `.webm` (Opus 192 kbps) в 1 клик.                                                                                                                                                                     |
| **AirPods DSP**                        | Определение подключённых AirPods, профили **Управление шумом** (`Выкл.`, `Прозрачность`, `Адаптивность`, `Шумоподавление`) и **Распознавание разговора** (`Выкл.` / `Вкл.` — плавное автоприглушение звука вкладки на −15 dB при вашей речи через микрофон).                                                                              |
| **Визуализация 60 FPS**                | **FFT Spectrum Analyzer** (на фоне EQ и отдельным модулем), **Oscilloscope (Waveform)**, стерео-пикметры `OUT L / R`, индикатор `Gain Reduction` и оценка `LUFS`.                                                                                                                                                                         |
| **Готовые пресеты и Профили сайтов**   | Включает быстрые пресеты **Hot (Драйв)**, **Stable (Стабильный)**, **Flat**, **Bass Studio**, **Vocal**, **Cinema**, **Night**, **Gaming**, **Electronic**, **Warm Analog** + автопрофили по доменам (**YouTube, Twitch, Spotify, Netflix, Kick, SoundCloud**).                                                                           |
| **Автосохранение, Undo/Redo и Бэкап**  | Мгновенное сохранение каждого изменения в `chrome.storage.local` + `chrome.storage.sync`, кнопка явного сохранения, **Undo / Redo (`Ctrl/Cmd + Z`)** до 50 шагов и экспорт/импорт всех настроек в `.json` файл.                                                                                                                           |

---

## Быстрая панель (Popup)

Во всплывающей панели при клике по иконке **Pulse+** доступны все ключевые инструменты без открытия отдельной вкладки:

- **Мини-эквалайзер + живой FFT:** отображает полную кривую **всех полос (до 32)** и позволяет напрямую перетаскивать **3–5 опорных точек** (двойной клик сбрасывает точку в `0 dB`).
- **Быстрые пресеты:** переключение `Hot`, `Stable`, `Flat`, `Bass`, `Vocal` в один клик + выбор любого пользовательского или Ears-пресета.
- **Умный Compressor:** при включении тумблера раскрывает **5 кнопок пресетов** (`Streaming`, `Music`, `Movies`, `Voice`, `Night`).
- **Stereo Width, Bass Boost, Voice Clarity, Preamp и Brickwall Limiter.**
- **Секция AirPods DSP:** переключение режимов шума и распознавания разговора.
- **Сохранение и файлы:** кнопки **«Сохранить»**, **«В файл»** (экспорт `.json`) и **«Из файла»** (импорт бэкапа или пресетов Ears).

---

## Схема обработки сигнала

```mermaid
flowchart LR
  SRC["Tab Audio Stream\n(chrome.tabCapture)"] --> PRE["Preamp Gain"]
  SRC -. "Click-free Bypass" .-> SUM["Master Sum"]
  PRE --> VOICE["Voice Enhancer\nHPF · Dialogue · Presence · Clarity · Air"]
  VOICE --> BASS["Bass Processor\nSub · Bass · Punch"]
  BASS --> AP["AirPods DSP\nTransparency · Adaptive · ANC Voicing"]
  AP --> EQ["Parametric EQ\n1..32 Biquad Filters"]
  EQ --> COMP["Parallel Compressor\nDynamics + Makeup + Dry/Wet"]
  COMP --> AW["AudioWorkletProcessor\nNoise Reduction · Bass Warmth · M/S Stereo · Loudness · 5ms Brickwall Limiter"]
  AW --> DUCK["Conversation Awareness\nMic VAD Auto-Ducking (-15 dB)"]
  DUCK --> OUT["Output Gain"]
  OUT --> SUM
  SUM --> ANA["AnalyserNode\n60 FPS FFT + Oscilloscope"]
  SUM --> DEST["AudioContext.destination"]
```

---

## Совместимость с «Ears: Bass Boost, EQ Any Audio!»

Pulse+ полностью поддерживает двусторонний обмен пресетами с расширением **Ears: Bass Boost, EQ Any Audio!**:

- **Прямой импорт** — через кнопку **«Из файла»** в Popup или в разделе **Пресеты, Ears, Сайты и Бэкап → Импорт (Studio / Ears JSON)**. Парсер автоматически распознаёт одиночный пресет, массив или словарь пресетов Ears (`frequencies`, `gains`, `qs`), переносит все полосы без потери параметров и заполняет остальные DSP-модули безопасными значениями по умолчанию.
- **Обратный экспорт** — кнопка **Экспорт в Ears** сохраняет пресет в нативный JSON-формат Ears; пресеты, использующие только параметрические полосы EQ, автоматически помечаются бейджем `Ears-совм.`.

---

## Быстрая установка и запуск

### Требования

- **Node.js >= 20.19** и **npm**
- Chromium-браузер версии **123+**: Brave, Google Chrome, Microsoft Edge, Opera, Vivaldi

### 1. Сборка

```bash
git clone https://github.com/Teryffy/audio-studio.git
cd audio-studio
npm install
npm run build
```

### 2. Установка в браузер (Load unpacked)

1. Откройте `brave://extensions` (или `chrome://extensions`).
2. Включите **Режим разработчика (Developer mode)**.
3. Нажмите **Загрузить распакованное (Load unpacked)** и выберите папку `dist/`.

### 3. Как использовать

1. Откройте любую вкладку со звуком (YouTube, SoundCloud, Spotify, Twitch, Netflix и т. д.).
2. Нажмите на иконку **Pulse+** на панели расширений → **Подключить** (либо нажмите `Alt + Shift + E`).
3. Используйте быстрый Popup или нажмите **«Открыть полную студию (32 полосы)»**.

---

## Горячие клавиши

| Действие                                             | Сочетание по умолчанию                      |
| :--------------------------------------------------- | :------------------------------------------ |
| Включить / выключить DSP (Bypass) на текущей вкладке | `Alt + Shift + E`                           |
| Следующий пресет                                     | `Alt + Shift + .`                           |
| Предыдущий пресет                                    | `Alt + Shift + ,`                           |
| Отменить / Повторить в студии                        | `Ctrl / Cmd + Z` · `Ctrl / Cmd + Shift + Z` |

Все глобальные сочетания можно переназначить на странице `brave://extensions/shortcuts` (`chrome://extensions/shortcuts`).

---

## Архитектура проекта

```text
public/
  manifest.json                # Manifest V3 (tabCapture, offscreen, commands)
  icons/                       # PNG-иконки 16, 32, 48, 128 px
  worklets/dsp-processor.js    # AudioWorkletProcessor (Limiter, Stereo M/S, Warmth, Loudness, NR)
scripts/
  generate-icons.mjs           # Генератор PNG-иконок
  zip.mjs                      # Упаковка release/pulse-plus-<version>.zip
src/
  assets/                      # brand.svg и Liquid Glass токены (tahoe.css)
  audio-engine/                # AudioStudioGraph (DSP + AirPods + VAD) и AudioEngineManager
  background/                  # MV3 Service Worker, управление tabCapture, профили сайтов, хоткеи
  components/                  # EqCanvas, PopupEqCanvas, VisualizerCanvas, BandEditor, CompressorPanel, EnhancersPanel, PresetsPanel
  content/                     # Лёгкий Shadow DOM HUD-индикатор для горячих клавиш
  dsp/                         # Типы DSP, точная математика biquad (RBJ), фабричные пресеты, earsCompat
  hooks/                       # useAudioStudio (60 FPS Port) и useUndoRedo
  offscreen/                   # Offscreen Document хост Web Audio и 60 FPS таймер стриминга метрик
  options/                     # Полноэкранная DSP-станция Pulse+
  popup/                       # Быстрый Liquid Glass Popup (мини-EQ, 5 пресетов компрессора, AirPods DSP)
  services/                    # messages, siteMatcher, airpods
  storage/                     # chrome.storage.sync + local fallback + экспорт/импорт бэкапа
  utils/                       # Логарифмическая частотная и dB математика
```

---

## Скрипты разработки

```bash
npm run build         # TypeScript check + сборка pages, background и content в dist/
npm run typecheck     # Строгая проверка типов (strict: true)
npm run lint          # ESLint 10 (strictTypeChecked + react-hooks)
npm run format        # Форматирование Prettier
npm run format:check  # Проверка форматирования
npm run zip           # Сборка архива release/pulse-plus-<version>.zip
npm run icons         # Перегенерация PNG-иконок
```

---

## Ограничения Manifest V3, Web Audio API и AirPods

- **Аппаратное шумоподавление AirPods:** Chromium-расширения работают в песочнице и не имеют доступа к закрытому Bluetooth-протоколу Apple AAP (L2CAP), поэтому аппаратный чип ANC/Прозрачности на самих наушниках переключается только через Пункт управления macOS. Внутри браузера **Pulse+** определяет AirPods, применяет акустическую DSP-коррекцию под выбранный режим и реализует реальное **Распознавание разговора** (плавно приглушает звук вкладки на −15 dB по голосу в микрофон).
- **Обязательный user gesture для захвата вкладки:** Chromium не позволяет расширениям молча перехватывать звук фоновых вкладок без действия пользователя. Подключение выполняется в 1 клик через иконку **Pulse+** или нажатием `Alt + Shift + E`.
- **CORS и DRM-защищённые плееры:** используется `chrome.tabCapture` + Offscreen AudioContext — звук обрабатывается на уровне аудиопотока вкладки, без сбоев на Spotify/Netflix/SoundCloud.
- **Lookahead-задержка лимитера:** истинный Brickwall Limiter использует 5 мс lookahead-буфер (не ощущается при просмотре видео и в играх, но гарантирует отсутствие клиппинга).
- **Квота `chrome.storage.sync`:** при большом числе 32-полосных пресетов, превышающем лимит sync (8 КБ на ключ), расширение прозрачно хранит полную копию в `chrome.storage.local` без потери данных.
