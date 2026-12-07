// Entry point: the router decides what is shown; the lab scene mirrors it on the table.
import { startRouter, startIndex } from './router.js';

const labels = document.getElementById('labLabels');
const hint = document.getElementById('labHint');

// Without WebGL each level is a plain list of links.
function listFallback(route) {
    labels.classList.add('is-list');
    if (route.level !== 'choose') return;
    labels.innerHTML = '';
    for (const item of route.items) {
        const a = document.createElement('a');
        a.className = 'lab-label';
        a.href = item.href;
        a.textContent = item.label;
        labels.append(a);
    }
    hint.textContent = 'Choose one.';
}

async function startLab() {
    try {
        const { createLab } = await import('./lab/lab.js');
        const lab = await createLab({ canvas: document.getElementById('labCanvas'), labels });
        hint.textContent = matchMedia('(hover: hover)').matches
            ? 'Move the cursor to guide the arm. Click a part to open it.'
            : 'Tap a part or a name to open it.';
        return lab;
    } catch (err) {
        console.warn('Robot lab unavailable:', err);
        return null;
    }
}

startIndex();
const ready = startLab();
startRouter({
    onChange: async route => {
        const lab = await ready;
        if (lab) lab.show(route, i => { location.hash = route.items[i].href; });
        else listFallback(route);
    }
});
