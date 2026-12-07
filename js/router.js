// Hash router. Every level is a table of parts the arm can pick:
//   #/                          the lab: one part per section
//   #/projects                  a section: one part per group (Portfolio, Hobby) or per entry
//   #/projects/portfolio        a group: one part per entry
//   #/projects/portfolio/3      one entry, held by the arm, its text beside it
//   #/experience/2              an entry in a section without groups
// Section content comes from sections/<id>.html and is split into entries here.
import { SECTIONS, ENTRY_SELECTOR, ENTRY_TITLE, HOME_SHAPE, GROUP_SHAPE } from './sections.js';

const cache = new Map();

function shortTitle(text) {
    const t = text.replace(/\s+/g, ' ').trim().split(' — ')[0];
    return t.length > 30 ? t.slice(0, 28).trimEnd() + '…' : t;
}

// Split a section fragment into entries: { title, label, group, html }.
function splitEntries(section, html) {
    const box = document.createElement('div');
    box.innerHTML = html;
    if (section.single) return [{ title: section.title, label: section.title, group: '', html: box.innerHTML }];
    return [...box.querySelectorAll(ENTRY_SELECTOR)].map(el => {
        const titleEl = el.querySelector(ENTRY_TITLE);
        const title = (titleEl ? titleEl.textContent : section.title).replace(/\s+/g, ' ').trim();
        let group = '';
        for (let p = el.previousElementSibling; p; p = p.previousElementSibling) {
            if (p.classList.contains('proj-label')) { group = p.textContent.trim(); break; }
        }
        return { title, label: shortTitle(title), group, html: el.outerHTML };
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

export const href = id => (id ? `#/${id}` : '#/');
const slug = text => text.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9-]/g, '');
const pad = n => String(n).padStart(2, '0');
const LAB = { href: '#/', label: 'Lab' };
const HOME = {
    level: 'choose', key: 'home', shape: HOME_SHAPE, crumbs: [], up: null,
    items: SECTIONS.filter(s => s.block).map(s => ({ label: s.title, href: href(s.id) }))
};

// Work out what a hash shows inside a loaded section.
function resolve(section, entries, parts) {
    const sectionHref = href(section.id);
    if (section.single || entries.length === 1) {
        const i = HOME.items.findIndex(h => h.href === sectionHref);
        return {
            level: 'entry', entry: entries[0], crumbs: [section.title], up: LAB,
            ...(i >= 0 ? { key: 'home', shape: HOME_SHAPE, items: HOME.items, index: i }
                : { key: section.id, shape: section.shape, items: [{ label: section.title, href: sectionHref }], index: 0 })
        };
    }
    const groups = [...new Set(entries.map(e => e.group).filter(Boolean))];
    let list = entries;
    let base = sectionHref;
    let crumbs = [section.title];
    let up = LAB;
    let rest = parts;
    if (groups.length > 1) {
        const group = groups.find(g => slug(g) === parts[0]);
        if (!group) {
            return {
                level: 'choose', key: section.id, shape: GROUP_SHAPE, crumbs, up,
                items: groups.map(g => ({ label: g, href: `${sectionHref}/${slug(g)}` }))
            };
        }
        list = entries.filter(e => e.group === group);
        base = `${sectionHref}/${slug(group)}`;
        crumbs = [section.title, group];
        up = { href: sectionHref, label: section.title };
        rest = parts.slice(1);
    }
    const items = list.map((e, k) => ({ label: e.label, href: `${base}/${k + 1}` }));
    const n = parseInt(rest[0], 10);
    if (!n) return { level: 'choose', key: base, shape: section.shape, items, crumbs, up };
    const index = Math.min(n, list.length) - 1;
    return {
        level: 'entry', key: base, shape: section.shape, items, index, entry: list[index], crumbs,
        up: { href: base, label: crumbs[crumbs.length - 1] }
    };
}

// onChange(route): route.level is 'choose' (a table of parts) or 'entry' (one entry shown).
export function startRouter({ onChange }) {
    const view = document.getElementById('view');
    const kicker = document.getElementById('viewCount');
    const title = document.getElementById('viewTitle');
    const body = document.getElementById('viewBody');
    const prev = document.getElementById('viewPrev');
    const next = document.getElementById('viewNext');
    const role = document.getElementById('labRole');
    const back = document.getElementById('labBack');
    const baseRole = role.textContent;
    const baseTitle = document.title;
    let renders = 0;

    function setLink(a, item, text) {
        a.hidden = !item;
        if (item) {
            a.href = item.href;
            a.textContent = text;
        }
    }

    async function render() {
        const ticket = ++renders;
        const [id, ...parts] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
        const section = SECTIONS.find(s => s.id === id);
        let route = HOME;
        if (section) {
            let entries;
            try {
                entries = await loadSection(section);
            } catch (err) {
                entries = [{ title: section.title, label: section.title, group: '', html: '<p>This section could not be loaded. Please try again.</p>' }];
            }
            if (ticket !== renders) return;          // moved on while loading
            route = resolve(section, entries, parts);
        }

        const name = route.crumbs.length ? route.crumbs[route.crumbs.length - 1] : '';
        if (route.level === 'choose') {
            document.body.classList.remove('mode-section');
            view.hidden = true;
            role.textContent = name || baseRole;
            setLink(back, route.up, route.up && `← ${route.up.label}`);
            document.body.classList.toggle('has-back', !!route.up);
            document.title = name ? `${name} · Dharunkumar Senthilkumar` : baseTitle;
        } else {
            const many = route.items.length > 1 && route.key !== 'home';
            kicker.innerHTML = '';
            const upLink = document.createElement('a');
            upLink.href = route.up.href;
            upLink.textContent = many ? route.crumbs.join(' / ') : `← ${route.up.label}`;
            kicker.append(upLink, many ? ` · ${pad(route.index + 1)} / ${pad(route.items.length)}` : '');
            title.textContent = route.crumbs[0];
            title.hidden = many;
            body.innerHTML = route.entry.html;
            const sib = many ? route.items : [];
            setLink(prev, sib[route.index - 1], sib[route.index - 1] && `← ${sib[route.index - 1].label}`);
            setLink(next, sib[route.index + 1], sib[route.index + 1] && `${sib[route.index + 1].label} →`);

            const wasOpen = document.body.classList.contains('mode-section');
            document.body.classList.add('mode-section');
            view.hidden = false;
            view.classList.remove('is-in');
            void view.offsetWidth;            // restart the fade-in
            view.classList.add('is-in');
            if (!wasOpen) window.scrollTo(0, 0);
            view.scrollTop = 0;
            document.title = `${many ? route.entry.label + ' · ' : ''}${route.crumbs[0]} · Dharunkumar Senthilkumar`;
        }
        onChange(route);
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
