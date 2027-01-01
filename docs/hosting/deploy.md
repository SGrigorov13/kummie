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
3. **Тайни в GitHub** — Settings → Environments → нова среда `production`. Не включвай „Required
   reviewers“: тогава и сутрешното копие на базата ще чака ръчно одобрение. В нея Secrets:
   - `BULINFO_SSH_KEY` — съдържанието на частния ключ `kummie_deploy`;
   - `BULINFO_KNOWN_HOSTS` — резултатът от `ssh-keyscan -p 1022 87.121.18.11`;
   - `BACKUP_PASSPHRASE` — дълга фраза за криптиране на копията на базата. **Запиши я в
     мениджъра на пароли** — без нея копието не може да се отвори.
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
- Всяка сутрин в 06:15 (българско време) GitHub взима най-новото, криптира го с
  `BACKUP_PASSPHRASE` и го пази 30 дни като файл в Actions → „Database copy off the server“.
- Плюс JetBackup на Bulinfo — 7 дни.

**Възстановяване** (само с мен): свали файла от Actions, после
`gpg --decrypt kummie-ДАТА.dump.gpg > kummie.dump` и
`pg_restore --clean --no-owner -d <DATABASE_URL> kummie.dump`.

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
