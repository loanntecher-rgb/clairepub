import { strToU8, zlibSync } from 'fflate';
import type { EpubFileEntry } from '../types/epub';
import { writeEpubZip } from './zip-io';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(4 + 4 + data.length + 4);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * Generate a genuine, browser-renderable RGB PNG on the fly using fflate's zlibSync.
 * Using level=0 produces a valid uncompressed PNG (~530 KB for 420x420) without bloating the JS bundle.
 */
function createSyntheticPng(
  width: number,
  height: number,
  level: 0 | 6,
  variant: 'chart' | 'heavy-photo',
): Uint8Array {
  const rowBytes = 1 + width * 3;
  const raw = new Uint8Array(height * rowBytes);

  for (let y = 0; y < height; y++) {
    const rowStart = y * rowBytes;
    raw[rowStart] = 0; // PNG filter type: None
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      if (variant === 'chart') {
        // Clean editorial bar-chart graphic (contrast ratios 2.5 vs 4.5 vs 7.0)
        const inBar1 = x >= 24 && x <= 68 && y >= 78 && y <= 118;
        const inBar2 = x >= 92 && x <= 136 && y >= 50 && y <= 118;
        const inBar3 = x >= 160 && x <= 204 && y >= 22 && y <= 118;
        const axis = y === 119 || x === 16;
        if (axis) {
          raw[px] = 32;
          raw[px + 1] = 44;
          raw[px + 2] = 62;
        } else if (inBar1) {
          raw[px] = 176;
          raw[px + 1] = 88;
          raw[px + 2] = 74;
        } else if (inBar2) {
          raw[px] = 42;
          raw[px + 1] = 108;
          raw[px + 2] = 148;
        } else if (inBar3) {
          raw[px] = 28;
          raw[px + 1] = 112;
          raw[px + 2] = 78;
        } else {
          raw[px] = 247;
          raw[px + 1] = 246;
          raw[px + 2] = 242;
        }
      } else {
        // Editorial warm paper & architectural gradient illustration (heavy > 500 KiB uncompressed)
        const r = Math.min(255, Math.round(32 + (x / width) * 165));
        const g = Math.min(255, Math.round(52 + (y / height) * 135));
        const b = Math.min(255, Math.round(92 + ((x + y) / (width + height)) * 110));
        raw[px] = r;
        raw[px + 1] = g;
        raw[px + 2] = b;
      }
    }
  }

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  const idatPayload = zlibSync(raw, { level });
  const ihdr = makePngChunk('IHDR', ihdrData);
  const idat = makePngChunk('IDAT', idatPayload);
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(signature.length + ihdr.length + idat.length + iend.length);
  let offset = 0;
  out.set(signature, offset);
  offset += signature.length;
  out.set(ihdr, offset);
  offset += ihdr.length;
  out.set(idat, offset);
  offset += idat.length;
  out.set(iend, offset);
  return out;
}

function addEntry(
  files: Map<string, EpubFileEntry>,
  path: string,
  data: Uint8Array,
  mediaType: string,
): void {
  files.set(path, {
    path,
    data,
    size: data.byteLength,
    mediaType,
    compressionMethod: path === 'mimetype' ? 0 : 8,
    entryIndex: files.size,
    localHeaderOffset: 0,
    extraFieldLength: 0,
  });
}

/**
 * Generate a realistic, strictly OCF-valid EPUB 3 demonstration book on the fly in memory.
 *
 * Intentionally contains 12 real editorial accessibility & sobriety anomalies:
 *  1. Missing lang / xml:lang on <html> (mechanical: fix-html-lang)
 *  2. Empty / missing <title> on chapters (mechanical: fix-doc-title)
 *  3. epub:type without matching DPUB-ARIA role (mechanical: fix-epub-type-aria)
 *  4. Heading level skip h1 -> h3 (mechanical: fix-heading-levels)
 *  5. Missing <nav epub:type="landmarks"> in nav.xhtml (mechanical: fix-nav-landmarks)
 *  6. Data table without <th scope="col"> (mechanical: fix-table-headers)
 *  7. <img> missing alt attribute (Alt-Text Studio)
 *  8. <img> with filename as alt text ("courbe-contraste.png") (Alt-Text Studio)
 *  9. Unmarked decorative ornament <img> (alt="" without role="presentation") (Alt-Text Studio)
 * 10. Generic link text "cliquez ici" (Editorial review)
 * 11. Insufficient CSS color contrast (.note-marge #9c9c9c on #ffffff = 2.74:1 < 4.5:1)
 * 12. Missing schema:* & dcterms:conformsTo metadata in content.opf (Metadata & ONIX 196)
 * 13. Heavy image > 500 KiB (photo-edition-hd.png ~518 KiB) (Qualebook Sobriety)
 *
 * After applying mechanical fixes, ALL mechanical anomalies drop cleanly to 0.
 */
export function createDemoEpubBytes(): Uint8Array {
  const files = new Map<string, EpubFileEntry>();

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

  // Anomaly #12: Valid EPUB 3 OPF with dc:* metadata, but missing all schema:* and dcterms:conformsTo metadata
  const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="fr">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">urn:uuid:clairepub-demo-2026-001</dc:identifier>
    <dc:title>L’Édition Numérique Accessible — Guide Pratique (Démo)</dc:title>
    <dc:creator>Collectif ClairEPUB</dc:creator>
    <dc:language>fr</dc:language>
    <dc:publisher>Éditions de Démonstration ClairEPUB</dc:publisher>
    <dc:rights>CC BY-SA 4.0 — Fichier de démonstration libre</dc:rights>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="css" href="styles/book.css" media-type="text/css"/>
    <item id="ch1" href="text/chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="text/chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="img-schema" href="images/schema-eaa.svg" media-type="image/svg+xml"/>
    <item id="img-fleuron" href="images/fleuron.svg" media-type="image/svg+xml"/>
    <item id="img-chart" href="images/courbe-contraste.png" media-type="image/png"/>
    <item id="img-heavy" href="images/photo-edition-hd.png" media-type="image/png"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>
`;

  // Anomalies in nav.xhtml: missing role="doc-toc" on toc nav, missing landmarks nav, missing lang/xml:lang
  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <title>Table des matières</title>
  <link rel="stylesheet" type="text/css" href="styles/book.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table des matières</h1>
    <ol>
      <li><a href="text/chapter1.xhtml">Chapitre 1 — Comprendre l’accessibilité EPUB 3</a></li>
      <li><a href="text/chapter2.xhtml">Chapitre 2 — Tableaux, images et conformité EAA</a></li>
    </ol>
  </nav>
</body>
</html>
`;

  // Anomaly #11: Insufficient contrast on .note-marge (#9c9c9c on #ffffff = 2.75:1 < 4.5:1)
  const bookCss = `/* Feuille de style éditoriale de démonstration */
body {
  font-family: Georgia, serif;
  line-height: 1.6;
  color: #1f2429;
  background-color: #ffffff;
  margin: 1.2em;
}

h1, h2, h3 {
  font-family: system-ui, -apple-system, sans-serif;
  color: #16324f;
  line-height: 1.25;
}

.note-marge {
  color: #9c9c9c;
  background-color: #ffffff;
  font-size: 0.95em;
  border-left: 3px solid #cccccc;
  padding-left: 0.75em;
}

table {
  border-collapse: collapse;
  width: 100%;
  margin: 1em 0;
}

th, td {
  border: 1px solid #4a5568;
  padding: 0.45em 0.65em;
  text-align: left;
}
`;

  // Chapter 1 anomalies:
  // - missing lang / xml:lang on <html>
  // - empty <title></title>
  // - epub:type="chapter" and epub:type="footnote" without DPUB-ARIA role
  // - heading skip h1 -> h3
  // - <img> without alt attribute (schema-eaa.svg)
  // - decorative ornament <img> with alt="" without role="presentation" (fleuron.svg)
  // - generic link label "cliquez ici"
  const chapter1Xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <title></title>
  <link rel="stylesheet" type="text/css" href="../styles/book.css"/>
</head>
<body>
  <section epub:type="chapter" id="chap-1">
    <h1>Chapitre 1 — Comprendre l’accessibilité EPUB 3</h1>
    <p>L’Acte européen sur l’accessibilité (EAA) impose que les livres numériques diffusés dans l’Union européenne soient nativement accessibles aux lecteurs empêchés de lire (malvoyants, aveugles, dyslexiques).</p>

    <figure>
      <img src="../images/schema-eaa.svg" width="320" height="140"/>
      <figcaption>Chaîne éditoriale EPUB 3 accessible : structure, textes alternatifs et métadonnées ONIX 196.</figcaption>
    </figure>

    <h3>Les piliers techniques d’un livre lisible par tous</h3>
    <p>Une hiérarchie cohérente des titres, des attributs de langue déclarés et des rôles DPUB-ARIA garantissent une navigation fluide dans Thorium Reader, NVDA et VoiceOver.</p>

    <p class="note-marge">Note éditoriale : ce paragraphe illustre un contraste insuffisant en gris clair sur fond blanc, pénalisant les lecteurs malvoyants.</p>

    <p>Pour consulter la spécification officielle W3C EPUB Accessibility 1.1, <a href="https://www.w3.org/TR/epub-a11y-11/">cliquez ici</a>.</p>

    <p class="ornament"><img src="../images/fleuron.svg" alt="" width="120" height="24"/></p>

    <aside epub:type="footnote" id="fn1">
      <p>1. En France, l’Arcom assure le contrôle réglementaire des livres numériques depuis juin 2025.</p>
    </aside>
  </section>
</body>
</html>
`;

  // Chapter 2 anomalies:
  // - missing lang / xml:lang on <html>
  // - missing <title> element entirely
  // - epub:type="chapter" without role="doc-chapter"
  // - data table without <th> / scope
  // - <img> with filename as alt ("courbe-contraste.png")
  // - heavy <img> > 500 KiB ("photo-edition-hd.png") with valid alt text
  const chapter2Xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <link rel="stylesheet" type="text/css" href="../styles/book.css"/>
</head>
<body>
  <section epub:type="chapter" id="chap-2">
    <h1>Chapitre 2 — Tableaux, images et conformité EAA</h1>
    <p>Les tableaux de données doivent identifier clairement leurs en-têtes afin qu’un lecteur d’écran annonce l’intitulé de chaque colonne lors du parcours des cellules.</p>

    <table>
      <tr>
        <td>Référentiel</td>
        <td>Niveau cible</td>
        <td>Échéance clé</td>
      </tr>
      <tr>
        <td>EPUB Accessibility 1.1 / WCAG 2.1</td>
        <td>Niveau AA</td>
        <td>28 juin 2025 (UE)</td>
      </tr>
      <tr>
        <td>ONIX 3.0 / 3.1 Codelist 196</td>
        <td>Codes 00–99</td>
        <td>Diffusion libraires</td>
      </tr>
      <tr>
        <td>Backlist éditeurs UE</td>
        <td>Conformité ou dérogation</td>
        <td>28 juin 2030</td>
      </tr>
    </table>

    <h2>Contrôle visuel des contrastes et poids des médias</h2>
    <p>Le graphique ci-dessous compare trois niveaux de contraste typographique (2,5:1 insuffisant, 4,5:1 WCAG AA et 7,0:1 WCAG AAA).</p>
    <figure>
      <img src="../images/courbe-contraste.png" alt="courbe-contraste.png" width="240" height="140"/>
      <figcaption>Comparaison des seuils de contraste WCAG 2.1 (AA et AAA).</figcaption>
    </figure>

    <p>Enfin, la sobriété numérique recommande d’optimiser les illustrations lourdes dépassant 500 Ko pour réduire le temps de chargement et l’empreinte environnementale.</p>
    <figure>
      <img src="../images/photo-edition-hd.png" alt="Illustration éditoriale en dégradé bleu et sable utilisée pour illustrer un fichier image non compressé de plus de 500 Ko." width="420" height="420"/>
      <figcaption>Exemple d’image haute définition non optimisée (> 500 Ko).</figcaption>
    </figure>
  </section>
</body>
</html>
`;

  const schemaSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 140" width="320" height="140">
  <rect width="320" height="140" rx="8" fill="#f4f6f8" stroke="#16324f" stroke-width="2"/>
  <rect x="14" y="45" width="84" height="50" rx="6" fill="#16324f"/>
  <text x="56" y="74" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="12">EPUB 3</text>
  <path d="M98 70 L116 70" stroke="#16324f" stroke-width="2"/>
  <rect x="118" y="45" width="84" height="50" rx="6" fill="#2a6c94"/>
  <text x="160" y="74" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="12">Alt-Text</text>
  <path d="M202 70 L220 70" stroke="#16324f" stroke-width="2"/>
  <rect x="222" y="45" width="84" height="50" rx="6" fill="#1c704e"/>
  <text x="264" y="74" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="12">ONIX 196</text>
</svg>
`;

  const fleuronSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24" width="120" height="24">
  <line x1="8" y1="12" x2="46" y2="12" stroke="#5a6577" stroke-width="1.5"/>
  <polygon points="60,4 68,12 60,20 52,12" fill="#16324f"/>
  <line x1="74" y1="12" x2="112" y2="12" stroke="#5a6577" stroke-width="1.5"/>
</svg>
`;

  const chartPng = createSyntheticPng(240, 140, 6, 'chart');
  // 420x420 uncompressed RGB PNG -> ~529,800 bytes (~517 KiB > 500 KiB threshold)
  const heavyPng = createSyntheticPng(420, 420, 0, 'heavy-photo');

  addEntry(files, 'META-INF/container.xml', strToU8(containerXml), 'application/xml');
  addEntry(files, 'OEBPS/content.opf', strToU8(contentOpf), 'application/oebps-package+xml');
  addEntry(files, 'OEBPS/nav.xhtml', strToU8(navXhtml), 'application/xhtml+xml');
  addEntry(files, 'OEBPS/styles/book.css', strToU8(bookCss), 'text/css');
  addEntry(files, 'OEBPS/text/chapter1.xhtml', strToU8(chapter1Xhtml), 'application/xhtml+xml');
  addEntry(files, 'OEBPS/text/chapter2.xhtml', strToU8(chapter2Xhtml), 'application/xhtml+xml');
  addEntry(files, 'OEBPS/images/schema-eaa.svg', strToU8(schemaSvg), 'image/svg+xml');
  addEntry(files, 'OEBPS/images/fleuron.svg', strToU8(fleuronSvg), 'image/svg+xml');
  addEntry(files, 'OEBPS/images/courbe-contraste.png', chartPng, 'image/png');
  addEntry(files, 'OEBPS/images/photo-edition-hd.png', heavyPng, 'image/png');

  return writeEpubZip(files);
}
