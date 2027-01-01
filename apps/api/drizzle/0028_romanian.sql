ALTER TYPE "public"."account_locale" ADD VALUE 'ro';--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "name_ro" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "product_compliance" ADD COLUMN "dispatch_estimate_ro" text;--> statement-breakpoint
ALTER TABLE "product_images" ADD COLUMN "alt_ro" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "summary_ro" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "subcategories" ADD COLUMN "name_ro" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "categories" SET "name_ro" = v.name FROM (VALUES
  ('albums', 'Albume'),
  ('photocards-paper', 'Photocarduri și hârtie'),
  ('apparel', 'Îmbrăcăminte'),
  ('accessories', 'Accesorii'),
  ('collectibles', 'De colecție'),
  ('concert-tour', 'Concerte și turnee'),
  ('collector-supplies', 'Pentru colecție')
) AS v(id, name) WHERE "categories"."id" = v.id;--> statement-breakpoint
UPDATE "subcategories" SET "name_ro" = v.name FROM (VALUES
  ('album', 'Album'),
  ('photobook', 'Photobook'),
  ('photocards', 'Photocarduri'),
  ('posters', 'Postere'),
  ('mini-posters', 'Mini-postere'),
  ('postcards', 'Cărți poștale'),
  ('stickers', 'Stickere'),
  ('lyrics-books', 'Cărți cu versuri'),
  ('calendars', 'Calendare'),
  ('stationery', 'Papetărie'),
  ('t-shirts', 'Tricouri'),
  ('hoodies', 'Hanorace cu glugă'),
  ('sweatshirts', 'Bluze'),
  ('jackets', 'Jachete'),
  ('caps', 'Șepci'),
  ('other-apparel', 'Alte articole de îmbrăcăminte'),
  ('keychains', 'Brelocuri'),
  ('bags', 'Genți'),
  ('pouches', 'Portfarduri'),
  ('pins-badges', 'Insigne'),
  ('jewelry', 'Bijuterii'),
  ('phone-accessories', 'Pentru telefon'),
  ('cups-tumblers', 'Căni și termosuri'),
  ('dolls', 'Păpuși'),
  ('character-merch', 'Personaje'),
  ('lightsticks', 'Lightstickuri'),
  ('concert-merch', 'Merch de concert'),
  ('tour-merch', 'Merch de turneu'),
  ('binders', 'Bibliorafturi'),
  ('sleeves', 'Folii de protecție'),
  ('toploaders', 'Toploadere'),
  ('storage', 'Cutii')
) AS v(id, name) WHERE "subcategories"."id" = v.id;
