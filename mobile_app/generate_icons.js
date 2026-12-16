const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

async function generateIcons() {
  const svgPath = path.join(__dirname, 'public', 'logo.svg');
  const publicDir = path.join(__dirname, 'public');

  if (!fs.existsSync(svgPath)) {
    console.error('logo.svg topilmadi!');
    process.exit(1);
  }

  const svgBuffer = fs.readFileSync(svgPath);

  console.log('Generating PWA icons...');

  // 1. pwa-192x192.png
  await sharp(svgBuffer)
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-192x192.png'));
  console.log('  ✅ pwa-192x192.png created');

  // 2. pwa-512x512.png
  await sharp(svgBuffer)
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-512x512.png'));
  console.log('  ✅ pwa-512x512.png created');

  // 3. maskable-icon-512x512.png (padded for safe zone)
  await sharp(svgBuffer)
    .resize(410, 410) // 80% size for maskable safe zone
    .extend({
      top: 51,
      bottom: 51,
      left: 51,
      right: 51,
      background: '#0E7C86'
    })
    .png()
    .toFile(path.join(publicDir, 'maskable-icon-512x512.png'));
  console.log('  ✅ maskable-icon-512x512.png created');

  // 4. apple-touch-icon.png (180x180, SHAFFOFSIZ #0E7C86 fon)
  await sharp(svgBuffer)
    .resize(180, 180)
    .flatten({ background: '#0E7C86' }) // non-transparent
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('  ✅ apple-touch-icon.png created (180x180, non-transparent)');

  // 5. favicon.ico / favicon.svg
  await sharp(svgBuffer)
    .resize(64, 64)
    .png()
    .toFile(path.join(publicDir, 'favicon.png'));
  console.log('  ✅ favicon.png created');

  console.log('🎉 Barcha iconlar muvaffaqiyatli yaratildi!');
}

generateIcons().catch((err) => {
  console.error('Error generating icons:', err);
  process.exit(1);
});

