import { getPolicies } from './policies.js';

export function createPageContent(site) {
  const policies = getPolicies(site);
  return {
    home: {
      title: site.name,
      fields: {
        eyebrow: 'Quarterly · Open access',
        heading: 'Ideas grounded in Africa’s realities. Scholarship that seeks solutions.',
        intro: `${site.name} is an open access, peer-reviewed journal for African scholars and scholars of African affairs, including students and practitioners inside and outside academia.`,
        callTitle: 'Call for Papers',
        callKicker: 'Now welcoming submissions',
        callBody: 'Share rigorous, solution-oriented scholarship on real-world African issues. JAID publishes quarterly, with occasional special issues.',
        callLink: 'Read the author guidelines',
        subjectsTitle: 'Subject areas',
        subjectsKicker: 'Wide-ranging perspectives',
        subjectsBody: 'Humanities, social sciences, and interdisciplinary work on African societies, histories, politics, economies, cultures, and global connections.',
        subjectsLink: 'Explore our aims and scope',
        submitTitle: 'How to submit',
        submitKicker: 'A clear path to publication',
        submitBody: 'Prepare an anonymized Word manuscript, review the checklist, and submit securely. There is no fee to submit.',
        submitLink: 'Prepare your submission',
        feesTitle: 'Fees',
        feesKicker: 'Transparent publication charges',
        feesBody: `Fees are charged only after acceptance. The Nigeria fee is NGN ${Number(site.fees.nigeriaNgn).toLocaleString('en-NG')}; the international USD fee is announced when confirmed.`,
        feesLink: 'View fees and waiver details',
        specialIssueTitle: 'Special Issue: African Concepts and Theory-Building',
        specialIssueKicker: 'Special issue call',
        specialIssueBody: 'We invite original concept papers that define a concept, show the theories it builds on, explain how it differs from existing ideas, and apply it to a real African problem.',
        specialIssueDetails: 'Special-issue submissions are peer reviewed like other articles. No deadline has been announced.',
        specialIssueLink: 'Read the author guidelines',
        discoverTitle: 'Discover the journal'
      }
    },
    about: {
      title: 'Aims and scope',
      fields: {
        heading: 'Aims and scope',
        paragraphs: [
          `${site.name} is an open access, peer-reviewed journal for African scholars and scholars of African affairs, especially those working outside academia, while welcoming university students at every level and all others with a scholarly interest in African affairs.`,
          'The journal publishes humanities, social science, and interdisciplinary scholarship on Africa. Submissions must engage with real-world issues affecting African people, institutions, states, or societies and must make a clear contribution toward understanding those issues and proposing solutions.',
          'JAID welcomes original research, critical essays, policy-relevant analyses, and book reviews. Comparative and cross-regional work is welcome where it engages African scholarship and addresses African contexts directly.',
          'The journal publishes quarterly, with occasional special issues. There are no fees to submit or to read published work. An acceptance fee is charged only after a manuscript has been accepted; see Fees.'
        ]
      }
    },
    'editorial-board': {
      title: 'Editorial board',
      fields: {
        heading: 'Editorial board',
        emptyMessage: 'Editorial board information will be published when members have confirmed their consent to be listed.'
      }
    },
    'current-issue': {
      title: 'Current issue',
      fields: {
        heading: 'Current issue',
        emptyMessage: 'No issue has been published yet. Please see the Call for Papers.'
      }
    },
    archive: {
      title: 'Archive',
      fields: {
        heading: 'Archive',
        noResults: 'No matching published material was found.'
      }
    },
    'author-guidelines': {
      title: 'Author guidelines',
      fields: {
        heading: 'Author guidelines',
        scopeHeading: 'Scope and contribution',
        scopeText: 'Submissions should address a real-world issue affecting Africa, demonstrate scholarly engagement with relevant literature and perspectives, and explain their contribution to understanding the issue or developing solutions.',
        submissionHeading: 'What to submit',
        submissionText: 'Submit an anonymized Microsoft Word (.doc or .docx) manuscript. Include an abstract, keywords, main text, and references. Remove author names, affiliations, acknowledgements, and identifying document properties from the review file. Supply author details and declarations in the submission form instead.',
        downloadsText: 'Use the manuscript template and complete the anonymisation checklist. The signed author agreement is required before publication, not at submission.',
        reviewHeading: 'Review',
        reviewText: 'Submissions are screened for scope and completeness. Suitable manuscripts are sent for double-anonymous peer review. Authors and reviewers should not be able to identify each other through the manuscript or review correspondence.',
        specialIssueHeading: 'Special issue: African Concepts and Theory-Building',
        specialIssueText: 'The journal invites original concept papers that define a concept, show the theories it builds on, explain how it differs from existing ideas, and apply it to a real African problem. Special-issue papers are peer reviewed like other articles. No deadline has been announced.',
        declarationsHeading: 'Declarations',
        declarationsText: 'Authors must confirm that the work is original, not under consideration elsewhere, that all listed authors approve the submission, that competing interests are disclosed, and that research involving people or sensitive data has appropriate ethical review and consent.',
        feesHeading: 'Fees',
        feesText: 'No fee is charged at submission. An acceptance fee is payable only after a final editorial acceptance. See Fees.'
      }
    },
    fees: {
      title: 'Fees, waivers, and refunds',
      fields: {
        heading: 'Fees, waivers, and refunds',
        intro: 'No submission or review fee is charged. An acceptance fee is charged only after a manuscript is accepted, and publication is not delayed because of an unpaid fee while a manuscript is under review.',
        residenceText: 'The editor verifies the author’s country of residence and currency before issuing a secure Paystack payment link. No USD payment link is sent until the USD fee is set and test payments are verified.',
        waiversText: 'Authors may request a waiver or refund under the journal’s fee waiver and refund policy. A fee does not influence editorial decisions.'
      }
    },
    submit: {
      title: 'Submit a manuscript',
      fields: {
        heading: 'Manuscript submission',
        intro: 'No fee is charged when you submit. Manuscripts must be .doc or .docx and no larger than 15 MB. Please anonymize the manuscript before uploading.',
        declarationIntro: 'Review the author guidelines, anonymisation checklist, manuscript template, and privacy policy first.'
      }
    },
    contact: {
      title: 'Contact',
      fields: {
        heading: 'Contact JAID',
        noEmail: 'The journal’s contact address has not yet been announced.',
        instructions: 'For manuscript questions, please include your submission reference number if you have one. Do not send manuscript files by email; use the secure submission form.'
      }
    },
    ...Object.fromEntries(Object.entries(policies).map(([slug, policy]) => [
      `policy:${slug}`,
      { title: policy.title, fields: structuredClone(policy) }
    ]))
  };
}

function flatten(value, prefix = '', entries = []) {
  if (typeof value === 'string') {
    entries.push({ name: prefix, value });
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => flatten(item, `${prefix}.${index}`, entries));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, entries);
    }
  }
  return entries;
}

function setPath(target, path, value) {
  const segments = path.split('.');
  let cursor = target;
  for (const segment of segments.slice(0, -1)) cursor = cursor[segment];
  cursor[segments.at(-1)] = value;
}

export function listEditablePages(contentMap) {
  return Object.entries(contentMap).map(([key, page]) => ({
    key,
    title: page.title,
    fields: flatten(page.fields)
  }));
}

export function flatFieldValues(fields) {
  return Object.fromEntries(flatten(fields).map(({ name, value }) => [name, value]));
}

export function validatePageFields(page, submittedFields) {
  const validationError = (message) => Object.assign(new Error(message), { status: 400 });
  if (!submittedFields || typeof submittedFields !== 'object' || Array.isArray(submittedFields)) {
    throw validationError('Page content is missing.');
  }
  const allowed = flatten(page.fields);
  const allowedNames = new Set(allowed.map(({ name }) => name));
  const suppliedNames = Object.keys(submittedFields);
  if (suppliedNames.length !== allowed.length || suppliedNames.some((name) => !allowedNames.has(name))) {
    throw validationError('Page fields do not match the selected page. Reload and try again.');
  }
  const updatedFields = structuredClone(page.fields);
  for (const { name, value: oldValue } of allowed) {
    const value = submittedFields[name];
    if (typeof value !== 'string' || value.length > 8000) {
      throw validationError(`“${name}” must be text no longer than 8,000 characters.`);
    }
    if (/<\s*\/?\s*[a-z][^>]*>/i.test(value)) {
      throw validationError('Page content accepts plain text only; HTML markup is not allowed.');
    }
    if (value !== oldValue) setPath(updatedFields, name, value);
  }
  return updatedFields;
}
