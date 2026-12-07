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
  '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/cross-brand-backup.json';

// Verified genuine X-vs-Y brand comparison links to preserve
const PRESERVED_COMPARISON_PAIRS = new Set([
  'instax-square-link-wide-errors-film-loading-guide::canon',
  'instax-mini-link-setup-guide-film-loading::polaroid',
  'canon-selphy-vs-instax-square-link-comparison::fujifilm',
  'hp-sprocket-vs-instax-mini-link-comparison::fujifilm',
  'polaroid-hi-print-gen-2-vs-gen-1-instax-mini-link-comparison::fujifilm',
  'instax-mini-link-vs-mini-link-2-vs-square-link-comparison::polaroid',
]);

async function revalidatePaths(paths: string[]) {
  console.log(`\nRevalidating ${paths.length} updated pages on libertyprinterfix.com...`);
  let ok = 0;
  let failed = 0;
  const BATCH_SIZE = 8;

  for (let i = 0; i < paths.length; i += BATCH_SIZE) {
    const batch = paths.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (p) => {
        const url = `https://libertyprinterfix.com/api/revalidate?secret=${encodeURIComponent(REVALIDATE_SECRET)}&path=${encodeURIComponent(p)}`;
        try {
          const res = await fetch(url);
          if (res.ok) {
            ok++;
          } else {
            failed++;
            console.error(`  Revalidate failed (${res.status}): ${p}`);
          }
        } catch (err: any) {
          failed++;
          console.error(`  Revalidate error (${p}): ${err.message}`);
        }
      })
    );
  }
  console.log(`Revalidation complete: ${ok} succeeded, ${failed} failed.`);
}

async function main() {
  console.log(`Mode: ${APPLY ? 'APPLY (WRITING TO DB)' : 'DRY RUN (READ-ONLY)'}`);

  const brands = await prisma.brand.findMany({ select: { slug: true } });
  const brandSlugs = new Set(brands.map((b) => b.slug));

  const articles = await prisma.article.findMany({
    where: {
      status: 'published',
      brandId: { not: null },
    },
    select: {
      id: true,
      slug: true,
      title: true,
      content: true,
      brand: { select: { slug: true } },
      category: { select: { slug: true } },
    },
  });

  const updates: {
    id: string;
    slug: string;
    path: string;
    brand: string;
    oldContent: string;
    newContent: string;
    removedSentences: number;
    unwrappedLinks: number;
    preservedLinks: number;
    sampleRemoved: string[];
  }[] = [];

  let totalSentencesRemoved = 0;
  let totalLinksUnwrapped = 0;
  let totalPreserved = 0;

  // Rule A: Bot-injected multi-brand calibration sentence
  const spamSentenceRegex =
    /\s*If managing multiple shipping brands, the hardware procedure is identical to <a\s+[^>]*href=["']https?:\/\/libertyprinterfix\.com\/([^/"']+)\/[^"']*["'][^>]*>[\s\S]*?<\/a>\.?/gi;

  // Rule B: Any internal link pointing to another brand
  const anchorRegex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  for (const a of articles) {
    const myBrand = a.brand?.slug;
    if (!myBrand || !a.content) continue;

    let content = a.content;
    let removedSentences = 0;
    let unwrappedLinks = 0;
    let preservedLinks = 0;
    const sampleRemoved: string[] = [];

    // Step 1: Strip the bot-injected cross-brand sentence
    content = content.replace(spamSentenceRegex, (fullMatch, targetBrand: string) => {
      if (brandSlugs.has(targetBrand) && targetBrand !== myBrand) {
        removedSentences++;
        if (sampleRemoved.length < 3) sampleRemoved.push(`[SENTENCE -> ${targetBrand}]`);
        return '';
      }
      return fullMatch;
    });

    // Step 2: Unwrap all remaining irrelevant cross-brand <a> tags, keeping exact inner text
    content = content.replace(anchorRegex, (fullMatch, href: string, innerHtml: string) => {
      let targetPath = href;
      let isAbsolute = false;
      if (href.startsWith('https://libertyprinterfix.com/')) {
        targetPath = href.replace('https://libertyprinterfix.com', '');
        isAbsolute = true;
      } else if (href.startsWith('http://libertyprinterfix.com/')) {
        targetPath = href.replace('http://libertyprinterfix.com', '');
        isAbsolute = true;
      }

      if (!targetPath.startsWith('/')) return fullMatch;

      const targetBrand = targetPath.split('/')[1];
      if (!brandSlugs.has(targetBrand) || targetBrand === myBrand) {
        return fullMatch;
      }

      // Preserve verified genuine X-vs-Y brand comparison links (absolute editorial links only)
      if (isAbsolute && PRESERVED_COMPARISON_PAIRS.has(`${a.slug}::${targetBrand}`)) {
        preservedLinks++;
        return fullMatch;
      }

      unwrappedLinks++;
      const cleanAnchor = innerHtml.replace(/<[^>]+>/g, '').trim();
      if (sampleRemoved.length < 4) {
        sampleRemoved.push(`[${cleanAnchor} -> ${targetBrand}]`);
      }
      return innerHtml;
    });

    if (removedSentences > 0 || unwrappedLinks > 0) {
      totalSentencesRemoved += removedSentences;
      totalLinksUnwrapped += unwrappedLinks;
      totalPreserved += preservedLinks;
      updates.push({
        id: a.id,
        slug: a.slug,
        path: `/${myBrand}/${a.category?.slug}/${a.slug}`,
        brand: myBrand,
        oldContent: a.content,
        newContent: content,
        removedSentences,
        unwrappedLinks,
        preservedLinks,
        sampleRemoved,
      });
    } else if (preservedLinks > 0) {
      totalPreserved += preservedLinks;
    }
  }

  console.log('\n=== SUMMARY ===');
  console.log(`Articles to update: ${updates.length}`);
  console.log(`Bot cross-brand sentences removed: ${totalSentencesRemoved}`);
  console.log(`Cross-brand <a> links unwrapped to plain text: ${totalLinksUnwrapped}`);
  console.log(`Total cross-brand spam links eliminated: ${totalSentencesRemoved + totalLinksUnwrapped}`);
  console.log(`Genuine X-vs-Y comparison links preserved: ${totalPreserved}`);

  // Print top 10 and bottom 5 samples
  const sorted = [...updates].sort(
    (a, b) => b.unwrappedLinks + b.removedSentences - (a.unwrappedLinks + a.removedSentences)
  );
  console.log('\nTop 10 affected articles:');
  sorted.slice(0, 10).forEach((u, i) => {
    console.log(
      `  ${i + 1}. [${u.brand}] ${u.slug}: -${u.unwrappedLinks} links, -${u.removedSentences} spam sentences (${u.sampleRemoved.join(', ')})`
    );
  });

  if (!APPLY) {
    console.log('\nDry run finished. Run with --apply (and optionally --revalidate) to execute.');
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

  // Apply updates using $executeRaw so publishedAt, reviewedAt, updatedAt are strictly preserved
  let updatedCount = 0;
  for (const u of updates) {
    await prisma.$executeRaw`
      UPDATE "Article"
      SET "content" = ${u.newContent}
      WHERE "id" = ${u.id}
    `;
    updatedCount++;
    if (updatedCount % 25 === 0 || updatedCount === updates.length) {
      console.log(`  Updated ${updatedCount}/${updates.length} articles...`);
    }
  }

  console.log(`\nDatabase cleanup complete! Updated ${updatedCount} articles.`);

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
