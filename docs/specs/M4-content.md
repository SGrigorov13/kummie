# M4 — Content: KUMMIE Magazine, KUMMIE Teen, groups, comeback calendar, SEO

Status: **answers received 2026-12-01 (D-087); four small points still open** (section C). Builds on M1 (catalogue, product
pages, product photos D-061), M3 (followed groups, the "comebacks" opt-in) and the seed data of
99 groups (D-012). Concept: v2 §15 (Teen), §16 (Magazine), §17 (content → commerce);
architecture §3 "Content" and §12 (M4).

## За собственика (накратко на български)

**Какво носи M4 за бизнеса:** хората намират KUMMIE през Google и се връщат заради полезно
съдържание, а не само заради промоции. Списанието е основният безплатен канал за нови клиенти
(концепция v2 §16).

1. **KUMMIE Magazine** — статии на български (и английски): ръководства („Какво е фотокарта“),
   съвети за покупка („Подаръци до 25 €“), ревюта. В статията може да има карти на наши продукти
   с истинската цена и наличност.
2. **KUMMIE Teen** — същото, но за по-малките фенове: гласът на „Kummie's Teen Desk“ (дъщеря ти
   пише, без да се разкрива коя е). Без коментари, без профили, без натиск, без промо лента.
3. **Групи** — страница за всяка група (агенция, дебют, поколение, фендъм, официални цветове,
   лайтстик, официални линкове) и нашите продукти за нея. Само текст и линкове — без снимки и лога.
4. **Календар на comeback-ите** — реални дати, винаги с източник; хората, които следват група и са
   включили „Comebacks“, получават имейл.
5. **Анкети и куизове** — само в Списанието (никога в Teen): анкети с гласуване и куизове
   „Коя група да слушаш?“; читателите не пишат текст.
6. **SEO** — Google разбира страниците: карта на сайта, правилните езикови версии, „богати“
   резултати за продукти (цена, наличност) и статии.

**Пример:** Мария търси в Google „как да пазя фотокарти“. Попада на статията ни, в нея вижда
биндера KUMMIE за 22 € с бутон „Добави“, следва групата си и след седмица получава имейл, че
групата има comeback с предварителна поръчка.

---

## A. Proposed rules (to confirm with the answers in C)

| # | Topic | Proposal |
|---|---|---|
| 1 | Editing | Articles live in the database and are written in **Admin → Съдържание** (roles admin and content): Markdown with a live preview, draft → published, a scheduled publish time. The URL never changes when the editor changes later (architecture §3). |
| 2 | Languages | **Both Bulgarian and English are required** (D-087): an article cannot be published until title, lead, text, slug and image alt texts exist in both languages. Group facts and comeback entries are bilingual too. |
| 3 | URLs | Latin transliteration of the Bulgarian title (`/bg/magazine/kak-da-pazish-fotokarti`); a changed slug leaves a permanent redirect. |
| 4 | Images | Only our own photos and brand illustrations; **no artist photos, group logos, album art or official slogans** (CLAUDE.md). Uploads go through the product-photo pipeline (resized, EXIF and location removed, D-061); alt text required. |
| 5 | Teen | Teen articles are signed only with the section's editorial name (to be chosen, C3); nothing that identifies the young contributor in text, markup, metadata, EXIF or alt text. Only adult staff publish. No comments, polls, countdowns, promo bar or pressure words; a word check in the editor warns before publishing. |
| 6 | Products in articles | A product block by SKU shows the live price, sourcing badge and availability (never invented). In Teen it carries a clear label „Продукти от магазина на KUMMIE“ (commercial content for minors must be identified). |
| 7 | Comebacks | Calendar entries are entered by staff with a **source link** (required) and labelled „по данни от …“; dates change only by staff. Ask KUMMIE and the site never invent dates. **One e-mail per comeback** to the group's followers with “Comebacks” on, sent when the entry is published (at 08:00 if published during quiet hours 22:00–08:00), once per member and entry (D-087). |
| 8 | SEO | Server-rendered pages, `sitemap.xml`, `robots.txt` (account, cart, checkout, Club Drop, tombola-parent and admin pages excluded), canonical + `hreflang` (only existing translations), JSON-LD (Product + Offer with availability, Article, BreadcrumbList, Organization, WebSite), Open Graph images generated in the brand style (no third-party IP). LCP < 2.5 s on product and article pages. |

## B. Tasks

### Part 1 — Articles (Magazine and Teen)

1. Database: articles (section, slug per language, title, lead, body, cover image, groups,
   products, status, publish time, editorial byline, “commercial” flag), revisions kept.
2. Admin → Съдържание: list, editor with preview, images, schedule, publish/unpublish; Teen
   checks (byline fixed, no pressure words, alt text, nothing identifying).
3. Web: `/magazine`, `/magazine/[slug]`, `/teen`, `/teen/[slug]` from the database (the demo
   articles go); product blocks with live data; related articles on product and group pages.
4. Markdown rendering: a safe subset (headings, lists, links, images, quotes, product blocks);
   no raw HTML, no embeds from third parties before cookie consent (M6).

### Part 2 — Groups and comeback calendar

5. Group pages `/groups/[slug]` from the seed after an editorial check (D-012): facts as text,
   official links, our products, articles about the group, the next comebacks. Staff edit the
   facts in the admin.
6. Comeback calendar: staff entries (group, title, type: album / single / MV / pre-order, date,
   time if known, source link); `/calendar` and per group; past entries archived.
7. Comebacks e-mail: one e-mail per published comeback to members who follow the group and have
   “Comebacks” on (D-087); quiet hours 22:00–08:00 (night entries go at 08:00); once per member
   and entry; a corrected date sends one short correction, never a second announcement.

### Part 3 — SEO and sharing

8. `sitemap.xml` (products, articles, groups, static pages, both languages), `robots.txt`,
   canonical and `hreflang`, 301 redirects for changed slugs.
9. Structured data (JSON-LD) for products, articles, breadcrumbs, the organisation and site
   search; Open Graph and social cards; generated share images in the brand style.
10. Performance check of article and product pages (LCP < 2.5 s, image sizes, fonts).

### Part 4 — Polls and quizzes (D-087)

11. Quizzes built by staff in the admin (questions, answers, results in both languages), e.g.
    „Коя група да слушаш?“; they run in the browser and nothing about the reader is stored.
12. Polls built by staff: a question with 2–6 answers, open from–to, results shown after voting
    and when the poll closes; voting as decided in C10; totals only, no list of who voted what.
13. Both only on Magazine pages and the home page — never on Teen routes; no free text from
    readers, so nothing needs moderation.

### Not in M4

Bias lists, reader comments and anything written by users (needs moderation; never on Teen);
member profile pages (D-087); Romanian and Greek languages; Ask KUMMIE answers from the Magazine.

## C. Owner answers (D-087) and what is still open

| # | Question | Answer |
|---|---|---|
| 1 | Who publishes | Editor in the admin (recommended) |
| 2 | Languages | **Every article in both Bulgarian and English** |
| 3 | Teen name | **Open** — other names than “Kummie's Teen Desk” to consider (see 9) |
| 4 | Products in Teen | Allowed, with the label „Продукти от магазина на KUMMIE“, no pressure |
| 5 | Groups | Group pages with members by stage name; no member pages |
| 6 | Comebacks e-mail | **One e-mail per comeback** |
| 7 | First articles | Claude drafts the evergreen guides; the owner checks; dates and news only from the owner |
| 8 | Polls and quizzes | **In M4** (Part 4) |

Still open:

9. **Name of the Teen section's editorial voice** — proposals (all neutral: no name, age, gender
   or place of the young contributor; no third-party IP):
   - **Chingu Notes / Бележки от Chingu** — ties to the brand line “Your K-pop Chingu”;
   - **Teen Chingu / Тийн Chingu** — short, clear who it is for;
   - **First Bias Club / Клуб „Първи биас“** — playful, for fans who are just starting;
   - **The Desk / На бюрото** — calm, like a study desk with an album on it;
   - **KUMMIE Junior Desk / Младежкото бюро на KUMMIE** — formal, clearly editorial.
10. **Who can vote in polls:** only signed-in members, one vote each *(recommended — no extra
    cookies, harder to cheat)*, or everyone, one vote per browser (needs a cookie that falls
    under the cookie consent, M6)?
11. **Your daughter's part:** no account in the system — she gives you the text and you publish it
    *(recommended)*; and her help is unpaid family help (if it is ever paid, a lawyer first)?
12. **Number of articles at launch:** for example 10 guides drafted in M4 and 20–30 before launch,
    as in the concept?

## D. Definition of done

As M3: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass; database tests for
publishing, Teen checks, the sitemap and the comebacks e-mail; decisions recorded in
`docs/DECISIONS.md`; the owner guide explains how to write, publish and check content.
