# Качване на KUMMIE на Bulinfo (задача D4, D-117)

Кодът се сглобява в GitHub Actions и се качва готов на сървъра. На сървъра нищо не се компилира.
Всяко качване е нова папка `releases/<дата>-<commit>`; връзката `current` сочи активната.
Връщане назад = смяна на връзката (раздел 6).

```
/storage/kummieeu/
├── apps/
│   ├── deploy/            скриптовете от deploy/ в репото (качват се при всяко качване)
│   ├── web/               Node приложение за kummie.eu
│   │   ├── app.js         стартов файл (копие на deploy/app-web.cjs)
│   │   ├── .env           настройки на сайта — пише се веднъж, никога не е в git
│   │   ├── current -> releases/20261222…-abc1234
│   │   └── releases/      последните 3 версии
│   └── api/               Node приложение за api.kummie.eu (същата подредба, + .env на API-то)
├── admin.kummie.eu/       админ панелът (обикновени файлове)
├── kummie-media/          снимките на продуктите (MEDIA_DIR) — не се пипат при качване
└── backups/               нощните копия на базата, 30 дни
```

## 1. Еднократно — какво прави Слави в cPanel (с мен, стъпка по стъпка)

1. **База данни** — cPanel → PostgreSQL Databases: база `kummieeu_kummie`, потребител
   `kummieeu_app` с дълга парола, права ALL върху базата. Паролата отива само в `.env` на API-то.
2. **Ключ за качване** — на твоя компютър:
   `ssh-keygen -t ed25519 -f $HOME\.ssh\kummie_deploy -C "github-deploy"` (без парола на ключа).
   Публичния ключ (`kummie_deploy.pub`) — cPanel → SSH Access → Import Key → Authorize.
3. **Тайни в GitHub** — Settings → Environments → нова среда `production`. В нея Secrets:
   - `BULINFO_SSH_KEY` — съдържанието на частния ключ `kummie_deploy`;
   - `BULINFO_KNOWN_HOSTS` — резултатът от `ssh-keyscan -p 1022 87.121.18.11`.
4. **Две Node приложения** — cPanel → Setup Node.js App → Create Application, и за двете Node
   **24.24.0**, режим Production:
   - kummie.eu: Application root `apps/web`, Application URL `kummie.eu`, Startup file `app.js`;
   - api.kummie.eu: Application root `apps/api`, Application URL `api.kummie.eu`, Startup file `app.js`.
   Не натискай „Run NPM Install“ — всичко идва готово.
5. **Двата `.env` файла** (cPanel → File Manager, или през SSH). Стойностите ги попълваме заедно;
   образците са `apps/api/.env.example` и `apps/web/.env.example`. За сървъра:
   - `apps/api/.env`: `NODE_ENV=production`, `DATABASE_URL=postgres://kummieeu_app:…@localhost:5432/kummieeu_kummie`,
     `DB_POOL_MAX=5`, `STAFF_SECRET_KEY`, `ADMIN_ORIGINS=https://admin.kummie.eu`,
     `WEB_URL=https://kummie.eu`, `WEB_ORIGINS=https://kummie.eu`, `API_URL=https://api.kummie.eu`,
     `MEDIA_DIR=/storage/kummieeu/kummie-media`, `TRUST_PROXY=1`, `EMAIL_TRANSPORT=smtp` + SMTP
     данните, `FAKE_PAYMENT_SECRET`;
   - `apps/web/.env`: `API_INTERNAL_URL=https://api.kummie.eu`, `SITE_PASSWORD=<паролата за
     преглед преди старта>` (по желание `SITE_USER`, по подразбиране `kummie`).
6. **Cron** — cPanel → Cron Jobs (изход само при грешка, затова `> /dev/null`):
   ```
   */5 * * * * cd $HOME/apps/api && /opt/alt/alt-nodejs24/root/usr/bin/node current/dist/tick.js > /dev/null
   0 6 * * *   cd $HOME/apps/api && /opt/alt/alt-nodejs24/root/usr/bin/node current/dist/tick.js --daily > /dev/null
   30 3 * * *  bash $HOME/apps/deploy/backup-db.sh > /dev/null
   ```
   Пътят до `node` се проверява веднъж през SSH: `ls /opt/alt/alt-nodejs24/root/usr/bin/node`.
   Ако е друг, сменя се тук и в `NODE_BIN` (раздел 5).

7. **Твоят профил за админа** — след първото качване, през SSH. Паролата се пише в прозореца и не се
   вижда; при първия вход админът ще поиска код от приложение за двустепенна защита.
   ```
   cd ~/apps/api && /opt/alt/alt-nodejs24/root/usr/bin/node current/dist/staff.js --email <твоят имейл> --name "Слави" --role admin
   ```
8. **Копия на базата в Hetzner** (Storage Box, Германия, D-130). Правим го заедно, преди първия истински
   потребител:
   1. При поръчката избери място в **Германия**. В настройките включи „SSH Support“ (порт 23) и достъпа от
      външни мрежи, и пусни автоматични снимки (snapshots), ако планът ги има.
   2. На сървъра, през SSH, ключ само за копията:
      `ssh-keygen -t ed25519 -f ~/.ssh/kummie_backup -N "" -C "kummie-backup"`.
      Публичният ключ `~/.ssh/kummie_backup.pub` се добавя в Storage Box.
   3. Отпечатъкът на Hetzner: `ssh-keyscan -p 23 <хост> >> ~/.ssh/known_hosts`. Сравняваме го с този в
      документацията на Hetzner.
   4. Файл `~/.kummie-backup.env` с два реда: `STORAGE_BOX=<потребител>@<хост>` и
      `BACKUP_PASSPHRASE=<дълга фраза>`, после `chmod 600 ~/.kummie-backup.env`. **Запиши фразата в мениджъра
      на пароли**: без нея копието не може да се отвори. Данните за достъп не се пращат в чата и не влизат в GitHub.
   5. Проба: `bash ~/apps/deploy/backup-db.sh` не показва нищо, а в Storage Box има `kummie-db/kummie-ДАТА.dump.gpg`.
      След това правим едно пробно възстановяване в празна база.

   За проверка тогава: дали Bulinfo пуска изходяща връзка по порт 23 и дали на сървъра има `gpg` и `sftp`.

## 2. Всяко качване

GitHub → Actions → **Deploy to Bulinfo** → Run workflow (клон `main`) → напиши `deploy` → Run.
Работата: тестове → сглобяване → качване на нова версия → миграции на базата → превключване →
рестарт → проверка на `https://api.kummie.eu/health`. Ако миграцията се провали, превключване
няма и сайтът продължава със старата версия.

След миграциите влизат и подготвените статии и данни за групите (`apps/api/content/`, D-125):
статиите като чернови в Админ → Съдържание, групите в Админ → Групи → „За проверка“. Нищо не се
публикува само. Поправка от нас обновява черновата само ако ти още не си я пипал.

## 3. Сайтът зад парола

Докато в `apps/web/.env` има `SITE_PASSWORD`, всяка страница на kummie.eu иска потребител и парола
(браузърът показва прозорче). Търсачките не влизат. В деня на старта редът се маха и приложението
се рестартира (cPanel → Setup Node.js App → Restart).

## 4. Копия на базата

- Всяка нощ в 03:30 сървърът прави копие в `~/backups/` и пази 30 дни.
- Веднага след това сървърът криптира копието и го праща направо в Hetzner Storage Box в Германия, папка
  `kummie-db`, където също стои 30 дни. Личните данни не минават през GitHub (D-130).
- Ако пращането не успее, cron изпраща имейл с причината. Копието на сървъра остава.
- Плюс JetBackup на Bulinfo — 7 дни.

**Възстановяване** (само с мен): свали файла от Storage Box, после
`gpg --decrypt kummie-ДАТА.dump.gpg > kummie.dump` и
`pg_restore --clean --if-exists --no-owner -d <DATABASE_URL> kummie.dump`.

## 5. Ако пътят до Node е друг

`activate.sh` ползва `NODE_BIN` (по подразбиране `/opt/alt/alt-nodejs24/root/usr/bin/node`).
Друг път се задава в `~/.bashrc` на сървъра: `export NODE_BIN=…`.

## 6. Връщане към предишна версия

```
cd ~/apps/api && ls releases            # виж имената
ln -sfn releases/<предишна> current && touch tmp/restart.txt
cd ~/apps/web && ln -sfn releases/<предишна> current && touch tmp/restart.txt
```
Внимание: ако новата версия е сменила базата (миграция), връщането на кода не връща базата —
тогава първо питаме мен.
