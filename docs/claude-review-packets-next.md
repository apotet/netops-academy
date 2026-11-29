# Точные пакеты для независимой проверки Claude (не запущено)

Единственный допустимый объём здесь — чтение точных исходников и проверка синтетических фикстур локально. Запуск модели отдельно не подтверждён. Не использовать внешние раннеры, реальные данные, секреты, сеть учебных моделей, публикацию или Telegram. Не считать, что проверяющий исполнил тесты, если он увидел только их текст.

| Объект | HEAD | Tree | CI |
| --- | --- | --- | --- |
| [Studio Journal #13](https://github.com/apotet/netops-academy/pull/13) | `8f595d17cee80546ce41da2553e455e2b46a91a7` | `0a2436436ef49d9f9c2c5cfbd5e350b7658439e4` | [46259482035](https://github.com/apotet/netops-academy/actions/runs/46259482035) |
| [Unified Lab Core #15](https://github.com/apotet/netops-academy/pull/15) | `d07fd4a9bee8108fb36f56847753eb5b19c09375` | `dc36b7a608640f23fa9ad94cefea0d6915681a85` | [46263497292](https://github.com/apotet/netops-academy/actions/runs/46263497292) |

У обеих проверок GitHub verify=success, deploy=skipped. Получить полный архив HEAD из GitHub, сверить точные дерево и родителя, а не доверять текущей вершине PR. [Полный источник #13](https://github.com/apotet/netops-academy/archive/8f595d17cee80546ce41da2553e455e2b46a91a7.zip), [инкремент #13 от #12](https://github.com/apotet/netops-academy/compare/690ea00126e093dfd3b1018d80d446e33e184158...8f595d17cee80546ce41da2553e455e2b46a91a7); [полный источник #15](https://github.com/apotet/netops-academy/archive/d07fd4a9bee8108fb36f56847753eb5b19c09375.zip), [инкремент #15 от #6](https://github.com/apotet/netops-academy/compare/17a03488084c8795e579d66c3e949e3d8ecfa8f5...d07fd4a9bee8108fb36f56847753eb5b19c09375). При отдельно разрешённом сухом прогоне сверить его полный список файлов с проверяемыми зависимостями до резервирования; не запускать на обрезанном diff.

## #13: Studio Journal

Зависимости: все исходники и lockfile, App/PracticeSection/ProgressSection, `studio-journal`, `studio-legacy-bank`, `progress-journal` и `progress-recovery`, engine storage/module/navigation, contracts, demo, topology и fixtures/tests, точный #12 для контроля. Независимо проверить старый сырой v2 и точный неподтверждённый черновик, изменённый банк/ревизию, завершённые старые тесты и preset без импортированного зачёта. Проверить F5, две реальные вкладки и гонку двух одинаковых ordinal, неизвестный сброс, отказ записи и скачивание JSON. Отличать откат между двумя совместимыми сборками от #12, который новых событий не читает. Отдельный операторский R1/R2-патч #14 не является частью #13. HTTPS нужен для Web Crypto при удалённом preview; Chromium, WebKit и физический iPhone отчётливо разделять.

## #15: объединённые движки

Зависимости: freeze #6, полный registry/barrel, все восемь сценариев и все шесть lane modules, Lab Core sync, async, topology-owner, snapshot/evidence types, integration/unit tests, Lab plan, App/canonical catalog, CI и lockfile. Независимо сверить 22 исходных blob и два файла интеграции, все прямые входы и отсутствующие внешние запросы, противоречивое действие без мутации, cross-session reset/cancel, stale topology ref, отсутствие доступа на запись к чужой топологии и `credit:none`. Открытие модели не означает подключение к Studio, доступ к ОС/сети или выполнение программ.

Если среда позволяет: `npm run check`, `npm test`, `npm run build`. Вернуть PASS/FIX/REVIEW по каждому пункту, SHA/tree, file:line, реальный прогон и UNVERIFIED по всему невоспроизведённому. Не заменять независимое наблюдение чужими результатами. Не делать коммиты, вызовы или выкладку.
