import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { groups as seedGroups } from "@kummie/core";
import { eq } from "drizzle-orm";
import { readSetting, writeSetting } from "../admin/golive";
import { articleFixed, createArticle, saveArticle } from "../articles/service";
import { createTour, saveTour } from "../concerts/service";
import { loadConfig } from "../config";
import { createDatabase, type Database } from "../db/client";
import { articles, groups, tours } from "../db/schema";
import { isMain } from "../is-main";
import { readContent, type Content } from "./files";

/**
 * Puts the prepared content into the admin panel for approval (tasks D11 and D15). Nothing
 * becomes public here: articles and tours arrive as drafts and groups stay "for checking" until staff
 * approve them.
 *
 * Runs after every deploy and is safe to repeat. A corrected file updates its draft or group only
 * while nobody has touched it in the admin, and a note it was returned with is marked as dealt with
 * (D-127); anything edited, published or confirmed there is left alone.
 */
export type ImportResult = {
  articles: { created: number; updated: number; kept: number };
  groups: { created: number; updated: number; kept: number };
  tours: { created: number; updated: number; kept: number };
};

/** What was written last, per file key or group id: how we recognise our own untouched version. */
type State = {
  articles: Record<string, { id: string; hash: string }>;
  groups: Record<string, { hash: string; at: string }>;
  /** Missing in what releases before D15 wrote. */
  tours?: Record<string, { id: string; hash: string }>;
};
const STATE_KEY = "prepared_content";

const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function importContent(db: Database, content: Content, now = new Date()): Promise<ImportResult> {
  const result: ImportResult = {
    articles: { created: 0, updated: 0, kept: 0 },
    groups: { created: 0, updated: 0, kept: 0 },
    tours: { created: 0, updated: 0, kept: 0 },
  };
  const state = await readSetting<State>(db, STATE_KEY, { articles: {}, groups: {} });
  // Saved after every item, so an interrupted run never creates the same article twice.
  const remember = () => writeSetting(db, STATE_KEY, state, null);

  for (const { key, section, input } of content.articles) {
    const hash = hashOf(input);
    const known = state.articles[key];
    if (known) {
      const [row] = await db.select().from(articles).where(eq(articles.id, known.id));
      const untouched = row && row.status === "draft" && !row.updatedBy && !row.firstPublishedAt;
      if (!untouched || known.hash === hash) {
        result.articles.kept += 1;
        continue;
      }
      await saveArticle(
        db,
        known.id,
        { ...input, coverImageId: row.coverImageId, coverAlt: row.coverAlt },
        null,
        now,
      );
      await articleFixed(db, known.id, now);
      state.articles[key] = { id: known.id, hash };
      result.articles.updated += 1;
    } else {
      const row = await createArticle(db, section, null);
      state.articles[key] = { id: row.id, hash };
      await remember();
      await saveArticle(db, row.id, input, null, now);
      result.articles.created += 1;
    }
    await remember();
  }

  const facts = new Map(content.groups.map((g) => [g.id, g]));
  for (const seed of seedGroups) {
    const prepared = facts.get(seed.id);
    const values = {
      name: seed.name,
      aka: seed.aka ?? null,
      generation: seed.generation,
      ...(prepared && {
        agency: prepared.agency,
        debutDate: prepared.debutDate,
        fandom: prepared.fandom,
        colors: prepared.colors,
        lightstick: prepared.lightstick,
        members: prepared.members,
        description: prepared.description,
        links: prepared.links,
      }),
    };
    const hash = hashOf(values);
    const known = state.groups[seed.id];
    const [row] = await db.select().from(groups).where(eq(groups.id, seed.id));
    if (!row) {
      await db.insert(groups).values({ id: seed.id, ...values, editorialCheck: true, updatedAt: now });
      result.groups.created += 1;
    } else {
      // Staff edits set `updated_at`; only our own last write, or a row nobody wrote to, may be replaced.
      const ours = !row.updatedAt || row.updatedAt.toISOString() === known?.at;
      if (!row.editorialCheck || !ours || known?.hash === hash) {
        result.groups.kept += 1;
        continue;
      }
      await db
        .update(groups)
        .set({
          ...values,
          updatedAt: now,
          ...(row.review && { review: { ...row.review, fixedAt: now.toISOString() } }),
        })
        .where(eq(groups.id, seed.id));
      result.groups.updated += 1;
    }
    state.groups[seed.id] = { hash, at: now.toISOString() };
    await remember();
  }

  // After the groups: a tour points to its group.
  const knownTours = (state.tours ??= {});
  for (const { key, input } of content.tours) {
    const hash = hashOf(input);
    const known = knownTours[key];
    if (known) {
      const [row] = await db.select().from(tours).where(eq(tours.id, known.id));
      const untouched = row && row.status !== "published" && !row.updatedBy && !row.publishedAt;
      if (!untouched || known.hash === hash) {
        result.tours.kept += 1;
        continue;
      }
      // Not published, so no e-mail is queued and the site address is never used.
      await saveTour(db, known.id, input, null, "", now);
      if (row.review)
        await db
          .update(tours)
          .set({ review: { ...row.review, fixedAt: now.toISOString() } })
          .where(eq(tours.id, known.id));
      result.tours.updated += 1;
      knownTours[key] = { id: known.id, hash };
    } else {
      const tour = await createTour(db, input, null, now);
      knownTours[key] = { id: tour.id, hash };
      result.tours.created += 1;
    }
    await remember();
  }
  return result;
}

if (isMain(import.meta.url)) {
  (async () => {
    const config = loadConfig();
    if (!config.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    const content = await readContent(resolve(process.cwd(), config.CONTENT_DIR));
    const handle = createDatabase(config.DATABASE_URL, 1);
    try {
      const r = await importContent(handle.db, content);
      for (const [name, c] of Object.entries(r))
        console.log(`Prepared ${name}: ${c.created} new, ${c.updated} corrected, ${c.kept} left as they are`);
    } finally {
      await handle.close();
    }
  })().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
