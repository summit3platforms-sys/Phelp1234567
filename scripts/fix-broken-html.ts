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
  '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/broken-html-backup.json';

/**
 * Computes longest suffix of `prefixPlain` that matches a prefix of `afterText` (case-insensitive).
 * Requires either a full prefix match or a word-boundary match so we never eat partial words accidentally.
 */
function findOverlapLength(prefixPlain: string, afterText: string): number {
  const pTrim = prefixPlain.trim();
  const pLower = pTrim.toLowerCase();
  const aLower = afterText.toLowerCase();

  // Case 1: afterText starts with the entire prefix (e.g. "Download the official SRP-" -> "Download the official SRP-275III")
  if (aLower.startsWith(pLower)) {
    return pTrim.length;
  }

  // Case 2: trailing substring of prefix (at a word boundary or after hyphen) matches start of afterText
  const maxLen = Math.min(pLower.length, aLower.length);
  for (let len = maxLen; len >= 2; len--) {
    const suffix = pLower.slice(pLower.length - len);
    if (aLower.startsWith(suffix)) {
      const charBefore = pLower.length - len === 0 ? ' ' : pLower[pLower.length - len - 1];
      const charAfter = len === aLower.length ? ' ' : aLower[len];
      const startsAtBoundary = /[\s\-/(]/.test(charBefore);
      const endsAtBoundary = /[\s.,;:!?)\-—–<]/.test(charAfter);
      if (startsAtBoundary && endsAtBoundary) {
        return len;
      }
    }
  }
  return 0;
}

function repairHtml(rawHtml: string): { html: string; changes: string[] } {
  let html = rawHtml;
  const changes: string[] = [];

  // 1. Fix broken href attributes containing " (internal software)"
  html = html.replace(/href="([^"]*?) \(internal software\)([^"]*?)"/gi, (m) => {
    const fixed = m.replace(/ \(internal software\)/gi, '');
    changes.push(`BROKEN_HREF: ${m} -> ${fixed}`);
    return fixed;
  });

  // 2. Fix nested <a> tags: <a ...><a ...>...</a></a> (2 or 3 levels deep)
  // Keep the outermost <a ...> tag and strip inner nested <a ...> / </a> tags.
  let prevHtml = '';
  let guard = 0;
  while (html !== prevHtml && guard < 10) {
    prevHtml = html;
    guard++;
    html = html.replace(
      /(<a\s+[^>]*>)(<a\s+[^>]*>)([\s\S]*?)(<\/a>)(<\/a>)/gi,
      (full, outerOpen, _innerOpen, innerText, _innerClose, outerClose) => {
        changes.push(`NESTED_A: collapsed nested anchor around "${innerText.replace(/<[^>]+>/g, '').trim()}"`);
        return `${outerOpen}${innerText}${outerClose}`;
      }
    );
  }

  // 3. Fix special broken pattern where </strong> ended up inside title="..."&gt;
  // Example: <strong>With the access door open rror-codes-alerts/kodak-printer-error-3501" title="Fix Kodak Printer Error 3501:</strong> Access Door Open Bug"&gt;access door open and...
  html = html.replace(
    /<strong>((?:(?!<\/strong>)[^<])*?)\s+[a-z0-9/_-]+" title="[^"]*<\/strong>[^"]*"&gt;([\s\S]*?)(?=<\/li>|<\/p>)/gi,
    (full, prefix: string, after: string) => {
      const overlap = findOverlapLength(prefix, after);
      let rest = after.slice(overlap);
      if (rest.length > 0 && !/^[\s.,;:!?)]/.test(rest)) {
        rest = ' ' + rest;
      }
      const fixed = `<strong>${prefix.trim()}</strong>${rest}`;
      changes.push(`BROKEN_TITLE_SPLIT:\n    BEFORE: ${full.replace(/\n/g, ' ')}\n    AFTER:  ${fixed.replace(/\n/g, ' ')}`);
      return fixed;
    }
  );

  // 4. Fix main broken pattern: <strong>PREFIX</strong>[GARBAGE]title="[^"]+"&gt;AFTER
  // Negative lookahead ensures we NEVER cross an earlier </strong> tag.
  html = html.replace(
    /<strong>((?:(?!<\/strong>|<\/li>|<\/p>)[\s\S])*?)<\/strong>([^<\n]{0,260}title="[^"]+"&gt;)([\s\S]*?)(?=<\/li>|<\/p>)/gi,
    (full, strongInner: string, _garbage: string, after: string) => {
      const prefixPlain = strongInner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const cleanedStrongInner = strongInner.replace(/\s+/g, ' ').trim();
      const overlap = findOverlapLength(prefixPlain, after);
      let rest = after.slice(overlap);

      // Handle mid-word split like "Download the official SRP-" + "275III driver..."
      let finalStrong = cleanedStrongInner;
      if (overlap > 0 && rest.length > 0 && /^[a-zA-Z0-9]/.test(rest) && /[a-zA-Z0-9-]$/.test(prefixPlain)) {
        const wordTailMatch = rest.match(/^([a-zA-Z0-9-]+)([\s\S]*)$/);
        if (wordTailMatch) {
          finalStrong = cleanedStrongInner + wordTailMatch[1];
          rest = wordTailMatch[2];
        }
      }

      if (rest.length > 0 && !/^[\s.,;:!?)]/.test(rest)) {
        rest = ' ' + rest;
      }

      const fixed = `<strong>${finalStrong}</strong>${rest}`;
      changes.push(`BROKEN_ANCHOR:\n    BEFORE: ${full.replace(/\n/g, ' ')}\n    AFTER:  ${fixed.replace(/\n/g, ' ')}`);
      return fixed;
    }
  );

  // 5. Fix leftover broken markdown/URL tail after </strong> in how-to-reset-a-bixolon-printer
  html = html.replace(/<\/strong>com\/customer-support\)/gi, () => {
    changes.push(`BROKEN_URL_TAIL: removed "com/customer-support)" after </strong>`);
    return '</strong>';
  });

  return { html, changes };
}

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
  }
  console.log(`Revalidation complete: ${ok} succeeded, ${failed} failed.`);
}

async function main() {
  console.log(`Mode: ${APPLY ? 'APPLY (WRITING TO DB)' : 'DRY RUN (READ-ONLY)'}`);

  const candidates = await prisma.article.findMany({
    where: {
      status: 'published',
      OR: [
        { content: { contains: '&gt;' } },
        { content: { contains: '</a></a>' } },
        { content: { contains: '(internal software)' } },
        { content: { contains: 'com/customer-support)' } },
      ],
    },
    select: {
      id: true,
      slug: true,
      content: true,
      brand: { select: { slug: true } },
      category: { select: { slug: true } },
    },
  });

  const updates: {
    id: string;
    slug: string;
    path: string;
    oldContent: string;
    newContent: string;
    changes: string[];
  }[] = [];

  for (const a of candidates) {
    const { html, changes } = repairHtml(a.content || '');
    if (changes.length > 0 && html !== a.content) {
      updates.push({
        id: a.id,
        slug: a.slug,
        path: a.brand?.slug && a.category?.slug ? `/${a.brand.slug}/${a.category.slug}/${a.slug}` : `/${a.slug}`,
        oldContent: a.content,
        newContent: html,
        changes,
      });
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`Articles to repair: ${updates.length}`);
  console.log(`Total individual HTML fixes: ${updates.reduce((acc, u) => acc + u.changes.length, 0)}`);

  for (const u of updates) {
    console.log(`\n[${u.path}] (${u.changes.length} fixes):`);
    for (const ch of u.changes) {
      console.log(`  - ${ch}`);
    }
  }

  if (!APPLY) {
    console.log('\nDry run finished. Inspect the BEFORE/AFTER lines above before running with --apply --revalidate.');
    return;
  }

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

  let updated = 0;
  for (const u of updates) {
    await prisma.$executeRaw`
      UPDATE "Article"
      SET "content" = ${u.newContent}
      WHERE "id" = ${u.id}
    `;
    updated++;
    if (updated % 20 === 0 || updated === updates.length) {
      console.log(`  Updated ${updated}/${updates.length} articles...`);
    }
  }

  console.log(`\nDatabase repair complete! Updated ${updated} articles.`);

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
