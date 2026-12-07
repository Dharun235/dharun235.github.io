// The site's sections, in reading order.
// `block: true` puts a block for the section on the home table.
// `single: true` shows the whole section as one entry instead of one entry per item.
export const SECTIONS = [
    { id: 'about', title: 'About', block: true, single: true },
    { id: 'experience', title: 'Experience', block: true },
    { id: 'projects', title: 'Projects', block: true },
    { id: 'education', title: 'Education', block: true },
    { id: 'skills', title: 'Skills', block: true },
    { id: 'open-source', title: 'Open Source', block: true },
    { id: 'competitions', title: 'Competitions', block: true },
    { id: 'certifications', title: 'Certifications' },
    { id: 'awards', title: 'Awards' },
    { id: 'extracurricular', title: 'Extracurricular' },
    { id: 'contact', title: 'Contact', block: true, single: true }
];

// One entry per item inside a section, in document order.
export const ENTRY_SELECTOR = '.exp-item, .edu-item, .project-item, .cert-item, .award-item, .vol-item, .skills-category';
export const ENTRY_TITLE = '.project-title, .exp-role, .edu-school, .cert-title, .award-title, .vol-role, .skills-label';

// Real 3D models shown next to the robot for the entries they belong to.
// `match` is text from the entry's title. Sources and licences: assets/models/LICENSE-*.txt.
export const MODELS = [
    {
        match: 'Crazyflie',
        url: 'assets/models/crazyflie.glb',
        name: 'Bitcraze Crazyflie 2.1 (MuJoCo Menagerie model)',
        place: { x: -0.4, z: -0.12, lift: 0.4, hover: true }
    },
    {
        match: 'Video-Guided Dexterous Manipulation',
        url: 'assets/models/g1.glb',
        name: 'Unitree G1 humanoid (MuJoCo Menagerie model)',
        place: { x: 0.9, z: -0.25, turn: -0.7 }
    }
];
