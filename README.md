# Qwen4-35B-A3B: пять тестов / five tests

[Играть и скачать результаты (RU)](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/?lang=ru) · [Play the results (EN)](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/?lang=en)

[Смотреть ролик на YouTube](https://youtu.be/b4BSMc5iyU4) · [Watch the video (in Russian)](https://youtu.be/b4BSMc5iyU4)

Qwen4-35B-A3B (открытая модель Alibaba, 35B, 3B активных) в Claude Code через OpenRouter (провайдер Alibaba), максимальный уровень размышлений: пять заданий, по одному промпту, без правок. Все модели канала в одной таблице: https://rating.kostya.app

| # | Тест / Test | Время | Токены | По API OpenRouter |
|---|---|---:|---:|---:|
| 01 | [Снежный шар: маленькая зимняя деревня / Snow globe: the little winter village](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/1-snow-globe/?lang=ru) | 19:02 | 3.5 млн | $0.049 |
| 02 | [Снежный Декабрь: снег на рабочем столе / Snow December: snow on your desktop](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/2-desktop-snow/?lang=ru) | 58:44 | 39.4 млн | $0.215 |
| 03 | [Снеговик, который хотел увидеть лето / The Snowman Who Wanted to See Summer](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/3-cartoon/?lang=ru) | 34:48 | 14.5 млн | $0.135 |
| 04 | [Бот Avalanche против чемпиона Whiteout / Avalanche vs the champion Whiteout](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/4-snowball-bot/?lang=ru) | 47:45 | 5.2 млн | $0.097 |
| 05 | [Palmetto City: The Contract / Palmetto City: The Contract](https://kostikoneuro.github.io/qwen4-35b-a3b-solo/5-gta/?lang=ru) | 17:13 | 5.0 млн | $0.054 |
| | **Итого / Total** | **2:57:32** | **67.7 млн** | **$0.55** |

<details>
<summary>Оценки (спойлер: сначала посмотрите ролик) / Scores (spoiler: watch the video first)</summary>

| # | Тест | Оценка |
|---|---|---:|
| 01 | Снежный шар | 7/10 |
| 02 | Снежный Декабрь | 1/10 |
| 03 | Мультфильм | 8/10 |
| 04 | Бот против чемпиона | 9/10 |
| 05 | Своя GTA | 3/10 |
| | **Итого / Total** | **28/50** |

Официальный бой снежками (seed 1): 3:1 в пользу бота Qwen4 (Avalanche) против чемпиона Whiteout; по 20 сидам 11:7 при двух ничьих, 20:0 против Frost Boss. Снег на рабочем столе (тест 02) на экране не виден.

</details>

Из 67.7 млн токенов 65.5 млн взяты из кэша. Музыку для мультфильма модель заказала через kie.ai ($0,06), картинки рисовала кодом.

Файлы модели лежат без изменений: `*/game/index.html`, бот `4-snowball-bot/arena/bots/my-bot.js` (в `arena/bots/champion.js` лежит Whiteout, с которым шёл бой), исходники программы в `2-desktop-snow/source`. Программа «Снежный Декабрь» для Windows 11: распакуйте [snowdecember.zip](2-desktop-snow/snowdecember.zip) и запустите `SnowDecember.exe`. Она не подписана, Windows может предупредить (SmartScreen). Честно: на экране она ничего не рисует (см. тест 02). Three.js (тесты 01 и 05) грузится с CDN.

The model files are unchanged. The Windows 11 app is `snowdecember.zip` (`SnowDecember.exe`, unsigned, SmartScreen may warn); honestly, it draws nothing on screen (see test 02). `arena/bots/champion.js` holds Whiteout, the champion it fought. Costs are the real OpenRouter API spend.

[Telegram](https://t.me/kostik_neuro) · [YouTube](https://www.youtube.com/@kosti_neuro) · [Рейтинг / Rating](https://rating.kostya.app)
