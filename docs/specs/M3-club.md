# M3 — KUMMIE Club: Kummies, wishlist and collection, referrals, Club campaigns

Status: **in progress** (started 2026-11-29). Builds on M1 (accounts, Kummies earned on payment)
and M2 (partial refunds). The customer account is the Club membership and it is free (D-066).

## За собственика (накратко на български)

**Какво носи M3 за бизнеса:** профилът започва да дава истински ползи, затова клиентите имат
причина да се регистрират и да се връщат.

1. **Kummies в профила:** наличност, история и кога изтичат; напомняния по имейл 14, 3 и 1 ден
   преди изтичане.
2. **Харчене в касата:** блокове по 100 Kummies = 5 €, без таван — могат да покрият всички стоки.
   Безплатната доставка се смята върху сумата след отстъпката.
3. **Върната поръчка, платена с Kummies:** точките се връщат със стария си срок; ако е изтекъл
   междувременно — още 30 дни.
4. **Желани, колекция и следвани групи** се пазят в профила, на всяко устройство; „Отново в
   наличност“ по имейл (само със съгласие); прости препоръки.
5. **„Доведи приятел“:** всеки регистриран клиент (на 13+ години) има личен линк и QR код.
   Приятел, който се регистрира чрез него и плати първа поръчка от 30 € нагоре, носи на поканилия 60 Kummies плюс 30 за всеки следващи 30 € (D-079).
   Приятелят също получава свой код и може да кани („предай нататък“).
6. **Клубни кампании:** код „Двойни Kummies“, код „Двойна стойност при харчене“, KUMMIE Club Drop,
   Exclusive Exchange и томбола.

**Пример:** Мария има 250 Kummies. В касата избира да ползва 200 (10 € отстъпка); 50 остават.
Стоките са 85 €, след отстъпката 75 € — под прага от 80 €, затова доставката се плаща. Ако откаже
поръчката, 200-те Kummies се връщат със същия срок.

---

## A. Decisions (owner answers 2026-11-29: D-075)

| # | Topic | Decision |
|---|---|---|
| 1 | Spending | Only in blocks of 100 Kummies (= €5). 250 → 200 used, 50 kept. |
| 2 | Cap per order | **No cap**: the discount may cover all goods (never delivery). |
| 3 | Free delivery | Counted on the **final goods amount after the Kummies discount**. |
| 4 | Refunds | Spent Kummies come back with their original expiry; if it passed meanwhile, +30 days. |
| 5 | Referral reward | On the friend's first paid order of €30+: 60 Kummies, +30 per further €30, no cap (**D-079**, replaces the 10 Kummies); taken back if that order is fully refunded. Abuse is watched in the admin. |
| 6 | Friend | The friend gets nothing extra, but has their own code and can invite in turn ("pay it forward"). |
| 7 | Who can invite | Every registered customer aged **13 or older** (accounts start at 14 today, A2). No pressure language anywhere; no rewards on Teen routes. |
| 8 | Campaigns | In M3 (part 4), with the open questions in section C. |

## B. Tasks

### Part 1 — Kummies in the account and at checkout *(done, D-076, migration 0016)*

1. **Money model.** Orders get `kummies_discount_cents` (and the Kummies spent); the discount
   reduces goods only, is spread over the lines by value (exact cents) so VAT shares, documents,
   refunds and the margin report stay correct. Free delivery is decided on goods after the
   discount. Earning (D-027) is counted on goods after the discount, without delivery.
2. **Checkout.** "Използвай Kummies": the customer picks how many blocks of 100 (up to the usable
   balance and the goods). The quote shows the discount line before payment.
3. **Spending.** At payment the points are taken from the soonest-expiring lots (D-031) inside the
   payment transaction; a failed or cancelled payment uses nothing.
4. **Documents.** The receipt and the invoice show the discount; the НАП file and the sales journal
   use the amounts actually paid.
5. **Refunds.** Full and partial refunds give back the matching share of the spent Kummies with the
   original expiry (+30 days if expired), and the card gets back only what was paid in money.
6. **Account page.** Balance, next expiry, history (earned, spent, expired, taken back, returned).
7. **Reminders.** Daily job: e-mail 14, 3 and 1 day before expiry while unused points remain;
   quiet hours do not apply to the 06:00 job's e-mails (sent in the morning).

### Part 2 — Wishlist, collection, followed groups *(done, D-077, migration 0017)*

8. Server-side lists for accounts; on sign-in the browser's lists are merged in.
9. "Отново в наличност": e-mail when a wishlist product becomes available again (restocks opt-in).
10. Recommendations: products of followed groups and of the same groups as the wishlist; never
    invented stock or dates.

### Part 3 — "Доведи приятел" *(done, D-078, migration 0018)*

11. Personal code, link and QR code (13+); the friend's sign-up records the referrer.
12. Kummies on the friend's first paid order of €30+ (60, +30 per €30, D-079); taken back on its full refund.
13. Admin → Клуб: referrals per customer (to spot abuse), with the option to stop a code.

### Part 4 — Club campaigns (owner answers D-080)

14. **Promo codes** "Двойни Kummies" (earn ×2 on an order) and "Двойна стойност" (one redemption
    worth ×2): an admin tool per campaign — type, from–to, total uses, one per customer, audience
    (all members or listed e-mails).
15. **Exclusive Exchange** (permanent): items with a price in euro incl. VAT, shown and charged in
    whole Kummies (100 = €5, rounded up: €12 = 240); only Kummies, never money; the rest of the
    order at least €30 incl. VAT after discounts; the Kummies taken on payment and returned on a
    refund like the discount (D-076).
16. **Quarterly tombola** (first draw 23 April 2027): free entry for members who opt in and accept
    the rules; under 18 with the parent's e-mail confirmation (declaration, name, time, IP, rules
    version; withdrawable); random, recorded draw; a minor's prize goes to the parent, who confirms
    again; winners published.
17. **KUMMIE Club Drop** (twice a year, ~72 h, "Club drops" opt-in, special link): an Exclusive
    Exchange window without the €30 minimum and with free delivery; and a draw with three prizes.
    **Entry for Kummies waits for a lawyer** (likely a lottery under the Gambling Act); until then
    the draw is either free for members or replaced by limited fixed-price exchange items.

## C. Open questions (part 4)

- Lawyer: may Club Drop draw entries cost Kummies? (If not: free entry, or a fixed-price exchange.)
- Accountant: documents and VAT for an item "paid" with Kummies; tax on tombola prizes.
- Quarterly prize budgets, decided before each quarter.

## D. Definition of done

As M2: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass; database tests cover each
money path; decisions recorded in `docs/DECISIONS.md`; the owner guide explains each part.
