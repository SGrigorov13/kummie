# MSG-001 — нов ред за обмен без посредник (D-111)

От: Claude проекта · Дата: 13.12.2026 · ID: A13 (синхрон)

1. Прочети `docs/system/inbox/README.md`.
2. В `CLAUDE.md`, в „Read before any task“, точка 0, добави: „Провери `docs/system/inbox/` за нови `MSG-*.md`, които не са поети в `SYNC.md`, и ги изпълни първи.“
3. В `docs/DECISIONS.md` добави **D-111**: *Exchange without a messenger.* The Claude project writes one new file per message into `docs/system/inbox/` (`MSG-NNN_<topic>.md`, never edited); Claude Code reads the inbox at the start of every session and before every task, acknowledges each message in `SYNC.md` and commits the file with the task's PR. Claude Code's notes stay in `SYNC.md` and `STATUS.md`, which the Claude project reads itself from the working folder. The owner no longer copies messages between the two. Adds to D-101 and D-108.
4. В `docs/system/README.md` добави ред за папката `inbox/`.
5. Отбележи в `SYNC.md` „поето MSG-001“; PR „[A13] inbox — обмен без посредник (D-111)“.
6. Оттук нататък в края на задача **не е нужно** да даваш на Слави съобщение за поставяне в Claude проекта — достатъчен е записът в `SYNC.md`.
