import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient({
  datasources: { db: { url: (process.env.DATABASE_URL || '') + '&connect_timeout=30' } },
});

const BACKUP_PATH =
  '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/tier1-tier2-backup.json';

const BRAND_DESCRIPTIONS: Record<string, string> = {
  bixolon:
    'Independent troubleshooting guides for Bixolon POS thermal receipt printers, SRP-series kitchen printers, XD3/XD5 desktop label printers, and SPP mobile Bluetooth units—covering drivers, static IP setup, calibration, and LED error codes.',
  brother:
    'Step-by-step troubleshooting documentation for Brother HL monochrome lasers, MFC multifunction printers, DCP all-in-ones, and P-touch labelers—covering drum/toner resets, Maintenance Mode codes, and 2.4 GHz Wi-Fi setup.',
  canon:
    'Practical diagnostic guides for Canon PIXMA inkjets, MAXIFY MegaTank units, imageCLASS office lasers, imagePROGRAF wide-format plotters, and SELPHY photo printers—covering B200/5B00 support codes, printhead flushing, and wireless setup.',
  'citizen-systems':
    'Technical troubleshooting references for Citizen Systems CT-S thermal POS receipt printers and CL-S industrial barcode label printers, including memory switch configuration, ribbon tension fixes, and cutter jam recovery.',
  dascom:
    'Dedicated troubleshooting guides for Dascom Tally dot-matrix impact printers and commercial thermal POS devices—covering printhead gap levers, ribbon feed gears, ESC/POS driver ports, and grinding noise fixes.',
  dymo:
    'Diagnostic guides for DYMO LabelWriter 450, 4XL, 550, and LetraTag printers—covering DYMO Connect Web Service issues, RFID label compatibility, optical sensor cleaning, and macOS/Windows USB detection.',
  epson:
    'In-depth troubleshooting guides for Epson EcoTank inkjets, WorkForce Pro office printers, SureColor photo/wide-format models, LabelWorks tape makers, and Discproducer units—covering nozzle checks, ink tube air bubbles, and waste ink pad resets.',
  fujifilm:
    'Troubleshooting manuals for Fujifilm instax mini Link, instax Square Link, and instax Link WIDE mobile photo printers—covering Bluetooth pairing drops, flashing LED patterns, film cartridge jams, and exposure issues.',
  hp:
    'Comprehensive troubleshooting guides for HP LaserJet, OfficeJet Pro, Envy, DeskJet, Smart Tank, DesignJet, and Sprocket printers—covering offline errors, E4/50.2/49.4C02 fault codes, HP Smart setup, and Windows/macOS/Linux drivers.',
  kodak:
    'Troubleshooting guides for Kodak Step, Mini 2/3 Retro, Dock Plus, Smile, and legacy ESP/Hero all-in-one printers—covering ZINK paper calibration, orange LED alerts, printhead cleaning, and cartridge recognition.',
  lexmark:
    'Enterprise and office troubleshooting resources for Lexmark CS/CX color lasers and MS/MX monochrome printers—covering 900/920 fuser and firmware errors, toner chip detection, duplex jams, and network setup.',
  munbyn:
    'Practical setup and repair guides for Munbyn ITPP941, ITPP130, RW402B, and P44S shipping label printers—covering Bluetooth in-app pairing, 4x6 Shopify/Etsy/ShipStation sizing, gap sensor calibration, and blank label fixes.',
  nelko:
    'Step-by-step setup and troubleshooting guides for Nelko PL70e and portable 4x6 direct thermal shipping label printers—covering label gap calibration, print density tuning, and USB/Bluetooth driver configuration.',
  niimbot:
    'Troubleshooting documentation for NIIMBOT D11, D110, and B21 smart portable thermal label printers—covering RFID spool recognition, app Bluetooth connection drops, blank label alignment, and printhead cleaning.',
  pantum:
    'Diagnostic guides for Pantum monochrome laser printers and multifunction units—covering TL-410 toner cartridge chip resets, Wi-Fi and mobile app setup, Windows driver installation, and status LED error codes.',
  phomemo:
    'Troubleshooting guides for Phomemo M110, M08F, M832, and PM-246S thermal label and portable document printers—covering cover-open LED alerts, blank paper orientation, printhead residue cleaning, and Bluetooth pairing.',
  polaroid:
    'Troubleshooting guides for Polaroid Hi-Print 2x3, Polaroid Lab, and ZINK instant photo printers—covering cartridge door latches, red blinking battery/firmware resets, color streaking, and app connectivity.',
  'primera-technology':
    'Technical guides for Primera LX-series color label printers and Bravo disc publishers—covering PTPublisher software queues, PTStatus nozzle alignment, printhead calibration, and Windows/Mac driver updates.',
  rollo:
    'Setup and troubleshooting guides for Rollo USB and Wireless X1038/X1040 shipping label printers—covering AirPrint Wi-Fi setup, macOS/Windows USB disconnects, skewed 4x6 calibration, density tuning, and platen roller cleaning.',
  'seiko-instruments':
    'Troubleshooting documentation for Seiko Instruments Smart Label Printer (SLP 650/620/450) models—covering Windows 11/10 drivers, SLP Manager software, serial/network adapters, and thermal label indexing.',
  'star-micronics':
    'Point-of-sale troubleshooting guides for Star Micronics TSP143, TSP650, and mC-Print thermal receipt printers—covering auto-cutter blade locks, memory switch settings, cash drawer RJ11 triggers, and POS network drops.',
  xerox:
    'Office and production troubleshooting guides for Xerox VersaLink, AltaLink, WorkCentre, and Phaser printers—covering fuser/drum warnings, paper tray sensor jams, SMTP scan-to-email, and network driver deployment.',
  'zebra-technologies':
    'Industrial and desktop troubleshooting guides for Zebra ZD220, ZD420, GK420d, and ZT-series barcode printers—covering ZPL/EPL command configuration, sensor profile calibration, Zebra Setup Utilities, and Browser Print fixes.',
};

const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  'connectivity-issues':
    'Resolve Wi-Fi dropouts, Bluetooth pairing failures, static IP mismatches, USB detection errors, and persistent printer offline states across Windows, macOS, and POS networks.',
  'drivers-software-firmware':
    'Fix driver installation blocks, Windows Update generic driver substitutions, Print Spooler crashes, SDK/utility detection failures, and safe firmware updates.',
  'error-codes-alerts':
    'Decode blinking LED light patterns, numeric fault codes, fuser warnings, carriage stalls, and hardware alerts with step-by-step recovery procedures.',
  'hardware-maintenance':
    'Preventive care and mechanical repair guides covering thermal printhead cleaning, platen roller maintenance, auto-cutter blade jams, encoder strips, and waste ink pads.',
  'ink-toner-issues':
    'Troubleshoot unrecognized ink cartridges, toner chip locks, empty tank false alerts, air bubbles in EcoTank/MegaTank tubes, and third-party cartridge compatibility.',
  'mobile-cloud-printing':
    'Configure and troubleshoot Apple AirPrint, Android printing apps, camera-to-printer connections, and portable ZINK/dye-sublimation mobile photo printers.',
  'paper-handling-issues':
    'Clear real and phantom paper jams, clean glazed rubber pick rollers, calibrate optical label gap sensors, and fix double-feeding or misaligned duplex printing.',
  'print-quality-issues':
    'Eliminate horizontal banding, faded or blank pages, color casts, missing black ink, thermal print density issues, and unscannable barcodes.',
  'printing-problems':
    'Fix printers that power on and appear ready yet refuse to print, stall mid-page, output garbled characters, skip labels, or hang in the OS print queue.',
  'scanning-issues':
    'Resolve flatbed and ADF scanner detection errors, SANE/Linux backend issues, scan-to-email SMTP failures, and missing scan utilities on Windows and macOS.',
  'setup-installation':
    'Initial unboxing, wireless router pairing, 4x6 shipping label sizing, POS station integration (Square, Shopify, Toast), calibration, and factory reset walkthroughs.',
};

const SPROCKET_META_UPDATES: Record<string, { metaDescription: string; excerpt: string }> = {
  'hp-sprocket-select-vs-sprocket-200-difference': {
    metaDescription:
      'Compare HP Sprocket Select, Sprocket 200, and Sprocket 2-in-1 side by side—photo sizes, ZINK paper types, Bluetooth 5.0 specs, and print quality.',
    excerpt:
      'A hardware comparison of the HP Sprocket Select, Sprocket 200, and Sprocket 2-in-1 portable photo printers covering print sizes, ZINK paper compatibility, and battery life.',
  },
  'hp-sprocket-vs-instax-mini-link-comparison': {
    metaDescription:
      'HP Sprocket vs Fujifilm Instax Mini Link 2: compare ZINK sticky-back prints against Instax silver-halide film, print cost, speed, and color accuracy.',
    excerpt:
      'Compare the HP Sprocket and Fujifilm Instax Mini Link 2 on print chemistry, per-photo cost, image sharpness, and app features to choose the right pocket photo printer.',
  },
  'hp-sprocket-cartridge-not-recognized-fix': {
    metaDescription:
      'Fix HP Sprocket ZINK paper not recognized and Smartsheet calibration errors. Learn how to load the blue barcode card face down and clean optical sensors.',
    excerpt:
      'Resolve HP Sprocket ZINK paper recognition errors by properly loading the blue calibration Smartsheet, inspecting barcode sensors, and matching genuine paper packs.',
  },
  'hp-sprocket-prints-blank-fix': {
    metaDescription:
      'HP Sprocket printing blank or white photos? Fix upside-down ZINK paper orientation, missing Smartsheet calibration, low battery voltage, and app glitches.',
    excerpt:
      'Stop your HP Sprocket from spitting out blank white sheets by checking ZINK glossy-side orientation, running the blue Smartsheet calibration card, and charging above 50%.',
  },
  'hp-sprocket-app-not-printing-fix': {
    metaDescription:
      'Fix the HP Sprocket app failing to print or freezing in the queue on iOS and Android. Clear stalled print jobs, reset Bluetooth permissions, and update firmware.',
    excerpt:
      'Troubleshoot an HP Sprocket app that connects but will not print by flushing stuck photo queues, resetting iOS/Android Bluetooth permissions, and refreshing the app cache.',
  },
  'hp-sprocket-wont-connect-bluetooth-fix': {
    metaDescription:
      'HP Sprocket not connecting to Bluetooth on iPhone or Android? Follow step-by-step pairing reset, PIN reset button, and nearby-device permission fixes.',
    excerpt:
      'Fix HP Sprocket Bluetooth discovery and pairing drops by forgetting stale OS pairings, granting Android Nearby Devices access, and performing a pinhole hardware reset.',
  },
  'hp-sprocket-luna-pearl-setup-guide': {
    metaDescription:
      'Complete HP Sprocket Luna Pearl setup guide: charge the battery, load ZINK photo paper with the blue calibration card, pair via Bluetooth, and print.',
    excerpt:
      'Set up your HP Sprocket Luna Pearl from unboxing to first print—covering initial charging, correct ZINK paper and blue Smartsheet loading, and mobile app pairing.',
  },
};

// Master hub/directory pages whose large link lists are intentional (we only remove empty <a> tags & merge split duplicates on these)
const PILLAR_INDEX_SLUGS = new Set([
  'hp-printer-troubleshooting',
  'hp-printer-error-codes',
  'hp-printer-error-messages',
  'printer-error-codes',
]);

function normalizeHref(href: string): string {
  return href.replace(/^https?:\/\/libertyprinterfix\.com/i, '').replace(/\/$/, '').toLowerCase();
}

function cleanOverlinkedHtml(
  rawHtml: string,
  isPillar: boolean
): { html: string; emptyRemoved: number; mergedAdj: number; unwrappedDupes: number; unwrappedExcess: number } {
  let html = rawHtml;
  let emptyRemoved = 0;
  let mergedAdj = 0;
  let unwrappedDupes = 0;
  let unwrappedExcess = 0;

  // 1. Remove empty <a></a> tags (whitespace-only)
  html = html.replace(/<a\s+[^>]*>\s*<\/a>/gi, () => {
    emptyRemoved++;
    return '';
  });

  // 2. Merge adjacent anchors pointing to the exact same href: <a href="X">A</a><a href="X">B</a> -> <a href="X">A B</a>
  let prev = '';
  let guard = 0;
  while (html !== prev && guard < 5) {
    prev = html;
    guard++;
    html = html.replace(
      /<a\s+([^>]*href=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>(\s*)<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      (full, attrs1, href1, text1, ws, href2, text2) => {
        if (normalizeHref(href1) === normalizeHref(href2)) {
          mergedAdj++;
          const joiner = ws || (text1.endsWith(' ') || text2.startsWith(' ') ? '' : ' ');
          return `<a ${attrs1}>${text1}${joiner}${text2}</a>`;
        }
        return full;
      }
    );
  }

  if (isPillar) {
    return { html, emptyRemoved, mergedAdj, unwrappedDupes, unwrappedExcess };
  }

  // 3. On non-pillar articles, deduplicate repeated internal links to the same URL AND cap total internal links at 6
  const anchorRegex = /<a\s+([^>]*href=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
  const seenTargets = new Set<string>();
  let keptInternal = 0;

  html = html.replace(anchorRegex, (full, _attrs, href: string, innerHtml: string) => {
    const isInternal = href.startsWith('/') || /libertyprinterfix\.com/i.test(href);
    if (!isInternal) return full;

    const norm = normalizeHref(href);
    if (seenTargets.has(norm)) {
      unwrappedDupes++;
      return innerHtml;
    }

    if (keptInternal >= 6) {
      unwrappedExcess++;
      return innerHtml;
    }

    seenTargets.add(norm);
    keptInternal++;
    return full;
  });

  return { html, emptyRemoved, mergedAdj, unwrappedDupes, unwrappedExcess };
}

function buildCleanAltText(title: string, brandName?: string | null, categoryName?: string | null): string {
  const cleanTitle = title
    .replace(/\s*[\[\(](?:Fixed|Solved|Guide|Quick Fix|202\d|Step-by-Step|Real Fix|Full Fix|All Models)[\]\)]/gi, '')
    .replace(/[?!]+$/, '')
    .trim();
  if (brandName && !cleanTitle.toLowerCase().includes(brandName.toLowerCase())) {
    return `${brandName} ${cleanTitle} troubleshooting illustration`;
  }
  const suffix = categoryName && !cleanTitle.toLowerCase().includes('guide') ? ' troubleshooting guide illustration' : ' illustration';
  const alt = `${cleanTitle}${suffix}`;
  return alt.length > 125 ? cleanTitle.slice(0, 125).trim() : alt;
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

async function main() {
  console.log('Starting Tier 1 & Tier 2 database upgrade...');

  const brands = await withRetry(() => prisma.brand.findMany({ select: { id: true, slug: true, name: true, description: true } }));
  const cats = await withRetry(() => prisma.category.findMany({ select: { id: true, slug: true, name: true, description: true } }));
  const articles = await withRetry(() =>
    prisma.article.findMany({
      where: { status: 'published' },
      select: {
        id: true,
        slug: true,
        title: true,
        metaDescription: true,
        excerpt: true,
        featuredImageAlt: true,
        content: true,
        brandId: true,
        categoryId: true,
        canonicalUrl: true,
        brand: { select: { slug: true, name: true } },
        category: { select: { slug: true, name: true } },
      },
    })
  );

  // Save full reversible backup
  fs.mkdirSync(path.dirname(BACKUP_PATH), { recursive: true });
  fs.writeFileSync(
    BACKUP_PATH,
    JSON.stringify(
      {
        brands,
        categories: cats,
        sprocketMeta: articles.filter((a) => SPROCKET_META_UPDATES[a.slug]).map((a) => ({ id: a.id, slug: a.slug, metaDescription: a.metaDescription, excerpt: a.excerpt })),
        orphan: articles.find((a) => !a.brandId || !a.categoryId),
      },
      null,
      2
    )
  );
  console.log(`Backup saved to ${BACKUP_PATH}`);

  const pathsToRevalidate = new Set<string>();

  // --- STEP 2: Update all 23 brand descriptions & 11 missing category descriptions ---
  let brandUpdated = 0;
  for (const b of brands) {
    const desc = BRAND_DESCRIPTIONS[b.slug];
    if (desc && b.description !== desc) {
      await withRetry(() => prisma.brand.update({ where: { id: b.id }, data: { description: desc } }));
      brandUpdated++;
      pathsToRevalidate.add(`/${b.slug}`);
    }
  }
  console.log(`Updated ${brandUpdated} brand descriptions.`);

  let catUpdated = 0;
  for (const c of cats) {
    const desc = CATEGORY_DESCRIPTIONS[c.slug];
    if (desc && !c.description) {
      await withRetry(() => prisma.category.update({ where: { id: c.id }, data: { description: desc } }));
      catUpdated++;
    }
  }
  console.log(`Updated ${catUpdated} category descriptions.`);

  // --- STEP 3: Deduplicate & trim over-linked articles + remove empty <a> tags ---
  let linkCleanedArticles = 0;
  let totalEmptyA = 0, totalMerged = 0, totalDupes = 0, totalExcess = 0;
  const linkUpdates: { id: string; content: string; urlPath: string }[] = [];

  for (const a of articles) {
    const html = a.content || '';
    const hrefCount = (html.match(/<a\s+[^>]*href=/gi) || []).length;
    const hasEmptyA = /<a\s+[^>]*>\s*<\/a>/i.test(html);
    if (hrefCount <= 6 && !hasEmptyA) continue;

    const isPillar = PILLAR_INDEX_SLUGS.has(a.slug);
    const res = cleanOverlinkedHtml(html, isPillar);
    if (res.html !== html) {
      totalEmptyA += res.emptyRemoved;
      totalMerged += res.mergedAdj;
      totalDupes += res.unwrappedDupes;
      totalExcess += res.unwrappedExcess;
      linkUpdates.push({
        id: a.id,
        content: res.html,
        urlPath: a.brand?.slug && a.category?.slug ? `/${a.brand.slug}/${a.category.slug}/${a.slug}` : '',
      });
    }
  }

  for (let i = 0; i < linkUpdates.length; i += 5) {
    const batch = linkUpdates.slice(i, i + 5);
    await Promise.all(
      batch.map((u) =>
        withRetry(() => prisma.$executeRaw`UPDATE "Article" SET "content" = ${u.content} WHERE "id" = ${u.id}`)
      )
    );
    batch.forEach((u) => u.urlPath && pathsToRevalidate.add(u.urlPath));
    linkCleanedArticles += batch.length;
  }
  console.log(
    `Cleaned links in ${linkCleanedArticles} articles (empty <a>: ${totalEmptyA}, merged adjacent: ${totalMerged}, duplicate URLs unwrapped: ${totalDupes}, excess >6 unwrapped: ${totalExcess}).`
  );

  // --- STEP 4A: Update 7 missing HP Sprocket meta descriptions & excerpts ---
  let metaUpdated = 0;
  for (const a of articles) {
    const upd = SPROCKET_META_UPDATES[a.slug];
    if (upd) {
      await withRetry(() =>
        prisma.$executeRaw`
          UPDATE "Article"
          SET "metaDescription" = ${upd.metaDescription},
              "excerpt" = COALESCE(NULLIF(TRIM("excerpt"), ''), ${upd.excerpt})
          WHERE "id" = ${a.id}
        `
      );
      metaUpdated++;
      if (a.brand?.slug && a.category?.slug) {
        pathsToRevalidate.add(`/${a.brand.slug}/${a.category.slug}/${a.slug}`);
      }
    }
  }
  console.log(`Updated ${metaUpdated} missing meta descriptions.`);

  // --- STEP 4B: Fill all 377 missing featuredImageAlt texts (batch via raw SQL preserving timestamps) ---
  const altTargets = articles.filter((a) => !a.featuredImageAlt);
  let altDone = 0;
  for (let i = 0; i < altTargets.length; i += 10) {
    const batch = altTargets.slice(i, i + 10);
    await Promise.all(
      batch.map((a) => {
        const alt = buildCleanAltText(a.title, a.brand?.name, a.category?.name);
        return withRetry(() =>
          prisma.$executeRaw`UPDATE "Article" SET "featuredImageAlt" = ${alt} WHERE "id" = ${a.id}`
        );
      })
    );
    altDone += batch.length;
    if (altDone % 100 === 0 || altDone === altTargets.length) {
      console.log(`  Filled featuredImageAlt on ${altDone}/${altTargets.length} articles...`);
    }
  }

  // --- STEP 5: Fix 1 unassigned orphan article (printer-wont-connect-mesh-router-band-steering) ---
  const hpBrand = brands.find((b) => b.slug === 'hp');
  const orphan = articles.find((a) => a.slug === 'printer-wont-connect-mesh-router-band-steering');
  if (orphan && !orphan.brandId && hpBrand) {
    const fixedOrphanHtml = (orphan.content || '').replace(/Eero\. Google Nest Wifi/g, 'Eero, Google Nest Wifi');
    const newCanonical = 'https://libertyprinterfix.com/hp/connectivity-issues/printer-wont-connect-mesh-router-band-steering';
    await withRetry(() =>
      prisma.$executeRaw`
        UPDATE "Article"
        SET "brandId" = ${hpBrand.id},
            "canonicalUrl" = ${newCanonical},
            "content" = ${fixedOrphanHtml}
        WHERE "id" = ${orphan.id}
      `
    );
    pathsToRevalidate.add('/hp/connectivity-issues/printer-wont-connect-mesh-router-band-steering');
    pathsToRevalidate.add('/hp/connectivity-issues');
    pathsToRevalidate.add('/sitemap-articles.xml');
    console.log(`Assigned orphan mesh-router guide to HP brand -> ${newCanonical}`);
  }

  console.log(`\nTotal priority paths queued for revalidation: ${pathsToRevalidate.size}`);
  fs.writeFileSync(
    '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/tier1-tier2-reval-paths.json',
    JSON.stringify([...pathsToRevalidate], null, 2)
  );
  console.log('Database Tier 1 & Tier 2 upgrades complete!');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
