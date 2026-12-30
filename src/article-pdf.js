import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';

const require = createRequire(import.meta.url);
const unicodeFont = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');

export function generateArticlePdf(article, journalName) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const pdf = new PDFDocument({
      margin: 56,
      info: {
        Title: article.title,
        Author: (article.authors || []).map((author) => author.name).join(', ')
      }
    });
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.registerFont('JAIDUnicode', unicodeFont);
    pdf.font('JAIDUnicode').fontSize(9).fillColor('#555').text(journalName, { align: 'center' });
    if (article.volume) {
      pdf.text(`Volume ${article.volume}, Number ${article.number} (${article.year})`, { align: 'center' });
    }
    pdf.moveDown(2).fillColor('#111').fontSize(20).text(article.title, { align: 'left' });
    pdf.moveDown().fontSize(11).text((article.authors || []).map((author) => author.name).join(', '));
    pdf.moveDown().fontSize(9).fillColor('#555');
    if (article.doi) pdf.text(`DOI: https://doi.org/${article.doi}`);
    if (article.published_at) pdf.text(`Published: ${new Date(article.published_at).toISOString().slice(0, 10)}`);
    pdf.text('Authors retain copyright. Licensed under Creative Commons Attribution 4.0 International (CC BY 4.0).');
    pdf.moveDown(2).fillColor('#111').fontSize(13).text('Abstract');
    pdf.moveDown(.5).fontSize(10).text(article.abstract, { align: 'justify' });
    if (article.keywords) pdf.moveDown().fontSize(10).text(`Keywords: ${article.keywords}`);
    pdf.moveDown(2).fontSize(13).text('Article');
    pdf.moveDown(.5).fontSize(10).text(article.body, { align: 'justify', paragraphGap: 8 });
    pdf.end();
  });
}
