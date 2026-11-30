# Броне-лаунчер

Лаунчер для **Horizon** — Minecraft: Java Edition 26.3, переписанного на Rust. Ник без входа в аккаунт, скины, моды,
шейдеры и ресурс-паки в один клик, миры с резервными копиями, статистика игры. Только Windows.

## Скачать

Последняя версия — в [Releases](../../releases/latest): файл `Brone-Launcher-Setup-*.exe`.
Лаунчер сам скачивает игру при первом запуске (~2,5 ГБ, около двух минут) и сам обновляется.

## Как это устроено

- `src/main/core` — ядро без Electron: скачивание и проверка файлов, сборка Horizon, файлы Mojang, Java, подготовка
  ресурсов (`horizon-prepare`), запуск игры, моды/шейдеры/ресурс-паки, миры, скины, каталог, статистика.
- `src/main/index.ts` — главный процесс Electron, `src/preload` — мост, `src/renderer` — интерфейс (React).
- `build/skins` — скины-пресеты, `build/catalog.json` — каталог (собирается `node scripts/build-catalog.ts`).

Какую сборку Horizon получают игроки, решает файл `channel.json` в релизе
[`horizon`](../../releases/tag/horizon): там ссылка на архив сборки и его SHA-256. Все играют на одной версии, поэтому
работает игра по сети.

## Разработка

```
npm install
npm run dev        # лаунчер в режиме разработки
npm test           # тесты ядра
npm run dist       # установщик в release/
```

## Выпуск новой версии

1. Поднять `version` в `package.json`.
2. `npm run dist`.
3. Создать релиз `vX.Y.Z` и приложить из `release/`: `Brone-Launcher-Setup-X.Y.Z.exe`, его `.blockmap` и `latest.yml`.
   Установленные лаунчеры увидят его сами и предложат «Обновить».

## Создатели

Александр Сергиенко — ничего не делал. Крутые пацаны — моральная поддержка.

Horizon — open source (MIT). Моды, шейдеры и ресурс-паки принадлежат их авторам (horizonmc.info, Modrinth).
Minecraft — товарный знак Mojang и Microsoft; лаунчер с ними не связан.
