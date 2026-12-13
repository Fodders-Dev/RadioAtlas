# RadioAtlas — Бриф для работы над UI в Google AI Studio

Активная ветка: **`ui/architecture-reset`** (создана от `origin/master` `e9efb9e`).  
⚠ **Важно:** никогда не пушить незавершённую работу в `master` — пуш в `master` автоматически запускает production deploy на `https://radioatlas.ru`.

---

## 1. Главные документы (прочитать в первую очередь)

- **[PRODUCT.md](../PRODUCT.md)** — конституция продукта: RadioAtlas — это исследовательский инструмент для **Находок** (трек + источник + момент), а не просто каталог радиостанций.
- **[docs/radioatlas-app-map.md](./radioatlas-app-map.md)** — актуальная OOUX-карта сущностей, матрица `CRUD × Роли`, разбор визуальных дефектов по скриншотам `390 / 834 / 1440`, целевая Breadboard-схема экранов/кнопок, список Delete-first и 5 архитектурных решений для согласования.

---

## 2. Что уже починено на этой ветке

1. **A03 (черри-пик `bcb3551` из `2831123`):** поиск в «Моём» теперь ищет **станции, сохранённые Находки и плейлисты** с типом результата и безопасным возвратом (без переключения эфира).
2. **A01:** входы в Лиру из карточки станции (`CalmSourceSheet.tsx`) и Глобуса (`GlobeExplorer.tsx`) больше не отправляют платный запрос автоматически — открывают чат с контекстом станции, как в Ленте (`requestChat('', station)`).
3. **A02:** нажатие `Next` на конце очереди или одиночной станции (`RadioContext.tsx`) показывает честный toast `Конец очереди — выбери другой эфир` (`toast.queueEnd`), а не ложную ошибку «В каталоге не нашлось рабочей станции».
4. **A07:** из шапки вкладки `Находки` (`Library.tsx`) убраны лишние станционные кнопки (`Всю медиатеку вперемешку`, `Новый плейлист`).
5. **A08 + визуальный контраст (`calm.css`, `calmFeed.css`):**
   - Поиск и строки в `FindsList` переведены под токены Calm-темы (`--calm-solid`, `--calm-ink`, `--calm-secondary`, `--accent`) вместо жёсткого тёмного фона.
   - У тёмных lead-карточек историй на Главной (`road`, `night`, `groove`) выставлен светлый контрастный текст.
   - В Ленте метка `01 / RADIOATLAS` (`.calm-scene-edition`) перенесена вниз сцены, чтобы не перекрывать страну/жанр под заголовком.

---

## 3. Ключевые файлы UI для редизайна (`apps/webapp/src/`)

- Оболочка и навигация: `App.tsx`, `components/AppNavigation.tsx`, `components/CalmMiniPlayer.tsx`
- Главная: `screens/CalmHome.tsx`, `screens/CalmDiscoveryStage.tsx`, `screens/CalmHomeStartup.tsx`, `screens/calm.css`
- Лента: `screens/StationFeed.tsx`, `screens/CalmFeedCard.tsx`, `components/FeedPlayerTools.tsx`, `screens/calmFeed.css`
- Глобус: `screens/GlobeExplorer.tsx`, `screens/globeExplorer.css`
- Моё и Находки: `screens/Library.tsx`, `screens/LibraryCollectionHome.tsx`, `screens/LibraryCollectionHome.css`, `components/FindsList.tsx`
- Поиск, Лира и шиты: `screens/Search.tsx`, `components/ChatSheet.tsx`, `screens/CalmSourceSheet.tsx`, `screens/Settings.tsx`, `components/AccountSheet.tsx`

*(В разработке по умолчанию открывается classic shell — режим Calm включается флагом **`?calm=1`**, в проде он уже дефолт. Следующий крупный шаг по [radioatlas-app-map.md](./radioatlas-app-map.md) — **Delete-first**: вычистить старый classic shell `CALM_PREVIEW` и `?air2=1`, убрать дублирование плееров на Главной, починить адаптив `834/1440` и закрепить единые глобальные утилиты).*

---

## 4. Жёсткие инварианты, которые нельзя сломать

1. **Правило `#86`:** просмотр экранов, поиск, Глобус, открытие деталей и Лиры **никогда** не меняют играющий эфир и очередь без явного `Play` / `Next` / `Prev` / свайпа карточки в Ленте.
2. **Тач-цели `≥ 44×44 px`** на всех интерактивных кнопках и отсутствие горизонтального переполнения на `360–430`, `834`, `1440` px.
3. **Кнопка поимки трека (`🔖`)** показывается только при достоверной метадате (`resolveNowPlayingTrust`) и сохраняет трек **до** любых операций с буфером обмена.
4. **Не удалять и не ослаблять проверки:**
   - `npm run typecheck`
   - `npm run typecheck:test`
   - `npm --workspace apps/webapp run test:unit`
   - `npm run build`
