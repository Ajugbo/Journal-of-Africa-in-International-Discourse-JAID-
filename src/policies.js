export const policies = {
  'peer-review': {
    title: 'Double-anonymous peer review',
    sections: [
      { heading: 'Initial assessment', paragraphs: [
        'The editorial team checks submissions for fit with the journal’s aims, completeness, originality, and compliance with the author guidelines. A submission may be declined at this stage if it is outside the journal’s scope or cannot be reviewed responsibly.',
        'Submissions that proceed are assessed through double-anonymous peer review: reviewers are not told the authors’ identities, and authors are not told reviewers’ identities.'
      ] },
      { heading: 'Anonymity and reviewer selection', paragraphs: [
        'Authors must remove identifying details from the manuscript and document properties. Editors select reviewers with relevant expertise and ask them to disclose conflicts of interest before accepting an assignment.',
        'Reviewers must treat manuscripts and review materials as confidential, provide evidence-based assessments, and avoid using unpublished work for their own benefit. Editors may redact identifying details from reports before sharing them.'
      ] },
      { heading: 'Editorial decisions', paragraphs: [
        'Editors consider the manuscript, reviewer reports, relevance to the journal, and any ethical concerns. Possible outcomes include rejection, revision, or acceptance. Reviewers advise; the editor makes and records the decision.',
        'An editor with a conflict of interest must not manage the submission. Authors may appeal a decision by writing to the journal with a reasoned explanation; an uninvolved editor will consider the appeal where possible.'
      ] }
    ]
  },
  ethics: {
    title: 'Publication ethics and malpractice',
    sections: [
      { heading: 'Authors and research integrity', paragraphs: [
        'Authors must submit original work, accurately report methods and findings, credit relevant sources, agree to the submitted version, disclose competing interests, and identify funding and material assistance.',
        'Research involving human participants, personal data, or communities must follow applicable ethical requirements. Authors must obtain required ethics review and informed consent and protect participants from avoidable harm. The editorial team may request supporting information.'
      ] },
      { heading: 'Editors and reviewers', paragraphs: [
        'Editors and reviewers must protect confidential submissions, disclose conflicts, evaluate work fairly, and not use unpublished material for personal advantage. Editorial decisions must be based on scholarly merit and the journal’s scope, not an author’s identity or ability to pay.',
        'Suspected fabrication, falsification, plagiarism, duplicate publication, undisclosed conflicts, or other misconduct will be assessed fairly and confidentially. The journal may seek an author response, consult appropriate institutions, reject or suspend a submission, or correct the scholarly record.'
      ] },
      { heading: 'Concerns', paragraphs: [
        'Concerns about research or publication conduct may be sent through the journal’s contact page. The editor will document the concern, assess available evidence, and provide affected parties an opportunity to respond.'
      ] }
    ]
  },
  copyright: {
    title: 'Copyright and licensing',
    sections: [
      { heading: 'Author rights', paragraphs: [
        'Authors retain copyright in their work. By submitting, authors confirm that they have the right to grant the permissions needed for peer review and publication.',
        'On publication, articles are made available under the Creative Commons Attribution 4.0 International licence (CC BY 4.0). Reusers may share and adapt the work provided they give appropriate attribution, link to the licence, and indicate changes.'
      ] },
      { heading: 'Third-party material', paragraphs: [
        'Authors are responsible for obtaining permission to reproduce third-party material where permission is required, and for crediting that material. Any material with a different rights status must be clearly identified.'
      ] }
    ]
  },
  corrections: {
    title: 'Corrections and retractions',
    sections: [
      { heading: 'Maintaining the record', paragraphs: [
        'The journal will investigate credible concerns about published work and give authors an opportunity to respond. Where a published article contains an error that does not invalidate its findings, the journal may publish a dated correction linked to the article.',
        'Where findings are unreliable, publication was unethical, or serious misconduct is established, the journal may retract the article. A retraction notice will identify the affected work and explain the reason to the extent that privacy and legal obligations allow.'
      ] },
      { heading: 'Visibility and process', paragraphs: [
        'Published corrections and retraction notices will be linked to the original article, and the article record will be clearly marked. The journal will preserve the publication history rather than silently removing the scholarly record.',
        'Requests should be sent through the journal’s contact page with the article citation and supporting information. The editor will assess the evidence and record the decision.'
      ] }
    ]
  },
  archiving: {
    title: 'Archiving and preservation',
    sections: [
      { heading: 'Published material', paragraphs: [
        'The journal intends to preserve published articles, issue records, and associated metadata and to maintain durable backups. Public articles are designed to have stable, crawlable URLs.',
        'The preservation service or repository has not yet been selected. The journal will not claim participation in an external preservation network until an arrangement is active and verified.'
      ] },
      { heading: 'Continuity', paragraphs: [
        'The editorial team will maintain access to publication files and metadata independently of the public website hosting provider and document a recovery process. The preservation arrangements will be updated when a named service is confirmed.'
      ] }
    ]
  },
  'ai-use': {
    title: 'Use of artificial intelligence',
    sections: [
      { heading: 'Author disclosure', paragraphs: [
        'Authors remain responsible for the accuracy, originality, citations, and integrity of their submissions. They must disclose material use of generative AI or automated tools in research, analysis, translation, or writing, including the tool and how it was used.',
        'AI tools cannot be listed as authors. Authors must verify generated material, citations, translations, and data, and must not upload confidential or identifiable participant information to tools without appropriate permission.'
      ] },
      { heading: 'Editorial use', paragraphs: [
        'Editors and reviewers must not upload confidential manuscripts or review materials to public AI systems. Any permitted tool use must protect confidentiality, be checked by a human, and not replace independent editorial judgment.'
      ] }
    ]
  },
  privacy: {
    title: 'Privacy notice',
    sections: [
      { heading: 'Information collected', paragraphs: [
        'For submissions, the journal collects the corresponding author’s name, email, country of residence, optional institution, manuscript file, and required declarations. Editors may add review, decision, and payment-administration records.',
        'The journal uses this information to administer submissions, communicate editorial decisions, arrange peer review, meet publication and accounting obligations, and protect the submission process from abuse.'
      ] },
      { heading: 'Access, service providers, and retention', paragraphs: [
        'Manuscripts are private and available only to authorized editorial users and assigned reviewers. Hosting, database, file storage, email, and payment providers may process information only as needed to provide their services.',
        'The journal will retain records only as needed for editorial, publication, legal, and accounting purposes. A specific retention schedule and privacy contact must be approved before launch; see the setup checklist.'
      ] },
      { heading: 'Choices and security', paragraphs: [
        'Authors may request access to or correction of their personal information by contacting the journal. The journal will apply reasonable access controls, encrypted connections, private file storage, and limited retention, but no internet service can guarantee absolute security.'
      ] }
    ]
  },
  'fee-waivers': {
    title: 'Fee waivers and refunds',
    sections: [
      { heading: 'Waiver requests', paragraphs: [
        'No fee is required to submit or undergo peer review. Authors may request an acceptance-fee waiver by explaining their circumstances to the editor. Payment ability must not influence peer review or the acceptance decision.',
        'Specific eligibility criteria have not yet been adopted. Until the journal approves them, the editor will consider requests individually and record the reason for each decision.'
      ] },
      { heading: 'Refunds', paragraphs: [
        'If a payment was made in error, duplicated, or the journal cannot publish an accepted article for reasons attributable to the journal, the author may request a refund. The editor will review the circumstances and communicate a decision.',
        'The journal will not promise a refund for every circumstance until a complete refund schedule is approved. See the setup checklist before accepting live payments.'
      ] }
    ]
  }
};

export function getPolicies(site) {
  const result = structuredClone(policies);
  if (site.preservationService) {
    result.archiving.sections[0].paragraphs[1] =
      `Published content is preserved through ${site.preservationService}. The journal will keep this information current while the arrangement remains active.`;
  }
  if (site.privacyRetentionSchedule) {
    result.privacy.sections[1].paragraphs[1] =
      `The journal follows this approved retention schedule: ${site.privacyRetentionSchedule}`;
  }
  if (site.waiverCriteria) {
    result['fee-waivers'].sections[0].paragraphs[1] =
      `Waiver requests are assessed using these approved criteria: ${site.waiverCriteria}. Payment ability does not influence peer review or the acceptance decision.`;
  }
  if (site.refundTerms) {
    result['fee-waivers'].sections[1].paragraphs[1] =
      `The approved refund terms are: ${site.refundTerms}. Authors may request review of a decision through the journal’s contact page.`;
  }
  return result;
}
