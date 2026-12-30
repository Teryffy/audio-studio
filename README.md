<div align="center">

<img src="src/assets/brand.svg" alt="Audio Studio Logo" width="84" height="84" />

# Audio Studio

**Профессиональная Web Audio API + AudioWorklet DSP-студия прямо в браузере**

![Manifest V3](https://img.shields.io/badge/Manifest-V3-0a84ff?style=flat-square)
![Web Audio API](https://img.shields.io/badge/DSP-Web_Audio_%2B_AudioWorklet-6366f1?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0_Strict-3178c6?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logoColor=000)
![Ears Compatible](https://img.shields.io/badge/Ears_EQ-JSON_Compatible-30d158?style=flat-square)

</div>

---

**Audio Studio** — это полноценный браузерный аудиопроцессор реального времени для **Brave, Chrome, Edge, Opera и Vivaldi**, вдохновлённый инструментами уровня _Equalizer APO_, _Peace_, _SteelSeries Sonar_ и _Logic Pro_, выполненный в эстетике **macOS Tahoe (Liquid Glass)**.

Захват звука выполняется через `chrome.tabCapture` + Offscreen Document, поэтому обработка работает на **любых сайтах** — включая потоковые сервисы с CORS и DRM (**YouTube, Spotify, SoundCloud, Twitch, Netflix, Kick**).

## Содержание

- [DSP-модули и возможности](#dsp-модули-и-возможности)
- [Схема обработки сигнала](#схема-обработки-сигнала)
- [Совместимость с «Ears: Bass Boost, EQ Any Audio!»](#совместимость-с-ears-bass-boost-eq-any-audio)
- [Быстрая установка и запуск](#быстрая-установка-и-запуск)
- [Горячие клавиши](#горячие-клавиши)
- [Архитектура проекта](#архитектура-проекта)
- [Скрипты разработки](#скрипты-разработки)
- [Ограничения Manifest V3 и Web Audio API](#ограничения-manifest-v3-и-web-audio-api)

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
| **Визуализация 60 FPS**                | **FFT Spectrum Analyzer** (на фоне EQ и отдельным модулем), **Oscilloscope (Waveform)**, стерео-пикметры `OUT L / R`, индикатор `Gain Reduction` и оценка `LUFS`.                                                                                                                                                                         |
| **Профили по сайтам**                  | Собственный пресет для каждого домена (**YouTube, Twitch, Spotify, Netflix, Kick, SoundCloud** и любых других сайтов) с автопереключением.                                                                                                                                                                                                |
| **Пресеты, Undo/Redo и Бэкап**         | Создание, переименование, удаление, **Undo / Redo (`Ctrl/Cmd + Z`)** до 50 шагов с историей изменений, автосохранение, синхронизация через `chrome.storage.sync` и экспорт/импорт полного бэкапа в `.json`.                                                                                                                               |

---

## Схема обработки сигнала

```mermaid
flowchart LR
  SRC["Tab Audio Stream\n(chrome.tabCapture)"] --> PRE["Preamp Gain"]
  SRC -. "Click-free Bypass" .-> SUM["Master Sum"]
  PRE --> VOICE["Voice Enhancer\nHPF · Dialogue · Presence · Clarity · Air"]
  VOICE --> BASS["Bass Processor\nSub · Bass · Punch"]
  BASS --> EQ["Parametric EQ\n1..32 Biquad Filters"]
  EQ --> COMP["Parallel Compressor\nDynamics + Makeup + Dry/Wet"]
  COMP --> AW["AudioWorkletProcessor\nNoise Reduction · Bass Warmth · M/S Stereo · Loudness · 5ms Brickwall Limiter"]
  AW --> OUT["Output Gain"]
  OUT --> SUM
  SUM --> ANA["AnalyserNode\n60 FPS FFT + Oscilloscope"]
  SUM --> DEST["AudioContext.destination"]
```

---

## Совместимость с «Ears: Bass Boost, EQ Any Audio!»

Audio Studio полностью поддерживает двусторонний обмен пресетами с расширением **Ears: Bass Boost, EQ Any Audio!**:

- **Прямой импорт** — откройте **Пресеты, Ears, Сайты и Бэкап → Импорт (Studio / Ears JSON)**. Парсер автоматически распознаёт одиночный пресет, массив или словарь пресетов Ears (`frequencies`, `gains`, `qs`), переносит все полосы без потери параметров и заполняет остальные DSP-модули безопасными значениями по умолчанию (с включённым Brickwall Limiter).
- **Обратный экспорт** — кнопка **Экспорт в Ears** сохраняет пресет в нативный JSON-формат Ears; пресеты, использующие только параметрические полосы EQ, автоматически помечаются бейджем `Ears-совм.`.

Пример поддерживаемого файла Ears JSON:

```json
{
  "Deep Bass": {
    "frequencies": [60, 170, 310, 600, 1000, 3000, 6000, 12000],
    "gains": [7.5, 4.2, 1.0, -1.5, 0, 1.8, 2.5, 3.0],
    "qs": [1.0, 1.1, 1.2, 1.1, 1.0, 1.2, 1.1, 1.0]
  }
}
```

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
2. Нажмите на иконку **Audio Studio** на панели расширений → **Подключить DSP** (либо нажмите `Alt + Shift + E`).
3. В быстром Popup доступны пресеты, мини-спектроанализатор и базовые регуляторы; нажмите **«Открыть полную DSP-студию»**, чтобы открыть рабочую станцию с 32-полосным EQ, осциллографом, компрессором и импортом Ears.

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
  zip.mjs                      # Упаковка release/audio-studio-<version>.zip
src/
  assets/                      # brand.svg и Liquid Glass токены (tahoe.css)
  audio-engine/                # AudioStudioGraph и мульти-вкладочный AudioEngineManager
  background/                  # MV3 Service Worker, управление tabCapture, профили сайтов, хоткеи
  components/                  # EqCanvas, VisualizerCanvas, BandEditor, CompressorPanel, EnhancersPanel, PresetsPanel
  content/                     # Лёгкий Shadow DOM HUD-индикатор для горячих клавиш
  dsp/                         # Типы DSP, точная математика biquad (RBJ), фабричные пресеты, earsCompat
  hooks/                       # useAudioStudio (60 FPS Port) и useUndoRedo
  offscreen/                   # Offscreen Document хост Web Audio и 60 FPS стриминга метрик
  options/                     # Полноэкранная DSP-станция Audio Studio
  popup/                       # Быстрый Liquid Glass Popup
  services/                    # Типизированный протокол сообщений и siteMatcher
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
npm run zip           # Сборка архива release/audio-studio-<version>.zip
npm run icons         # Перегенерация PNG-иконок
```

---

## Ограничения Manifest V3 и Web Audio API

- **Обязательный user gesture для захвата вкладки:** Chromium не позволяет расширениям молча перехватывать звук фоновых вкладок без действия пользователя. Подключение выполняется в 1 клик через иконку Audio Studio или нажатием `Alt + Shift + E`; далее профиль сайта применяется автоматически.
- **CORS и DRM-защищённые плееры:** вместо `createMediaElementSource` в DOM страницы (который глушится на Spotify/Netflix/SoundCloud) используется `chrome.tabCapture` + Offscreen AudioContext — звук обрабатывается на уровне аудиопотока вкладки.
- **Lookahead-задержка лимитера:** истинный Brickwall Limiter использует 5 мс lookahead-буфер (не ощущается при просмотре видео и в играх, но гарантирует отсутствие цифрового клиппинга).
- **Квота `chrome.storage.sync`:** при большом числе импортированных 32-полосных пресетов, превышающем лимит sync (8 КБ на ключ), расширение прозрачно сохраняет полную копию в `chrome.storage.local` без потери данных.
