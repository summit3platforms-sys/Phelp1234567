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
  '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/prose-and-authors-backup.json';

const HONEST_AUTHOR_UPDATES: Record<string, { role: string; bio: string; experienceYears: null }> = {
  'alex-carter': {
    role: 'Senior Technical Editor',
    bio: 'Alex Carter is a technical writer and printer troubleshooting editor covering commercial POS thermal printers, shipping label printers, and office network diagnostics.',
    experienceYears: null,
  },
  'marcus-vance': {
    role: 'Hardware & Maintenance Editor',
    bio: 'Marcus Vance is a hardware troubleshooting editor focusing on laser printer fusers, paper-path mechanics, printhead maintenance, and commercial printer error diagnostics.',
    experienceYears: null,
  },
  'david-chen': {
    role: 'Connectivity & Network Editor',
    bio: 'David Chen is a connectivity editor focused on Wi-Fi printer setup, dual-band router handshakes, static IP configuration, AirPrint discovery, and Windows/macOS print spooler troubleshooting.',
    experienceYears: null,
  },
  'elena-rodriguez': {
    role: 'Print Quality Editor',
    bio: 'Elena Rodriguez is a print quality editor covering color calibration, nozzle maintenance, ink system diagnostics, and photo printer troubleshooting.',
    experienceYears: null,
  },
};

function cleanArticleProse(rawHtml: string): {
  html: string;
  fwFixed: number;
  h1Fixed: number;
  punctFixed: number;
} {
  let html = rawHtml;
  let fwFixed = 0;
  let h1Fixed = 0;
  let punctFixed = 0;

  // 1. Remove automated readability gloss: "firmware (internal software)" -> "firmware" (case-preserving)
  html = html.replace(/\b(firmware)\s*\(internal software\)/gi, (_m, fw) => {
    fwFixed++;
    return fw;
  });

  // 2. Convert duplicate <h1>...</h1> inside article body into <h2>...</h2>
  html = html.replace(/<h1(\b[^>]*)>([\s\S]*?)<\/h1>/gi, (_m, attrs, inner) => {
    h1Fixed++;
    return `<h2${attrs}>${inner}</h2>`;
  });

  // 3. Fix broken comma-period splits from old readability script: ",. " -> ". "
  html = html.replace(/,\.\s+/g, () => {
    punctFixed++;
    return '. ';
  });

  // 4. Fix em-dash double-dot artifact: "—.. " -> "— "
  html = html.replace(/—\.\.\s+/g, () => {
    punctFixed++;
    return '— ';
  });

  // 5. Fix known mid-word splits from old readability script
  html = html.replace(/Precision ma\. Tters/g, () => {
    punctFixed++;
    return 'Precision matters';
  });
  html = html.replace(/HP Printer Error\. Co/g, () => {
    punctFixed++;
    return 'HP Printer Error Co';
  });

  return { html, fwFixed, h1Fixed, punctFixed };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 4): Promise<T> {
  let lastErr: any;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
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
        OR: [
          { content: { contains: '(internal software)' } },
          { content: { contains: '<h1' } },
          { content: { contains: ',. ' } },
          { content: { contains: '—..' } },
          { content: { contains: 'Precision ma. Tters' } },
          { content: { contains: 'HP Printer Error. Co' } },
        ],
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

  const authors = await withRetry(() =>
    prisma.author.findMany({
      select: { id: true, slug: true, name: true, role: true, bio: true, experienceYears: true },
    })
  );

  const updates: {
    id: string;
    slug: string;
    path: string;
    oldContent: string;
    newContent: string;
    fwFixed: number;
    h1Fixed: number;
    punctFixed: number;
  }[] = [];

  let totalFw = 0;
  let totalH1 = 0;
  let totalPunct = 0;

  for (const a of candidates) {
    const res = cleanArticleProse(a.content || '');
    if (res.html !== a.content) {
      totalFw += res.fwFixed;
      totalH1 += res.h1Fixed;
      totalPunct += res.punctFixed;
      updates.push({
        id: a.id,
        slug: a.slug,
        path: a.brand?.slug && a.category?.slug ? `/${a.brand.slug}/${a.category.slug}/${a.slug}` : `/${a.slug}`,
        oldContent: a.content,
        newContent: res.html,
        fwFixed: res.fwFixed,
        h1Fixed: res.h1Fixed,
        punctFixed: res.punctFixed,
      });
    }
  }

  console.log('\n=== PROSE & AUTHOR CLEANUP SUMMARY ===');
  console.log(`Articles to clean: ${updates.length}`);
  console.log(`  firmware (internal software) fixed: ${totalFw} occurrences`);
  console.log(`  duplicate <h1> -> <h2> fixed: ${totalH1} tags`);
  console.log(`  broken punctuation (,. / —.. / split words) fixed: ${totalPunct} occurrences`);
  console.log(`Authors to update: ${authors.length}`);

  if (!APPLY) {
    console.log('\nDry run finished. Run with --apply --revalidate to execute.');
    return;
  }

  // Save reversible backup
  fs.mkdirSync(path.dirname(BACKUP_PATH), { recursive: true });
  fs.writeFileSync(
    BACKUP_PATH,
    JSON.stringify(
      {
        articles: updates.map((u) => ({ id: u.id, slug: u.slug, path: u.path, oldContent: u.oldContent })),
        authors,
      },
      null,
      2
    )
  );
  console.log(`\nBackup saved to ${BACKUP_PATH}`);

  // Update articles in batches of 5 (preserving timestamps)
  let done = 0;
  const DB_BATCH = 5;
  for (let i = 0; i < updates.length; i += DB_BATCH) {
    const batch = updates.slice(i, i + DB_BATCH);
    await Promise.all(
      batch.map((u) =>
        withRetry(() =>
          prisma.$executeRaw`
            UPDATE "Article"
            SET "content" = ${u.newContent}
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

  // Update authors with honest editorial bios
  for (const auth of authors) {
    const upd = HONEST_AUTHOR_UPDATES[auth.slug];
    if (upd) {
      await withRetry(() =>
        prisma.author.update({
          where: { id: auth.id },
          data: {
            role: upd.role,
            bio: upd.bio,
            experienceYears: upd.experienceYears,
          },
        })
      );
      console.log(`  Updated author bio: ${auth.name} (${upd.role})`);
    }
  }

  console.log(`\nDatabase cleanup complete!`);

  if (REVALIDATE) {
    const paths = [
      ...updates.map((u) => u.path),
      ...authors.map((a) => `/author/${a.slug}`),
      '/about',
    ];
    await revalidatePaths(paths);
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
