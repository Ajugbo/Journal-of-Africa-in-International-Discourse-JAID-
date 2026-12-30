import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';

export async function manuscriptTemplate() {
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({ text: 'Manuscript Title', heading: HeadingLevel.TITLE }),
        new Paragraph({ text: 'Author information (remove from the anonymized manuscript)', heading: HeadingLevel.HEADING_1 }),
        new Paragraph('Names, affiliations, and contact details belong in the submission form, not the review manuscript.'),
        new Paragraph({ text: 'Abstract', heading: HeadingLevel.HEADING_1 }),
        new Paragraph('Enter an abstract of 150–250 words.'),
        new Paragraph({ text: 'Keywords', heading: HeadingLevel.HEADING_1 }),
        new Paragraph('Enter 4–6 keywords.'),
        new Paragraph({ text: 'Main text', heading: HeadingLevel.HEADING_1 }),
        new Paragraph('Use clear section headings. Remove identifying details from the file and document properties.'),
        new Paragraph({ text: 'References', heading: HeadingLevel.HEADING_1 }),
        new Paragraph('Use a consistent author-date citation style and include complete references.'),
        new Paragraph({
          children: [new TextRun({ text: 'JAID editorial template; adapt only after checking the author guidelines.', italics: true })]
        })
      ]
    }]
  });
  return Packer.toBuffer(doc);
}
