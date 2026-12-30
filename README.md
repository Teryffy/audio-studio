# Audio Studio

Профессиональная DSP-студия внутри браузера для **Brave, Chrome, Edge, Opera и Vivaldi** на базе **Manifest V3**, **Web Audio API** и выделенного **AudioWorkletProcessor**.

## Основные возможности

- **Parametric Equalizer (до 32 полос)**:
  - 8 типов фильтров: `Low Shelf`, `High Shelf`, `Bell`, `Notch`, `Low Pass`, `High Pass`, `Band Pass`, `Peaking`.
  - Интерактивный 60 FPS график с точным расчётом АЧХ (RBJ biquad math), перетаскиванием узлов, колесом мыши для `Q`, добавлением по двойному клику и удалением по ПКМ, поддержкой Solo/Bypass на полосу.
- **Dynamics Compressor**:
  - `Threshold`, `Ratio`, `Attack`, `Release`, `Knee`, `Makeup Gain`, параллельный `Dry/Wet`, интерактивная кривая компрессии и 6 пресетов (`Streaming`, `Music`, `Movies`, `Voice`, `Night`, `Gaming`).
- **True Brickwall Lookahead Limiter (AudioWorklet)**:
  - 5 мс lookahead буфер на аудиопотоке — предотвращает цифровой клиппинг даже при экстремальном усилении баса.
- **Bass Processor**: `Bass`, `Sub Bass`, `Warmth` (аналоговая гармоническая сатурация в AudioWorklet), `Punch`.
- **Voice Enhancer**: `Voice Presence`, `Dialogue Boost`, `Noise Reduction` (soft downward expander в AudioWorklet), `Air`, `Clarity`.
- **Stereo Width (Mid/Side)**: `Mono`, `Normal`, `Wide`, `Ultra Wide` + плавная регулировка с сохранением моно-фазы суббаса `< 140 Hz`.
- **Loudness Normalization**: автовыравнивание громкости в реальном времени к целевому уровню `LUFS`.
- **Визуализация 60 FPS**: `FFT Spectrum Analyzer`, `Oscilloscope`, стерео-пики `L/R`, `Gain Reduction` и оценка `LUFS`.
- **Полная совместимость с «Ears: Bass Boost, EQ Any Audio!»**:
  - Автоматическое распознавание и прямой импорт JSON-файлов Ears (`frequencies`, `gains`, `qs` — одиночный пресет, массив или словарь пресетов) без потери параметров, с безопасными значениями по умолчанию для остальных модулей DSP.
  - Обратный экспорт пресетов в формат Ears JSON.
- **Профили по сайтам**: привязка отдельных пресетов к `YouTube`, `Twitch`, `Spotify`, `Netflix`, `Kick`, `SoundCloud` и любым другим доменам.
- **Undo / Redo + История изменений + Бэкап**: до 50 шагов с горячими клавишами `Ctrl/Cmd + Z`, синхронизация через `chrome.storage.sync` (с защитным fallback в `local`), экспорт/импорт всех настроек в `.json`.
- **Горячие клавиши**: `Alt+Shift+E` (вкл/выкл DSP), `Alt+Shift+.` / `Alt+Shift+,` (переключение пресетов) с HUD-индикацией поверх страницы.

---

## Сборка и установка

```bash
cd audio-studio
npm install
npm run build
```

1. Откройте `brave://extensions` (или `chrome://extensions`).
2. Включите **Режим разработчика (Developer mode)**.
3. Нажмите **Загрузить распакованное (Load unpacked)** и выберите папку `audio-studio/dist`.
4. Откройте любой сайт со звуком (YouTube, SoundCloud, Spotify, Twitch), нажмите на иконку **Audio Studio** и нажмите **Подключить DSP** (или `Alt+Shift+E`).

---

## Ограничения Manifest V3 и Web Audio API

1. **Захват аудио требует явного действия пользователя (`activeTab` / `tabCapture`)**:
   - _Ограничение:_ Chromium запрещает расширениям автоматически перехватывать звук фоновых вкладок без клика по иконке расширения или нажатия горячей клавиши.
   - _Решение:_ Нажмите на иконку Audio Studio или `Alt+Shift+E` на нужной вкладке — после подключения профиль сайта применяется автоматически даже при переходе на другие домены в этой вкладке.
2. **Обход CORS и DRM (Spotify, Netflix, SoundCloud)**:
   - _Решение:_ Вместо `createMediaElementSource` в content-скрипте (который блокируется CORS/EME) используется `chrome.tabCapture.getMediaStreamId()` + Offscreen Document с полноценным графом Web Audio API и `AudioWorklet`.
3. **Задержка Lookahead Limiter**:
   - Lookahead-буфер лимитера добавляет фиксированные `5 мс` — незаметно для видео, стримов и игр, но обеспечивает истинный brickwall без клиппинга.
4. **Квота `chrome.storage.sync` (8 КБ на ключ)**:
   - _Решение:_ Метаданные, пресеты, профили сайтов и текущий DSP разделены по разным ключам; при превышении квоты sync автоматически работает надёжная копия в `chrome.storage.local`.
