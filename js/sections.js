// The site's sections, in reading order.
// `block: true` puts a block for the section on the home table.
// `single: true` shows the whole section as one entry instead of one entry per item.
// `shape` is the part that stands for each entry on the table (see js/lab/blocks.js).
export const SECTIONS = [
    { id: 'about', title: 'About', block: true, single: true },
    { id: 'experience', shape: 'cylinder', title: 'Experience', block: true },
    { id: 'projects', shape: 'hex', title: 'Projects', block: true },
    { id: 'education', shape: 'cylinder', title: 'Education', block: true },
    { id: 'skills', title: 'Skills', block: true, single: true },
    { id: 'open-source', shape: 'cube', title: 'Open Source', block: true },
    { id: 'competitions', shape: 'cylinder', title: 'Competitions', block: true },
    { id: 'certifications', shape: 'cube', title: 'Certifications' },
    { id: 'awards', shape: 'hex', title: 'Awards' },
    { id: 'extracurricular', shape: 'cylinder', title: 'Extracurricular' },
    { id: 'contact', title: 'Contact', block: true, single: true }
];

// One entry per item inside a section, in document order.
export const ENTRY_SELECTOR = '.exp-item, .edu-item, .project-item, .cert-item, .award-item, .vol-item, .skills-category';
export const ENTRY_TITLE = '.project-title, .exp-role, .edu-school, .cert-title, .award-title, .vol-role, .skills-label';
// Added to a label when two entries of a section share a title (e.g. two "Research Assistant" roles).
export const ENTRY_SUB = '.exp-company, .vol-org, .edu-degree, .cert-issuer';

// Parts used on the home table and for groups inside a section (e.g. Portfolio / Hobby).
export const HOME_SHAPE = 'cube';
export const GROUP_SHAPE = 'puck';
