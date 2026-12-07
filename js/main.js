// Entry point: the router shows one view at a time; the lab scene runs only on the home view.
import { SECTIONS } from './sections.js';
import { startRouter, startIndex, go } from './router.js';

const labels = document.getElementById('labLabels');
const hint = document.getElementById('labHint');
let lab = null;

function listFallback() {
    labels.classList.add('is-list');
    labels.innerHTML = SECTIONS.map(s => `<a class="lab-label" href="#/${s.id}">${s.title}</a>`).join('');
    hint.textContent = 'Choose a section.';
}

async function startLab() {
    try {
        const { createLab } = await import('./lab/lab.js');
        lab = await createLab({
            canvas: document.getElementById('labCanvas'),
            labels,
            sections: SECTIONS.filter(s => s.block),
            onPick: id => go(id)
        });
        hint.textContent = matchMedia('(hover: hover)').matches
            ? 'Move the cursor to guide the arm. Click a block to open it.'
            : 'Tap a block or a name to open it.';
    } catch (err) {
        console.warn('Robot lab unavailable:', err);
        listFallback();
    }
    return lab;
}

startIndex();
const ready = startLab();
startRouter({
    onChange: async id => {
        const l = await ready;
        if (l) l.setActive(id === null);
    }
});
