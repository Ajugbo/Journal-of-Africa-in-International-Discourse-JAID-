import path from 'node:path';
import yauzl from 'yauzl';

const DOC_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function hasRequiredDocxEntries(buffer) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, autoClose: true }, (error, zip) => {
      if (error) return resolve(false);
      let contentTypes = false;
      let documentXml = false;
      zip.on('error', reject);
      zip.on('entry', (entry) => {
        if (entry.fileName === '[Content_Types].xml') contentTypes = true;
        if (entry.fileName === 'word/document.xml') documentXml = true;
        zip.readEntry();
      });
      zip.on('end', () => resolve(contentTypes && documentXml));
      zip.readEntry();
    });
  });
}

export async function isAllowedManuscript(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension === '.doc') return file.buffer.subarray(0, 8).equals(DOC_SIGNATURE);
  if (extension === '.docx' && file.buffer.subarray(0, 4).equals(ZIP_SIGNATURE)) {
    return hasRequiredDocxEntries(file.buffer);
  }
  return false;
}

export function safeOriginalFilename(filename) {
  return path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'manuscript';
}
