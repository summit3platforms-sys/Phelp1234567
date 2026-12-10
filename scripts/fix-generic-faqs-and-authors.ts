import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient({
  datasources: { db: { url: (process.env.DATABASE_URL || '') + '&connect_timeout=30' } },
});

const BACKUP_PATH =
  '/Users/agentkuldeep/.gemini/antigravity/brain/57b50704-b9a0-48c2-adcb-6f794962c346/scratch/faqs-and-authors-backup.json';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_UPDATES: Record<string, FaqItem[]> = {
  'bixolon-network-printer-offline': [
    {
      question: 'Why does my Bixolon network printer keep going offline after a router reboot?',
      answer: 'Most routers hand out dynamic IP addresses via DHCP. When the router restarts, it often assigns the Bixolon printer a new IP address while your POS software is still sending jobs to the old IP. Assigning a static IP or a router DHCP reservation stops this permanently.',
    },
    {
      question: 'How do I check my Bixolon network printer’s current IP address?',
      answer: 'Power off the printer, hold down the FEED button, and turn the power switch back on to print a self-test / network configuration page. The active IPv4 address, subnet mask, and gateway will print near the bottom of the slip.',
    },
    {
      question: 'My Bixolon printer responds to a ping, so why does it still show offline?',
      answer: 'If the printer replies to a ping from your computer, the network cable and IP are fine. The stall is almost always inside Windows Print Spooler, an enabled "Use Printer Offline" toggle in Devices and Printers, or a stale port cache inside your POS application.',
    },
    {
      question: 'Should I disable SNMP Status Enabled for a Bixolon Ethernet printer in Windows?',
      answer: 'Yes. In Printer Properties > Ports > Configure Port, unchecking "SNMP Status Enabled" prevents Windows from falsely flagging a reachable Bixolon thermal printer as offline when SNMP queries time out.',
    },
  ],
  'bixolon-printer-not-working-with-square-pos': [
    {
      question: 'Why won’t Square POS detect my Ethernet Bixolon receipt printer?',
      answer: 'Square POS requires both the tablet/terminal and the Bixolon printer to sit on the exact same local network subnet (not a guest Wi-Fi VLAN). Verify the Ethernet link LED on the back of the printer is lit and confirm the IP matches your Square device’s subnet.',
    },
    {
      question: 'How do I add a Bixolon printer inside the Square POS app?',
      answer: 'Open the Square app, go to Settings > Hardware > Printers, tap "Create Printer Station" (or select an existing station), and choose your Bixolon printer from the discovered list. Assign whether it prints receipts, order tickets, or both, then run a test print.',
    },
    {
      question: 'Why does my Bixolon printer drop off Square POS every few days?',
      answer: 'When DHCP leases expire or the store router restarts, the printer receives a new IP address and Square loses the station binding. Configure a static IP in the Bixolon Net Configuration Tool or bind the printer’s MAC address to a fixed IP on your router.',
    },
    {
      question: 'Do Bluetooth Bixolon printers work with Square on both iPad and Android?',
      answer: 'Only specific MFi-certified Bixolon models (such as the SPP-R310i or SRP-Q300B) work over Bluetooth with iOS/iPadOS. Make sure the printer’s internal Bluetooth mode is switched to iOS mode rather than Android/Windows mode if pairing with an iPad.',
    },
  ],
  'bixolon-printer-driver-not-installing': [
    {
      question: 'Why does the Bixolon Windows driver installer fail or close midway?',
      answer: 'The most frequent cause is insufficient Windows permissions or an older driver package locking the spooler. Right-click the installer file and choose "Run as Administrator", and make sure any previous Bixolon driver is uninstalled first.',
    },
    {
      question: 'Should the Bixolon printer be plugged into USB before running the driver setup?',
      answer: 'No. Always disconnect the USB cable before running the Bixolon Windows Driver installer. Plugging it in early lets Windows attach a generic Plug-and-Play class driver that blocks proper port binding.',
    },
    {
      question: 'What if Windows Defender or SmartScreen blocks the Bixolon driver setup?',
      answer: 'If you downloaded the ZIP archive from Bixolon’s official website, right-click the ZIP file, open Properties, check "Unblock" at the bottom, and click Apply before extracting and running the installer as Administrator.',
    },
    {
      question: 'Why does the wrong model driver install without errors but fail to print?',
      answer: 'Bixolon drivers are strictly model-specific (for example, an SRP-350 driver will not properly control an SRP-350plusIII or SRP-330II). Double-check the exact model code printed on the bottom label of the printer before downloading.',
    },
  ],
  'bixolon-printer-toast-pos-error': [
    {
      question: 'Why does Toast POS stop sending kitchen or receipt tickets to my Bixolon printer?',
      answer: 'Toast POS maps each printer by fixed IP address. If the printer was left on DHCP and received a new IP after a power outage or router reboot, Toast will queue or drop tickets silently until the static IP matches Toast Web.',
    },
    {
      question: 'Does a Bixolon printer need to be on the Toast-managed network?',
      answer: 'Yes. To communicate reliably with Toast terminals and avoid firewall or subnet isolation blocks, plug the Bixolon Ethernet printer directly into the Toast-managed router or switch rather than a separate office or guest router.',
    },
    {
      question: 'How do I check if the issue is the Bixolon printer or Toast POS routing?',
      answer: 'Print a standalone self-test on the Bixolon printer by holding FEED while turning power on. If the self-test prints clearly, the printer hardware is fine and the fault is either the IP mismatch, Ethernet cable, or Toast Prep Station routing.',
    },
    {
      question: 'Why is my Bixolon kitchen printer printing blank or faded tickets from Toast?',
      answer: 'Direct thermal models require heat-sensitive paper loaded coated-side up. If you use an impact dot-matrix Bixolon kitchen printer (like the SRP-275III), check that the ink ribbon cartridge is seated tightly and not worn out.',
    },
  ],
  'hp-laserjet-50-2-fuser-error-fix': [
    {
      question: 'What does an HP LaserJet 50.2 fuser error mean?',
      answer: 'Error 50.2 indicates a Fuser Warmup Failure—the printer’s internal thermistor detected that the fuser heating element did not reach operating temperature within the allotted startup window.',
    },
    {
      question: 'Can a power strip or surge protector cause an HP 50.2 fuser error?',
      answer: 'Yes. LaserJet fusers draw a heavy surge of current during initial warmup. Plugging the printer into an overloaded power strip, extension cord, or battery UPS frequently causes voltage sag that trips a 50.2 error. Plug the printer directly into a dedicated wall outlet.',
    },
    {
      question: 'Why did the 50.2 error appear right after moving the LaserJet printer?',
      answer: 'Jostling the printer during a move can partially unseat the fuser assembly’s rear power connector. Power off the printer, let the fuser cool for 15–20 minutes, release the locking levers, pull the fuser slightly out, and push it firmly back until both levers lock.',
    },
    {
      question: 'When does an HP 50.2 error mean the fuser assembly must be replaced?',
      answer: 'If the error returns immediately on a dedicated wall outlet after a 20-minute cool-down and a firm fuser reseat, the ceramic heating element, thermal fuse, or thermistor inside the fuser has failed and the fuser unit needs replacement.',
    },
  ],
  'how-to-calibrate-a-bixolon-label-printer': [
    {
      question: 'When should I calibrate my Bixolon label printer?',
      answer: 'Run a media calibration whenever you change label dimensions, switch between gap labels and black-mark stock, notice text drifting across label borders, or see the printer skipping blank labels between prints.',
    },
    {
      question: 'How do I choose between Gap Calibration and Black Mark Calibration?',
      answer: 'Select Gap Calibration for standard die-cut labels with translucent backing gaps between stickers. Select Black Mark Calibration only for continuous rolls or tags that have solid black timing bars printed on the underside of the liner.',
    },
    {
      question: 'How do I run a quick calibration on Bixolon XD3-40 or XD5-40 printers?',
      answer: 'On LCD models like the XD5-40, press Settings > Sensor and run Gap Cal or Black Mark Cal. On screenless models like the XD3-40, turn power off, hold FEED while powering on, and release as soon as the status LED turns solid red to trigger automatic gap detection.',
    },
    {
      question: 'Why does calibration still fail or skip labels after running auto-calibration?',
      answer: 'Adhesive residue or paper dust on the optical gap sensor window can blind the printer during calibration. Clean the upper and lower sensor eyes with 90%+ isopropyl alcohol on a lint-free swab, ensure the green guides fit snugly against the liner, and recalibrate.',
    },
  ],
  'bixolon-sdk-printer-open-error': [
    {
      question: 'What causes the "Printer Open" error when initializing the Bixolon SDK?',
      answer: 'This error usually happens for one of three reasons: outdated printer firmware that does not recognize the SDK’s version handshake, another process or Windows spooler already locking the USB/COM port, or an incorrect interface parameter passed to the open() call.',
    },
    {
      question: 'How do I check whether my Bixolon printer’s firmware is too old for the SDK?',
      answer: 'Print a hardware self-test slip by holding the FEED button while powering the printer on. Compare the printed firmware version string against the minimum firmware requirement listed in your Bixolon SDK release notes.',
    },
    {
      question: 'Can a Windows printer driver conflict with the Bixolon SDK?',
      answer: 'Yes. If the Windows Print Spooler or a POS service holds an exclusive handle on the USB or Virtual COM port, the SDK cannot open direct communication. Stop competing POS services or switch the SDK to use the configured logical device name.',
    },
    {
      question: 'Why does Printer Open fail over Bluetooth on Android 12 and newer?',
      answer: 'Android 12+ requires runtime BLUETOOTH_CONNECT and BLUETOOTH_SCAN permissions in addition to pairing. If your app lacks those runtime grants, the Bixolon Android SDK throws a Printer Open / connection failure immediately.',
    },
  ],
  'bixolon-printer-wont-connect-to-wi-fi': [
    {
      question: 'Why can’t my Bixolon printer find my Wi-Fi network?',
      answer: 'Many Bixolon thermal printers only support the 2.4 GHz Wi-Fi band and cannot see 5 GHz-only SSIDs. On dual-band or mesh routers, temporarily split or enable a dedicated 2.4 GHz SSID (WPA2-Personal / AES) for initial setup.',
    },
    {
      question: 'Does WPA3 security prevent Bixolon printers from connecting to Wi-Fi?',
      answer: 'Yes, older Bixolon Wi-Fi modules do not support WPA3-only encryption. Set your router’s wireless security mode to WPA2-PSK (AES) or WPA2/WPA3 Transitional mode so the printer can complete authentication.',
    },
    {
      question: 'How do I configure Wi-Fi settings on a screenless Bixolon printer?',
      answer: 'Connect the printer to a PC via USB or Ethernet and use the official Bixolon Net Configuration Tool (or VMSM utility) to enter your SSID, security type, passphrase, and static IP, then save and reboot the printer.',
    },
    {
      question: 'How can I confirm the Bixolon printer actually joined the wireless network?',
      answer: 'Hold FEED while turning on the printer (or press the rear network test button if equipped) to print the network configuration page. A valid non-zero IP address matching your router’s subnet confirms an active Wi-Fi association.',
    },
  ],
  'bixolon-printer-stopped-working-after-windows-update': [
    {
      question: 'Why did my Bixolon printer stop printing right after a Windows Update?',
      answer: 'Windows Updates frequently replace vendor thermal drivers with a Microsoft Generic / Text Only class driver, or reset USB printing port assignments (e.g., shifting from USB001 to USB002), leaving print jobs stuck in the queue.',
    },
    {
      question: 'How do I check if Windows replaced my Bixolon driver with a generic one?',
      answer: 'Open Control Panel > Devices and Printers, right-click your Bixolon printer, select Printer Properties, and open the Advanced tab. If the Driver dropdown does not list your exact Bixolon model name, Windows substituted a generic driver.',
    },
    {
      question: 'What is the cleanest way to restore a Bixolon printer after a Windows Update?',
      answer: 'Unplug the printer’s USB cable, uninstall the Bixolon driver package from Settings > Apps, remove leftover entries in Print Server Properties > Drivers, restart Windows, reinstall the official Bixolon driver as Administrator, and reconnect USB only after setup completes.',
    },
    {
      question: 'Could a Windows Update also break my Bixolon virtual COM port?',
      answer: 'Yes. If your POS software prints to a Virtual COM port (like COM3 or COM4), open Device Manager > Ports (COM & LPT) and verify the Bixolon VCOM port number hasn’t shifted after the update.',
    },
  ],
  'how-to-update-bixolon-printer-firmware': [
    {
      question: 'How do I check my Bixolon printer’s current firmware version before updating?',
      answer: 'Turn the printer off, press and hold the FEED button, and turn the power switch back on. Release FEED once printing starts—the self-test slip displays the exact hardware model and current firmware revision.',
    },
    {
      question: 'What is the #1 mistake that bricks a Bixolon printer during a firmware update?',
      answer: 'Interrupting power or unplugging the USB/Ethernet cable while the status LEDs are flashing during flash memory writes. Always use a direct USB cable (no unpowered hubs) and wait until the printer automatically reboots and returns to steady Ready state.',
    },
    {
      question: 'Can I install firmware from a similar Bixolon model (e.g., SRP-350III on an SRP-350plusIII)?',
      answer: 'No. Firmware files (.fls) are compiled for specific mainboard revisions and printhead configurations. Flashing the wrong variant file can permanently corrupt the bootloader—always match the exact model suffix.',
    },
    {
      question: 'Do I lose my static IP or DIP switch settings after a firmware update?',
      answer: 'Physical DIP switches remain unchanged, but software-configured VMSM parameters (such as print density, baud rate, or static IP) can occasionally reset to factory defaults. Print a self-test page before updating so you have a paper backup of your settings.',
    },
  ],
  'bixolon-printer-showing-offline': [
    {
      question: 'Why does my Bixolon printer say "Offline" even though the power light is green?',
      answer: 'A green power light means the printer hardware is ready, so the disconnect is between Windows and the printer. Common causes include "Use Printer Offline" being checked in the print queue, a stalled Windows Print Spooler, a shifted USB port, or a changed DHCP IP address.',
    },
    {
      question: 'How do I turn off "Use Printer Offline" for a Bixolon printer in Windows?',
      answer: 'Open Control Panel > Devices and Printers, double-click your Bixolon printer to open its print queue, click the "Printer" menu in the top-left corner, and uncheck "Use Printer Offline" (and "Pause Printing" if checked).',
    },
    {
      question: 'Why does restarting the Windows Print Spooler fix an offline Bixolon printer?',
      answer: 'Corrupted or stalled receipt jobs lock the spooler pipeline, causing Windows to mark the device offline. Restarting the Print Spooler service in services.msc and clearing C:\\Windows\\System32\\spool\\PRINTERS releases the lock immediately.',
    },
    {
      question: 'What if my USB Bixolon printer goes offline after the PC wakes from sleep?',
      answer: 'Windows USB Selective Suspend cuts power to idle USB ports during sleep. Disable USB Selective Suspend in Windows Power Options and uncheck "Allow the computer to turn off this device to save power" on USB Root Hubs in Device Manager.',
    },
  ],
  'bixolon-printer-not-showing-up-in-devices': [
    {
      question: 'Why is my Bixolon printer missing from Windows Devices and Printers?',
      answer: 'If Windows does not have the matching Bixolon driver installed yet, it places the plugged-in printer under "Other devices" or "Unspecified" in Device Manager instead of listing it as a ready printer in Devices and Printers.',
    },
    {
      question: 'How can I tell if Windows detects the Bixolon hardware at all?',
      answer: 'Open Device Manager (Win + X > Device Manager) and watch the list while unplugging and reconnecting the USB cable. If the tree refreshes or an "Unknown Device" / "USB Printing Support" entry appears, the cable and port are fine and you only need the proper driver.',
    },
    {
      question: 'Why won’t my Bixolon printer appear automatically on macOS?',
      answer: 'macOS does not include native Plug-and-Play drivers for thermal POS printers. You must install the official Bixolon macOS CUPS driver package first, then manually add the printer in System Settings > Printers & Scanners using the "+" button.',
    },
    {
      question: 'Can a faulty USB cable or unpowered hub prevent device detection?',
      answer: 'Yes. Damaged Type-A to Type-B cables and unpowered desktop USB hubs frequently fail to pass stable 5V USB handshake signals. Always test with a known-good cable plugged directly into a rear motherboard USB port.',
    },
  ],
  'bixolon-printer-blinking-light-meaning': [
    {
      question: 'What does a flashing red Error LED mean on most Bixolon printers?',
      answer: 'A blinking red Error light typically indicates a recoverable mechanical or media fault: the paper roll is empty, the clamshell cover is not clicked shut on both sides, a label gap sensor needs calibration, or the auto-cutter blade is jammed.',
    },
    {
      question: 'What does a blinking green Power or Status LED mean on a Bixolon printer?',
      answer: 'On Bixolon label printers like the XD3-40 and XD5-40, a steadily blinking green light usually means the printer is paused (tap FEED once to resume) or actively receiving print data.',
    },
    {
      question: 'What does it mean when both red and green lights flash simultaneously on a Bixolon printer?',
      answer: 'Synchronized red-and-green blinking typically signals a serious hardware fault—such as an overheated thermal printhead, an incorrect voltage power adapter, or a mainboard memory error. Turn off the printer for 15 minutes and verify you are using the original 24V Bixolon power supply.',
    },
    {
      question: 'Why does the Paper LED stay lit or blink even with a full roll loaded?',
      answer: 'The paper-end sensor or black-mark optical eye is either blocked by paper dust, or the cover microswitch isn’t fully engaged. Clean the sensor window with dry compressed air or isopropyl alcohol and press firmly on both front corners of the lid until it clicks.',
    },
  ],
  'how-to-clean-bixolon-print-head': [
    {
      question: 'What cleaning solution is safe for a Bixolon thermal print head?',
      answer: 'Use only 90% to 99% isopropyl alcohol (IPA) on a lint-free cotton swab or a dedicated thermal printhead cleaning pen. Never use tap water, acetone, window cleaner, or abrasive wipes, which can corrode or scratch the protective glass coating.',
    },
    {
      question: 'How long should I wait before cleaning and powering back on?',
      answer: 'Always power off and unplug the printer, then let the thermal printhead cool for 5–10 minutes before wiping—applying cold alcohol to a hot printhead can cause thermal shock cracks. After cleaning, let the alcohol evaporate completely for 2–3 minutes before closing the lid and powering on.',
    },
    {
      question: 'Why do vertical white streaks still appear after cleaning the printhead?',
      answer: 'If a thorough alcohol cleaning does not remove a razor-sharp vertical white gap that appears in the exact same column on every receipt or label, one or more microscopic thermal heating dots have burned out and the printhead assembly needs replacement.',
    },
    {
      question: 'How often should you clean a Bixolon thermal print head?',
      answer: 'In busy retail or shipping environments, clean the printhead and rubber platen roller every time you replace a label roll or after every 5–10 receipt rolls to prevent adhesive buildup and extend printhead life.',
    },
  ],
  'bixolon-printer-driver-for-windows-11': [
    {
      question: 'Does Windows 11 automatically install the right driver for Bixolon printers?',
      answer: 'Usually no. If you plug in a Bixolon printer before running the official installer, Windows 11 often assigns a generic USB class driver that fails to trigger the auto-cutter, cash drawer kick, or custom label sizes.',
    },
    {
      question: 'How do I install a Bixolon driver cleanly on Windows 11?',
      answer: 'Unplug the printer’s USB cable first, download the exact Windows 11 (64-bit) Unified Driver for your model from Bixolon’s website, right-click the installer to Run as Administrator, select your model and interface, and reconnect the USB cable only when prompted.',
    },
    {
      question: 'Will a Windows 10 Bixolon driver work on Windows 11?',
      answer: 'Many recent Bixolon Unified Windows Drivers explicitly list Windows 10 and Windows 11 together, which work fine. However, older legacy Windows 7/8 drivers can fail Windows 11 Core Isolation / Memory Integrity checks—always grab the latest unified release.',
    },
    {
      question: 'How do I configure paper width and auto-cutter settings after installing on Windows 11?',
      answer: 'Go to Settings > Bluetooth & devices > Printers & scanners, select your Bixolon printer, open Printing preferences, and set your exact paper width (e.g., 80mm receipt or 4x6 label) along with full/partial cutter behavior under the Document Settings tab.',
    },
  ],
};

async function main() {
  const targetSlugs = Object.keys(FAQ_UPDATES);
  const articles = await prisma.article.findMany({
    where: { slug: { in: targetSlugs }, status: 'published' },
    select: {
      id: true,
      slug: true,
      title: true,
      faqs: true,
      brand: { select: { slug: true } },
      category: { select: { slug: true } },
    },
  });

  const authors = await prisma.author.findMany({
    select: { id: true, slug: true, name: true, linkedinUrl: true, twitterUrl: true, credentialsUrl: true },
  });

  // Save reversible backup
  fs.mkdirSync(path.dirname(BACKUP_PATH), { recursive: true });
  fs.writeFileSync(
    BACKUP_PATH,
    JSON.stringify(
      {
        articles: articles.map((a) => ({ id: a.id, slug: a.slug, oldFaqs: a.faqs })),
        authors,
      },
      null,
      2
    )
  );
  console.log(`Backup saved to ${BACKUP_PATH}`);

  // 1. Update all 15 articles' FAQs via raw SQL (preserving publishedAt, reviewedAt, updatedAt)
  const revalPaths: string[] = [];
  for (const a of articles) {
    const newFaqs = JSON.stringify(FAQ_UPDATES[a.slug]);
    await prisma.$executeRaw`
      UPDATE "Article"
      SET "faqs" = ${newFaqs}
      WHERE "id" = ${a.id}
    `;
    const p = `/${a.brand?.slug}/${a.category?.slug}/${a.slug}`;
    revalPaths.push(p);
    console.log(`  Updated FAQs (${FAQ_UPDATES[a.slug].length} Q&As): ${p}`);
  }
  console.log(`\nUpdated ${articles.length}/15 generic FAQ articles.`);

  // 2. Clear dead fictional LinkedIn & Twitter URLs from Author table
  const clearedAuthors = await prisma.author.updateMany({
    data: {
      linkedinUrl: null,
      twitterUrl: null,
    },
  });
  console.log(`Cleared dead linkedinUrl & twitterUrl on ${clearedAuthors.count} authors.`);
  for (const auth of authors) {
    revalPaths.push(`/author/${auth.slug}`);
  }
  revalPaths.push('/about', '/');

  console.log('\nPaths to revalidate after deploy:', JSON.stringify(revalPaths));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
