# M4 — Content: KUMMIE Magazine, KUMMIE Teen, groups, comeback calendar, SEO

Status: **draft — waiting for the owner's answers** (section C). Builds on M1 (catalogue, product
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
5. **SEO** — Google разбира страниците: карта на сайта, правилните езикови версии, „богати“
   резултати за продукти (цена, наличност) и статии.

**Пример:** Мария търси в Google „как да пазя фотокарти“. Попада на статията ни, в нея вижда
биндера KUMMIE за 22 € с бутон „Добави“, следва групата си и след седмица получава имейл, че
групата има comeback с предварителна поръчка.

---

## A. Proposed rules (to confirm with the answers in C)

| # | Topic | Proposal |
|---|---|---|
| 1 | Editing | Articles live in the database and are written in **Admin → Съдържание** (roles admin and content): Markdown with a live preview, draft → published, a scheduled publish time. The URL never changes when the editor changes later (architecture §3). |
| 2 | Languages | Bulgarian is required; English is optional per article. An article without English is not listed on `/en` and has no `en` alternate link. |
| 3 | URLs | Latin transliteration of the Bulgarian title (`/bg/magazine/kak-da-pazish-fotokarti`); a changed slug leaves a permanent redirect. |
| 4 | Images | Only our own photos and brand illustrations; **no artist photos, group logos, album art or official slogans** (CLAUDE.md). Uploads go through the product-photo pipeline (resized, EXIF and location removed, D-061); alt text required. |
| 5 | Teen | Teen articles are signed **“Kummie's Teen Desk”** only; nothing that identifies the young contributor in text, markup, metadata, EXIF or alt text. Only adult staff publish. No comments, polls, countdowns, promo bar or pressure words; a word check in the editor warns before publishing. |
| 6 | Products in articles | A product block by SKU shows the live price, sourcing badge and availability (never invented). In Teen it carries a clear label „Продукти от магазина на KUMMIE“ (commercial content for minors must be identified). |
| 7 | Comebacks | Calendar entries are entered by staff with a **source link** (required) and labelled „по данни от …“; dates change only by staff. Ask KUMMIE and the site never invent dates. |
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
7. Comebacks e-mail for members who follow the group and have “Comebacks” on (as decided in C6);
   quiet hours 22:00–08:00; counted as marketing (max two per week, CLAUDE.md).

### Part 3 — SEO and sharing

8. `sitemap.xml` (products, articles, groups, static pages, both languages), `robots.txt`,
   canonical and `hreflang`, 301 redirects for changed slugs.
9. Structured data (JSON-LD) for products, articles, breadcrumbs, the organisation and site
   search; Open Graph and social cards; generated share images in the brand style.
10. Performance check of article and product pages (LCP < 2.5 s, image sizes, fonts).

### Not in M4

Polls, quizzes, bias lists, reader comments and anything written by users (needs moderation;
never on Teen); member profile pages (unless C5 says otherwise); Romanian and Greek languages;
Ask KUMMIE answers from the Magazine.

## C. Open questions for the owner

1. **Who writes and publishes?** (a) a simple editor in the admin — you or a helper write and
   press „Публикувай“ *(recommended)*; (b) you send me the texts and I publish them as files.
2. **Languages:** must every article be in both Bulgarian and English, or Bulgarian always and
   English when it makes sense *(recommended)*?
3. **KUMMIE Teen:** is “Kummie's Teen Desk” the name (or another)? Your daughter has no account —
   she gives you the text and you publish it *(recommended)*. Is her contribution unpaid (family
   help)? If it is ever paid, the concept asks for a Bulgarian lawyer first.
4. **Products in Teen articles:** allowed with a clear „Продукти от магазина на KUMMIE“ label and
   no pressure *(recommended)*, or no products in Teen at all?
5. **Groups:** at launch only group pages with members by stage name *(recommended)*, or also
   member pages (birthday, position, solo work)? Member pages need more upkeep and care with
   personal data.
6. **Comebacks e-mail:** one weekly summary for the groups the member follows (for example Monday
   at 17:00) *(recommended)*, or an e-mail for each comeback as soon as it is entered?
7. **First articles:** the concept plans 20–30 articles and a Teen pilot before launch. Shall I
   draft the evergreen guides (what is a photocard, album versions, how to store cards, glossary)
   for you to check and correct *(recommended)*, while dates and news come only from you with a
   source? How many at launch?
8. **Interactive content** (polls, quizzes): after launch *(recommended)* or in M4?

## D. Definition of done

As M3: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass; database tests for
publishing, Teen checks, the sitemap and the comebacks e-mail; decisions recorded in
`docs/DECISIONS.md`; the owner guide explains how to write, publish and check content.
