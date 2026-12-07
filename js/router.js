// Hash router. "#/" is the lab; "#/<section>/<n>" shows entry n (from 1) of a section.
// Section content comes from sections/<id>.html and is split into entries here.
import { SECTIONS, ENTRY_SELECTOR, ENTRY_TITLE, MODELS } from './sections.js';

const cache = new Map();

function shortTitle(text) {
    const t = text.replace(/\s+/g, ' ').trim().split(' — ')[0];
    return t.length > 30 ? t.slice(0, 28).trimEnd() + '…' : t;
}

// Split a section fragment into entries: { title, label, group, html, model }.
function splitEntries(section, html) {
    const box = document.createElement('div');
    box.innerHTML = html;
    if (section.single) {
        return [{ title: section.title, label: section.title, group: '', html: box.innerHTML, model: null }];
    }
    return [...box.querySelectorAll(ENTRY_SELECTOR)].map(el => {
        const titleEl = el.querySelector(ENTRY_TITLE);
        const title = (titleEl ? titleEl.textContent : section.title).replace(/\s+/g, ' ').trim();
        let group = '';
        for (let p = el.previousElementSibling; p; p = p.previousElementSibling) {
            if (p.classList.contains('proj-label')) { group = p.textContent.trim(); break; }
        }
        return {
            title,
            label: shortTitle(title),
            group,
            html: el.outerHTML,
            model: MODELS.find(m => title.includes(m.match)) || null
        };
    });
}

async function loadSection(section) {
    if (!cache.has(section.id)) {
        cache.set(section.id, fetch(`sections/${section.id}.html`)
            .then(r => {
                if (!r.ok) throw new Error(`sections/${section.id}.html: ${r.status}`);
                return r.text();
            })
            .then(html => splitEntries(section, html))
            .catch(err => {
                cache.delete(section.id);
                throw err;
            }));
    }
    return cache.get(section.id);
}

export function parseHash() {
    const [id, n] = location.hash.replace(/^#\/?/, '').split('/');
    const index = SECTIONS.findIndex(s => s.id === id);
    if (index < 0) return null;
    return { index, entry: Math.max(0, (parseInt(n, 10) || 1) - 1) };
}

export const href = (id, entry = 0) => (id ? `#/${id}/${entry + 1}` : '#/');
export function go(id, entry = 0) {
    location.hash = href(id, entry);
}

const pad = n => String(n).padStart(2, '0');

// onChange({ section, entries, entry }) or onChange(null) for the lab.
export function startRouter({ onChange }) {
    const view = document.getElementById('view');
    const kicker = document.getElementById('viewCount');
    const title = document.getElementById('viewTitle');
    const body = document.getElementById('viewBody');
    const prev = document.getElementById('viewPrev');
    const next = document.getElementById('viewNext');
    const baseTitle = document.title;
    let shownSection = null;

    async function render() {
        const route = parseHash();
        if (!route) {
            document.body.classList.remove('mode-section');
            view.hidden = true;
            shownSection = null;
            document.title = baseTitle;
            onChange(null);
            return;
        }
        const section = SECTIONS[route.index];
        let entries;
        try {
            entries = await loadSection(section);
        } catch (err) {
            entries = [{ title: section.title, label: section.title, group: '', html: '<p>This section could not be loaded. Please try again.</p>', model: null }];
        }
        const now = parseHash();
        if (!now || now.index !== route.index || now.entry !== route.entry) return;   // moved on while loading

        const i = Math.min(route.entry, entries.length - 1);
        const entry = entries[i];
        const many = entries.length > 1;
        kicker.textContent = many
            ? `${section.title} · ${pad(i + 1)} / ${pad(entries.length)}`
            : `${pad(route.index + 1)} / ${pad(SECTIONS.length)}`;
        title.textContent = many ? (entry.group || section.title) : section.title;
        title.classList.toggle('is-small', many);
        body.innerHTML = entry.html + (entry.model ? `<p class="model-credit">3D: ${entry.model.name}</p>` : '');

        const before = i > 0 ? [section.id, i - 1, entries[i - 1].label]
            : route.index > 0 ? [SECTIONS[route.index - 1].id, 0, SECTIONS[route.index - 1].title] : [null, 0, 'Lab'];
        const after = i < entries.length - 1 ? [section.id, i + 1, entries[i + 1].label]
            : route.index < SECTIONS.length - 1 ? [SECTIONS[route.index + 1].id, 0, SECTIONS[route.index + 1].title] : [null, 0, 'Lab'];
        prev.href = href(before[0], before[1]);
        prev.textContent = `← ${before[2]}`;
        next.href = href(after[0], after[1]);
        next.textContent = `${after[2]} →`;

        document.body.classList.add('mode-section');
        view.hidden = false;
        view.classList.remove('is-in');
        void view.offsetWidth;            // restart the fade-in
        view.classList.add('is-in');
        if (shownSection !== section.id) window.scrollTo(0, 0);
        view.scrollTop = 0;
        shownSection = section.id;
        document.title = `${many ? entry.label + ' · ' : ''}${section.title} · Dharunkumar Senthilkumar`;
        onChange({ section, entries, entry: i });
    }

    window.addEventListener('hashchange', render);
    render();
}

// The "Index" button opens a list of every section.
export function startIndex() {
    const button = document.querySelector('.bar-index');
    const panel = document.getElementById('index');
    const list = document.getElementById('indexList');
    list.innerHTML = SECTIONS.map(s => `<li><a href="${href(s.id)}">${s.title}</a></li>`).join('');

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
