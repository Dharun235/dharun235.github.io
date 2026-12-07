// Entry point: the router decides what is shown; the lab scene mirrors it on the table.
import { SECTIONS } from './sections.js';
import { startRouter, startIndex, go, href } from './router.js';

const labels = document.getElementById('labLabels');
const hint = document.getElementById('labHint');

function listFallback() {
    labels.classList.add('is-list');
    labels.innerHTML = SECTIONS.map(s => `<a class="lab-label" href="${href(s.id)}">${s.title}</a>`).join('');
    hint.textContent = 'Choose a section.';
}

async function startLab() {
    try {
        const { createLab } = await import('./lab/lab.js');
        const lab = await createLab({ canvas: document.getElementById('labCanvas'), labels });
        hint.textContent = matchMedia('(hover: hover)').matches
            ? 'Move the cursor to guide the arm. Click a block to open it.'
            : 'Tap a block or a name to open it.';
        return lab;
    } catch (err) {
        console.warn('Robot lab unavailable:', err);
        listFallback();
        return null;
    }
}

const homeBlocks = SECTIONS.filter(s => s.block).map(s => ({ label: s.title, id: s.id }));

startIndex();
const ready = startLab();
startRouter({
    onChange: async route => {
        const lab = await ready;
        if (!lab) return;
        if (!route) {
            lab.showHome(homeBlocks, i => go(homeBlocks[i].id));
        } else {
            lab.showSection(route.section.id, route.entries, route.entry, i => go(route.section.id, i));
        }
    }
});
