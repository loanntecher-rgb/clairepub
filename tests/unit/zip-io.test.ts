import { strFromU8, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  EPUB_MIMETYPE_VALUE,
  inspectEpubZipBytes,
  readZipEntries,
  writeEpubZip,
} from '../../src/core/zip-io';
import type { EpubFileEntry } from '../../src/types/epub';

function makeFileMap(entries: Record<string, string>): Map<string, EpubFileEntry> {
  const map = new Map<string, EpubFileEntry>();
  let idx = 0;
  for (const [path, content] of Object.entries(entries)) {
    const data = strToU8(content);
    map.set(path, {
      path,
      data,
      size: data.byteLength,
      compressionMethod: path === 'mimetype' ? 0 : 8,
      entryIndex: idx++,
      localHeaderOffset: 0,
      extraFieldLength: 0,
    });
  }
  return map;
}

describe('zip-io (strict EPUB OCF 3.3 binary compliance)', () => {
  it('writes mimetype at offset 0, uncompressed (STORE), zero extra field, exact 20 bytes', () => {
    const files = makeFileMap({
      'OEBPS/chapter1.xhtml': '<html/>',
      'META-INF/container.xml': '<container/>',
      // Deliberately provide malformed mimetype in input map; writeEpubZip must enforce strict OCF
      mimetype: 'application/epub+zip\n',
    });

    const bytes = writeEpubZip(files);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Direct raw byte verification of Local File Header at offset 0
    expect(dv.getUint32(0, true)).toBe(0x04034b50); // PK\x03\x04
    expect(dv.getUint16(8, true)).toBe(0); // Compression method 0 = STORE
    expect(dv.getUint16(26, true)).toBe(8); // Filename length = 8 ("mimetype")
    expect(dv.getUint16(28, true)).toBe(0); // Extra field length = 0
    expect(strFromU8(bytes.subarray(30, 38))).toBe('mimetype');
    expect(strFromU8(bytes.subarray(38, 58))).toBe(EPUB_MIMETYPE_VALUE);

    const inspection = inspectEpubZipBytes(bytes);
    expect(inspection.isStrictOcfValid).toBe(true);
    expect(inspection.hasMimetype).toBe(true);
    expect(inspection.isFirstEntry).toBe(true);
    expect(inspection.isAtOffsetZero).toBe(true);
    expect(inspection.isUncompressed).toBe(true);
    expect(inspection.hasNoExtraField).toBe(true);
    expect(inspection.hasExactContent).toBe(true);
    expect(inspection.compressionMethod).toBe(0);
    expect(inspection.extraFieldLength).toBe(0);
  });

  it('detects compressed mimetype (DEFLATE method 8)', () => {
    const badZip = zipSync({
      mimetype: [strToU8(EPUB_MIMETYPE_VALUE), { level: 6 }],
      'META-INF/container.xml': [strToU8('<container/>'), { level: 6 }],
    });

    const inspection = inspectEpubZipBytes(badZip);
    expect(inspection.hasMimetype).toBe(true);
    expect(inspection.isFirstEntry).toBe(true);
    expect(inspection.isAtOffsetZero).toBe(true);
    expect(inspection.isUncompressed).toBe(false);
    expect(inspection.compressionMethod).toBe(8);
    expect(inspection.isStrictOcfValid).toBe(false);
  });

  it('detects misplaced mimetype (not first entry / not offset 0)', () => {
    const badZip = zipSync({
      'META-INF/container.xml': [strToU8('<container/>'), { level: 6 }],
      mimetype: [strToU8(EPUB_MIMETYPE_VALUE), { level: 0 }],
    });

    const inspection = inspectEpubZipBytes(badZip);
    expect(inspection.hasMimetype).toBe(true);
    expect(inspection.isFirstEntry).toBe(false);
    expect(inspection.isAtOffsetZero).toBe(false);
    expect(inspection.isUncompressed).toBe(true);
    expect(inspection.isStrictOcfValid).toBe(false);
  });

  it('detects missing mimetype and trailing newline in mimetype', () => {
    const missingZip = zipSync({
      'META-INF/container.xml': [strToU8('<container/>'), { level: 6 }],
    });
    const missingInspection = inspectEpubZipBytes(missingZip);
    expect(missingInspection.hasMimetype).toBe(false);
    expect(missingInspection.isStrictOcfValid).toBe(false);

    const newlineZip = zipSync({
      mimetype: [strToU8(`${EPUB_MIMETYPE_VALUE}\n`), { level: 0 }],
    });
    const newlineInspection = inspectEpubZipBytes(newlineZip);
    expect(newlineInspection.hasMimetype).toBe(true);
    expect(newlineInspection.hasExactContent).toBe(false);
    expect(newlineInspection.isStrictOcfValid).toBe(false);
  });

  it('detects non-zero extra field on mimetype Local File Header', () => {
    const withExtraZip = zipSync({
      mimetype: [
        strToU8(EPUB_MIMETYPE_VALUE),
        { level: 0, extra: { 0x5455: new Uint8Array([1, 2, 3, 4]) } },
      ],
    });

    const inspection = inspectEpubZipBytes(withExtraZip);
    expect(inspection.hasMimetype).toBe(true);
    expect(inspection.hasNoExtraField).toBe(false);
    expect((inspection.extraFieldLength ?? 0) > 0).toBe(true);
    expect(inspection.isStrictOcfValid).toBe(false);
  });

  it('round-trips files via writeEpubZip and readZipEntries preserving content and compression', () => {
    const original = makeFileMap({
      'META-INF/container.xml': '<container version="1.0"/>',
      'OEBPS/content.opf': '<package version="3.0"/>',
      'OEBPS/text/ch1.xhtml': '<html><body><p>Accent : été &amp; œuvre</p></body></html>',
    });

    const bytes = writeEpubZip(original);
    const entries = readZipEntries(bytes);

    expect(entries.has('mimetype')).toBe(true);
    expect(entries.get('mimetype')?.entryIndex).toBe(0);
    expect(entries.get('mimetype')?.compressionMethod).toBe(0);
    expect(entries.get('OEBPS/text/ch1.xhtml')?.compressionMethod).toBe(8);
    expect(strFromU8(entries.get('OEBPS/text/ch1.xhtml')!.data)).toContain('Accent : été &amp; œuvre');
  });
});
