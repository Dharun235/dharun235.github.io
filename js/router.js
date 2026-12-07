// Hash router: "#/" is the lab, "#/<id>" shows one section from sections/<id>.html.
import { SECTIONS } from './sections.js';

const cache = new Map();

async function load(id) {
    if (!cache.has(id)) {
        cache.set(id, fetch(`sections/${id}.html`).then(r => {
            if (!r.ok) throw new Error(`sections/${id}.html: ${r.status}`);
            return r.text();
        }));
    }
    return cache.get(id);
}

export function routeFromHash() {
    const id = location.hash.replace(/^#\/?/, '');
    return SECTIONS.some(s => s.id === id) ? id : null;
}

export function go(id) {
    location.hash = id ? `#/${id}` : '#/';
}

// Calls onChange(id | null) after the view for the new route is ready.
export function startRouter({ onChange }) {
    const lab = document.getElementById('lab');
    const view = document.getElementById('view');
    const title = document.getElementById('viewTitle');
    const count = document.getElementById('viewCount');
    const body = document.getElementById('viewBody');
    const prev = document.getElementById('viewPrev');
    const next = document.getElementById('viewNext');
    const baseTitle = document.title;

    async function render() {
        const id = routeFromHash();
        if (!id) {
            view.hidden = true;
            lab.hidden = false;
            document.title = baseTitle;
            onChange(null);
            return;
        }
        const i = SECTIONS.findIndex(s => s.id === id);
        const section = SECTIONS[i];
        let html;
        try {
            html = await load(id);
        } catch (err) {
            html = '<p>This section could not be loaded. Please try again.</p>';
        }
        if (routeFromHash() !== id) return;   // the user moved on while it loaded

        count.textContent = `${String(i + 1).padStart(2, '0')} / ${String(SECTIONS.length).padStart(2, '0')}`;
        title.textContent = section.title;
        body.innerHTML = html;
        const before = SECTIONS[i - 1];
        const after = SECTIONS[i + 1];
        prev.href = before ? `#/${before.id}` : '#/';
        prev.textContent = before ? `← ${before.title}` : '← Lab';
        next.href = after ? `#/${after.id}` : '#/';
        next.textContent = after ? `${after.title} →` : 'Lab →';

        lab.hidden = true;
        view.hidden = false;
        view.classList.remove('is-in');
        void view.offsetWidth;            // restart the fade-in
        view.classList.add('is-in');
        window.scrollTo(0, 0);
        document.title = `${section.title} · Dharunkumar Senthilkumar`;
        onChange(id);
    }

    window.addEventListener('hashchange', render);
    render();
}

// The "Index" button opens a list of every section.
export function startIndex() {
    const button = document.querySelector('.bar-index');
    const panel = document.getElementById('index');
    const list = document.getElementById('indexList');
    list.innerHTML = SECTIONS.map(s => `<li><a href="#/${s.id}">${s.title}</a></li>`).join('');

    function setOpen(open) {
        panel.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        button.textContent = open ? 'Close' : 'Index';
        document.body.classList.toggle('index-open', open);
        if (open) list.querySelector('a')?.focus();
    }
    button.addEventListener('click', () => setOpen(panel.hidden));
    panel.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) setOpen(false); });
    window.addEventListener('hashchange', () => setOpen(false));
}
