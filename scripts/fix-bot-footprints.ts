import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient({
  datasources: { db: { url: (process.env.DATABASE_URL || '') + '&connect_timeout=30' } },
});

const APPLY = process.argv.includes('--apply');
const REVALIDATE = process.argv.includes('--revalidate');
const REVALIDATE_SECRET = 'Simple@#123';
const BACKUP_PATH =
  '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/bot-footprints-backup.json';

const BOT_PREFIXES = [
  'For troubleshooting related components, consult',
  'For manufacturer-specific diagnostic procedures, see the',
  'For complementary troubleshooting steps, consult',
  'For additional configuration details, refer to',
];

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PREFIX_GROUP = BOT_PREFIXES.map(escapeRegex).join('|');

// Standalone paragraph containing ONLY the bot sentence
const STANDALONE_P_REGEX = new RegExp(
  `<p>\\s*(?:${PREFIX_GROUP})\\s*<a\\s+[^>]*>[\\s\\S]*?<\\/a>\\.?\\s*<\\/p>\\s*`,
  'gi'
);

// Inline bot sentence with leading space (preserves trailing space or version numbers like (10.15))
const INLINE_LEADING_SPACE_REGEX = new RegExp(
  `[ \\t]+(?:${PREFIX_GROUP})\\s*<a\\s+[^>]*>[\\s\\S]*?<\\/a>\\.?`,
  'gi'
);

// Inline bot sentence at start of tag (no leading space, remove trailing space if any)
const INLINE_NO_LEADING_SPACE_REGEX = new RegExp(
  `(?:${PREFIX_GROUP})\\s*<a\\s+[^>]*>[\\s\\S]*?<\\/a>\\.?[ \\t]*`,
  'gi'
);

// Check for any leftover unwrapped plain-text bot sentence (e.g. if <a> was previously unwrapped)
const UNWRAPPED_PLAIN_REGEX = new RegExp(
  `[ \\t]*(?:${PREFIX_GROUP})[^<.]*\\.`,
  'gi'
);

function cleanFootprints(rawHtml: string): {
  html: string;
  removedCount: number;
  unwrappedRemovedCount: number;
  samples: { before: string; after: string }[];
} {
  let html = rawHtml;
  let removedCount = 0;
  let unwrappedRemovedCount = 0;
  const samples: { before: string; after: string }[] = [];

  const captureSample = (orig: string, idx: number, matchLen: number, replacement: string) => {
    if (samples.length >= 2) return;
    const start = Math.max(0, idx - 45);
    const end = Math.min(orig.length, idx + matchLen + 45);
    const before = orig.slice(start, end).replace(/\n/g, ' ');
    const after = (orig.slice(start, idx) + replacement + orig.slice(idx + matchLen, end)).replace(/\n/g, ' ');
    samples.push({ before, after });
  };

  // 1. Remove standalone <p>...</p>
  html = html.replace(STANDALONE_P_REGEX, (m, offset, str) => {
    removedCount++;
    captureSample(str, offset, m.length, '');
    return '';
  });

  // 2. Remove inline with leading space
  html = html.replace(INLINE_LEADING_SPACE_REGEX, (m, offset, str) => {
    removedCount++;
    captureSample(str, offset, m.length, '');
    return '';
  });

  // 3. Remove inline without leading space (start of tag/line)
  html = html.replace(INLINE_NO_LEADING_SPACE_REGEX, (m, offset, str) => {
    removedCount++;
    captureSample(str, offset, m.length, '');
    return '';
  });

  // 4. Remove any unwrapped plain-text remnants (from earlier cross-brand unwrapping)
  html = html.replace(UNWRAPPED_PLAIN_REGEX, (m, offset, str) => {
    unwrappedRemovedCount++;
    captureSample(str, offset, m.length, '');
    return '';
  });

  return { html, removedCount, unwrappedRemovedCount, samples };
}

function calculateWordCount(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ');
  return text.trim().split(/\s+/).filter(Boolean).length;
}

async function withRetry<T>(fn: () => Promise<T>, retries = 4): Promise<T> {
  let lastErr: any;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const waitMs = 1000 * (i + 1);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

async function revalidatePaths(paths: string[]) {
  console.log(`\nRevalidating ${paths.length} updated pages on libertyprinterfix.com...`);
  let ok = 0;
  let failed = 0;
  const BATCH_SIZE = 10;

  for (let i = 0; i < paths.length; i += BATCH_SIZE) {
    const batch = paths.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (p) => {
        const url = `https://libertyprinterfix.com/api/revalidate?secret=${encodeURIComponent(REVALIDATE_SECRET)}&path=${encodeURIComponent(p)}`;
        try {
          const res = await fetch(url);
          if (res.ok) ok++;
          else {
            failed++;
            console.error(`  Revalidate failed (${res.status}): ${p}`);
          }
        } catch (err: any) {
          failed++;
          console.error(`  Revalidate error (${p}): ${err.message}`);
        }
      })
    );
    if ((i + BATCH_SIZE) % 100 === 0) {
      console.log(`  Revalidated ${Math.min(i + BATCH_SIZE, paths.length)}/${paths.length}...`);
    }
  }
  console.log(`Revalidation complete: ${ok} succeeded, ${failed} failed.`);
}

async function main() {
  console.log(`Mode: ${APPLY ? 'APPLY (WRITING TO DB)' : 'DRY RUN (READ-ONLY)'}`);

  const candidates = await withRetry(() =>
    prisma.article.findMany({
      where: {
        status: 'published',
        OR: BOT_PREFIXES.map((p) => ({ content: { contains: p } })),
      },
      select: {
        id: true,
        slug: true,
        content: true,
        brand: { select: { slug: true } },
        category: { select: { slug: true } },
      },
    })
  );

  const updates: {
    id: string;
    slug: string;
    path: string;
    oldContent: string;
    newContent: string;
    newWordCount: number;
    removedCount: number;
    unwrappedRemovedCount: number;
    samples: { before: string; after: string }[];
  }[] = [];

  let totalRemoved = 0;
  let totalUnwrapped = 0;

  for (const a of candidates) {
    const { html, removedCount, unwrappedRemovedCount, samples } = cleanFootprints(a.content || '');
    if (removedCount > 0 || unwrappedRemovedCount > 0) {
      totalRemoved += removedCount;
      totalUnwrapped += unwrappedRemovedCount;
      updates.push({
        id: a.id,
        slug: a.slug,
        path: a.brand?.slug && a.category?.slug ? `/${a.brand.slug}/${a.category.slug}/${a.slug}` : `/${a.slug}`,
        oldContent: a.content,
        newContent: html,
        newWordCount: calculateWordCount(html),
        removedCount,
        unwrappedRemovedCount,
        samples,
      });
    }
  }

  console.log('\n=== SUMMARY ===');
  console.log(`Candidate articles matched: ${candidates.length}`);
  console.log(`Articles to update: ${updates.length}`);
  console.log(`Bot-injected linked sentences removed: ${totalRemoved}`);
  console.log(`Unwrapped plain-text bot sentences removed: ${totalUnwrapped}`);
  console.log(`Total bot footprints removed: ${totalRemoved + totalUnwrapped}`);

  console.log('\n=== SAMPLE BEFORE / AFTER (First 12) ===');
  updates.slice(0, 12).forEach((u, i) => {
    console.log(`${i + 1}. [${u.path}] (-${u.removedCount} linked, -${u.unwrappedRemovedCount} plain)`);
    u.samples.forEach((s) => {
      console.log(`   BEFORE: ${s.before}`);
      console.log(`   AFTER:  ${s.after}`);
    });
  });

  // Also explicitly print macOS Catalina (10.15) sample if present
  const catalina = updates.find((u) => u.slug === 'how-to-print-from-macos-to-legacy-kodak-printer');
  if (catalina) {
    console.log('\n=== EDGE CASE CHECK: how-to-print-from-macos-to-legacy-kodak-printer ===');
    catalina.samples.forEach((s) => {
      console.log(`   BEFORE: ${s.before}`);
      console.log(`   AFTER:  ${s.after}`);
    });
  }

  if (!APPLY) {
    console.log('\nDry run finished. Run with --apply --revalidate to execute.');
    return;
  }

  // Save reversible backup before modifying DB
  fs.mkdirSync(path.dirname(BACKUP_PATH), { recursive: true });
  fs.writeFileSync(
    BACKUP_PATH,
    JSON.stringify(
      updates.map((u) => ({ id: u.id, slug: u.slug, path: u.path, oldContent: u.oldContent })),
      null,
      2
    )
  );
  console.log(`\nBackup saved to ${BACKUP_PATH}`);

  // Update in controlled batches of 5 for speed + stability against Supabase pooler
  let done = 0;
  const DB_BATCH = 5;
  for (let i = 0; i < updates.length; i += DB_BATCH) {
    const batch = updates.slice(i, i + DB_BATCH);
    await Promise.all(
      batch.map((u) =>
        withRetry(() =>
          prisma.$executeRaw`
            UPDATE "Article"
            SET "content" = ${u.newContent}, "wordCount" = ${u.newWordCount}
            WHERE "id" = ${u.id}
          `
        )
      )
    );
    done += batch.length;
    if (done % 50 === 0 || done === updates.length) {
      console.log(`  Updated ${done}/${updates.length} articles...`);
    }
  }

  console.log(`\nDatabase cleanup complete! Updated ${done} articles.`);

  if (REVALIDATE) {
    await revalidatePaths(updates.map((u) => u.path));
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
