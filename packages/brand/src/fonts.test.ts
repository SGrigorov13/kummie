import { existsSync, readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

/**
 * D-109: the Cyrillic companions must draw the Bulgarian letter forms (д, ж, з, к, л, т …) when the
 * page says lang="bg". Fonts do that through an OpenType `locl` feature for the Bulgarian language
 * system (`BGR`) of the Cyrillic script. This test reads the woff2 files themselves and checks it, so
 * a font that only has the Russian forms (as Onest and JetBrains Mono did) cannot slip back in.
 */

const fontsCss = readFileSync(new URL("../fonts.css", import.meta.url), "utf8");

/** WOFF2 known-table tags, in the order of the spec (index = flag bits 0–5). */
const KNOWN_TAGS = [
  "cmap",
  "head",
  "hhea",
  "hmtx",
  "maxp",
  "name",
  "OS/2",
  "post",
  "cvt ",
  "fpgm",
  "glyf",
  "loca",
  "prep",
  "CFF ",
  "VORG",
  "EBDT",
  "EBLC",
  "gasp",
  "hdmx",
  "kern",
  "LTSH",
  "PCLT",
  "VDMX",
  "vhea",
  "vmtx",
  "BASE",
  "GDEF",
  "GPOS",
  "GSUB",
  "EBSC",
  "JSTF",
  "MATH",
  "CBDT",
  "CBLC",
  "COLR",
  "CPAL",
  "SVG ",
  "sbix",
  "acnt",
  "avar",
  "bdat",
  "bloc",
  "bsln",
  "cvar",
  "fdsc",
  "feat",
  "fmtx",
  "fvar",
  "gvar",
  "hsty",
  "just",
  "lcar",
  "mort",
  "morx",
  "opbd",
  "prop",
  "trak",
  "Zapf",
  "Silf",
  "Glat",
  "Gloc",
  "Feat",
  "Sill",
];

/** Returns one uncompressed table of a WOFF2 font (only for tables WOFF2 does not transform). */
function woff2Table(file: Buffer, wanted: string): Buffer | null {
  expect(file.toString("latin1", 0, 4)).toBe("wOF2");
  const numTables = file.readUInt16BE(12);
  let pos = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i += 1) {
      const byte = file[pos++] as number;
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error("Bad UIntBase128");
  };
  const tables: { tag: string; length: number }[] = [];
  for (let i = 0; i < numTables; i += 1) {
    const flags = file[pos++] as number;
    const index = flags & 0x3f;
    const version = flags >> 6;
    let tag: string;
    if (index === 63) {
      tag = file.toString("latin1", pos, pos + 4);
      pos += 4;
    } else {
      tag = KNOWN_TAGS[index] as string;
    }
    const origLength = base128();
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    tables.push({ tag, length: transformed ? base128() : origLength });
  }
  const data = brotliDecompressSync(file.subarray(pos, pos + file.readUInt32BE(20)));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === wanted) return data.subarray(offset, offset + table.length);
    offset += table.length;
  }
  return null;
}

/** Feature tags that apply to `script`/`lang` in a GSUB table. */
function gsubFeatures(gsub: Buffer, script: string, lang: string): string[] {
  const scriptList = gsub.readUInt16BE(4);
  const featureList = gsub.readUInt16BE(6);
  const tag = (at: number) => gsub.toString("latin1", at, at + 4);
  for (let i = 0; i < gsub.readUInt16BE(scriptList); i += 1) {
    const record = scriptList + 2 + i * 6;
    if (tag(record) !== script) continue;
    const scriptTable = scriptList + gsub.readUInt16BE(record + 4);
    for (let j = 0; j < gsub.readUInt16BE(scriptTable + 2); j += 1) {
      const langRecord = scriptTable + 4 + j * 6;
      if (tag(langRecord) !== lang) continue;
      const langSys = scriptTable + gsub.readUInt16BE(langRecord + 4);
      const features: string[] = [];
      for (let k = 0; k < gsub.readUInt16BE(langSys + 4); k += 1) {
        const featureIndex = gsub.readUInt16BE(langSys + 6 + k * 2);
        features.push(tag(featureList + 2 + featureIndex * 6));
      }
      return features;
    }
  }
  return [];
}

/** The woff2 files of one "KUMMIE Cyrillic …" family in fonts.css. */
function companionFiles(family: string): string[] {
  const files: string[] = [];
  for (const block of fontsCss.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)) {
    const body = block[1] as string;
    if (!body.includes(`font-family: "${family}"`)) continue;
    files.push(...[...body.matchAll(/url\("\.\/([^"]+)"\)/g)].map((m) => m[1] as string));
  }
  return files;
}

describe("Cyrillic companions (D-109)", () => {
  const families = {
    "KUMMIE Cyrillic Display": "geologica/",
    "KUMMIE Cyrillic Text": "manrope/",
    "KUMMIE Cyrillic Mono": "cascadia-code/",
  } as const;

  it("are Geologica, Manrope and Cascadia Code, each with its licence", () => {
    for (const [family, folder] of Object.entries(families)) {
      const files = companionFiles(family);
      expect(files.length, family).toBeGreaterThan(0);
      for (const file of files) {
        expect(file.startsWith(`fonts/${folder}`), file).toBe(true);
        expect(existsSync(new URL(`../${file}`, import.meta.url)), file).toBe(true);
      }
      expect(existsSync(new URL(`../fonts/${folder}OFL.txt`, import.meta.url)), folder).toBe(true);
    }
    expect(fontsCss).not.toMatch(/montserrat|onest|jetbrains/i);
  });

  it("draw the Bulgarian letter forms (locl for BGR)", () => {
    for (const family of Object.keys(families)) {
      for (const file of companionFiles(family)) {
        const gsub = woff2Table(readFileSync(new URL(`../${file}`, import.meta.url)), "GSUB");
        expect(gsub, file).not.toBeNull();
        expect(gsubFeatures(gsub as Buffer, "cyrl", "BGR "), file).toContain("locl");
      }
    }
  });
});

/** Whether a font has a glyph for the character (cmap format 4: every letter here is in the BMP). */
function hasGlyph(cmap: Buffer, char: string): boolean {
  const code = char.codePointAt(0) as number;
  for (let i = 0; i < cmap.readUInt16BE(2); i += 1) {
    const table = cmap.readUInt32BE(4 + i * 8 + 4);
    if (cmap.readUInt16BE(table) !== 4) continue;
    const size = cmap.readUInt16BE(table + 6);
    for (let s = 0; s < size; s += 2) {
      if (cmap.readUInt16BE(table + 14 + s) < code) continue;
      if (cmap.readUInt16BE(table + 16 + size + s) > code) break;
      const delta = cmap.readUInt16BE(table + 16 + size * 2 + s);
      const at = table + 16 + size * 3 + s;
      const range = cmap.readUInt16BE(at);
      if (range === 0) return ((code + delta) & 0xffff) !== 0;
      return cmap.readUInt16BE(at + range + (code - cmap.readUInt16BE(table + 16 + size + s)) * 2) !== 0;
    }
  }
  return false;
}

/** Whether a CSS unicode-range covers the character. */
function inRange(range: string, char: string): boolean {
  const code = char.codePointAt(0) as number;
  return range.split(",").some((part) => {
    const [from = "", to = from] = part.trim().replace(/^U\+/i, "").split("-");
    return code >= Number.parseInt(from, 16) && code <= Number.parseInt(to, 16);
  });
}

describe("Romanian letters (D-115)", () => {
  it("come from the brand fonts in every weight, not from a system font", () => {
    const faces = new Map<string, { file: string; range: string }[]>();
    for (const block of fontsCss.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)) {
      const body = block[1] as string;
      const family = /font-family: "([^"]+)"/.exec(body)?.[1] ?? "";
      if (family.startsWith("KUMMIE Cyrillic")) continue;
      const key = `${family} ${/font-weight: (\d+)/.exec(body)?.[1]}`;
      const file = /url\("\.\/([^"]+)"\)/.exec(body)?.[1] ?? "";
      const range = /unicode-range:([^;]+);/.exec(body)?.[1] ?? "";
      faces.set(key, [...(faces.get(key) ?? []), { file, range }]);
    }
    expect(faces.size).toBe(6);
    for (const [face, files] of faces) {
      for (const char of "ăâîșțĂÂÎȘȚ„”") {
        const file = files.find((f) => inRange(f.range, char))?.file;
        expect(file, `${face} ${char}`).toBeTruthy();
        const cmap = woff2Table(readFileSync(new URL(`../${file}`, import.meta.url)), "cmap");
        expect(hasGlyph(cmap as Buffer, char), `${face} ${char}`).toBe(true);
      }
    }
  });
});
