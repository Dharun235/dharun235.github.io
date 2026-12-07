// Hash router. Every level is a table of parts the arm can pick:
//   #/                          the lab: one part per section
//   #/projects                  a section: one part per group (Portfolio, Hobby) or per entry
//   #/projects/portfolio        a group: one part per entry
//   #/projects/portfolio/3      one entry, held by the arm, its text beside it
//   #/experience/2              an entry in a section without groups
// Section content comes from sections/<id>.html and is split into entries here.
import { SECTIONS, ENTRY_SELECTOR, ENTRY_TITLE, ENTRY_SUB, HOME_SHAPE, GROUP_SHAPE } from './sections.js';

const cache = new Map();

const clean = text => text.replace(/[↗→]/g, '').replace(/\s+/g, ' ').trim();
function shortTitle(text) {
    const t = clean(text).split(' — ')[0];
    return t.length > 34 ? t.slice(0, 32).trimEnd() + '…' : t;
}
// "· Chalmers University of Technology" -> "Chalmers"
const shortOrg = text => clean(text).replace(/^·\s*/, '').split(/ University| — | · /)[0];

// Split a section fragment into entries: { title, label, group, html }.
function splitEntries(section, html) {
    const box = document.createElement('div');
    box.innerHTML = html;
    if (section.single) return [{ title: section.title, label: section.title, group: '', html: box.innerHTML }];
    return [...box.querySelectorAll(ENTRY_SELECTOR)].map(el => {
        const titleEl = el.querySelector(ENTRY_TITLE);
        const title = clean(titleEl ? titleEl.textContent : section.title);
        const subEl = el.querySelector(ENTRY_SUB);
        let group = '';
        for (let p = el.previousElementSibling; p; p = p.previousElementSibling) {
            if (p.classList.contains('proj-label')) { group = p.textContent.trim(); break; }
        }
        return { title, label: shortTitle(title), sub: subEl ? shortOrg(subEl.textContent) : '', group, html: el.outerHTML };
    }).map((e, i, all) => {
        const twin = all.some((o, j) => j !== i && o.label === e.label);
        return twin && e.sub ? { ...e, label: shortTitle(`${e.label} · ${e.sub}`) } : e;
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
    level: 'choose', key: 'home', shape: HOME_SHAPE, name: '', trail: [],
    items: SECTIONS.filter(s => s.block).map(s => ({ label: s.title, href: href(s.id) }))
};

// Work out what a hash shows inside a loaded section.
// trail: the levels above, nearest last (the last one is where "back" goes).
// siblings: entries reachable with previous / next.
function resolve(section, entries, parts) {
    const sectionHref = href(section.id);
    const sectionLink = { href: sectionHref, label: section.title };
    if (section.single || entries.length === 1) {
        const i = HOME.items.findIndex(h => h.href === sectionHref);
        return {
            level: 'entry', entry: entries[0], name: section.title, trail: [LAB], siblings: [],
            ...(i >= 0 ? { key: 'home', shape: HOME_SHAPE, items: HOME.items, index: i }
                : { key: section.id, shape: section.shape, items: [{ label: section.title, href: sectionHref }], index: 0 })
        };
    }
    const groups = [...new Set(entries.map(e => e.group).filter(Boolean))];
    let list = entries;
    let base = sectionLink;
    let trail = [LAB];
    let rest = parts;
    if (groups.length > 1) {
        const group = groups.find(g => slug(g) === parts[0]);
        if (!group) {
            return {
                level: 'choose', key: section.id, shape: GROUP_SHAPE, name: section.title, trail,
                items: groups.map(g => ({ label: g, href: `${sectionHref}/${slug(g)}` }))
            };
        }
        list = entries.filter(e => e.group === group);
        base = { href: `${sectionHref}/${slug(group)}`, label: group };
        trail = [LAB, sectionLink];
        rest = parts.slice(1);
    }
    const items = list.map((e, k) => ({ label: e.label, href: `${base.href}/${k + 1}` }));
    const n = parseInt(rest[0], 10);
    if (!n) return { level: 'choose', key: base.href, shape: section.shape, name: base.label, items, trail };
    const index = Math.min(n, list.length) - 1;
    return {
        level: 'entry', key: base.href, shape: section.shape, items, index, entry: list[index],
        name: base.label, trail: [...trail, base], siblings: items
    };
}

// Where you are, as level names (Projects, Hobby Projects); going back is the Back pad's job.
function placeSteps(trail) {
    return trail.filter(t => t.href !== LAB.href).map(t => t.label);
}

// onChange(route): route.level is 'choose' (a table of parts) or 'entry' (one entry shown).
// route.up is where "back" goes; route.prev / route.next are the neighbouring entries.
export function startRouter({ onChange }) {
    const $ = id => document.getElementById(id);
    const view = $('view');
    const viewTrail = $('viewTrail');
    const pager = $('viewPager');
    const count = $('viewCount');
    const title = $('viewTitle');
    const body = $('viewBody');
    const prevArrow = $('viewPrevArrow');
    const nextArrow = $('viewNextArrow');
    const role = $('labRole');
    const baseRole = role.textContent;
    const baseTitle = document.title;
    let renders = 0;

    function setLink(a, item, text) {
        a.classList.toggle('is-off', !item);
        a.tabIndex = item ? 0 : -1;
        a.setAttribute('aria-disabled', String(!item));
        if (item) a.href = item.href;
        else a.removeAttribute('href');
        if (text !== undefined) a.textContent = item ? text : '';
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
        route = {
            ...route,
            up: route.trail[route.trail.length - 1] || null,
            prev: route.siblings ? route.siblings[route.index - 1] || null : null,
            next: route.siblings ? route.siblings[route.index + 1] || null : null
        };

        if (route.level === 'choose') {
            document.body.classList.remove('mode-section');
            view.hidden = true;
            role.textContent = route.name || baseRole;
            document.title = route.name ? `${route.name} · Dharunkumar Senthilkumar` : baseTitle;
        } else {
            const many = route.siblings.length > 1;
            // each level name stays on one line, so a narrow screen breaks only between levels
            viewTrail.replaceChildren(...(many ? placeSteps(route.trail) : []).flatMap((t, i) => {
                const span = document.createElement('span');
                span.className = 'view-trail-step';
                span.textContent = t;
                return i ? [document.createTextNode('/'), span] : [span];
            }));
            pager.hidden = !many;
            count.textContent = many ? `${pad(route.index + 1)} / ${pad(route.siblings.length)}` : '';
            setLink(prevArrow, route.prev);
            setLink(nextArrow, route.next);
            title.textContent = route.name;
            title.hidden = many;
            body.innerHTML = route.entry.html;
            // An element marked data-beside-title (the About photo) sits on the title's line.
            const side = body.querySelector('[data-beside-title]');
            title.classList.toggle('has-side', !!side);
            if (side) title.append(side);

            const wasOpen = document.body.classList.contains('mode-section');
            document.body.classList.add('mode-section');
            view.hidden = false;
            view.classList.remove('is-in');
            void view.offsetWidth;            // restart the fade-in
            view.classList.add('is-in');
            if (!wasOpen) window.scrollTo(0, 0);
            view.scrollTop = 0;
            document.title = `${many ? route.entry.label + ' · ' : ''}${route.name} · Dharunkumar Senthilkumar`;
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
        if (!open) return;
        // mark the section you are in, and start the keyboard there
        const here = location.hash.split('/')[1] || '';
        let current = null;
        list.querySelectorAll('a').forEach(a => {
            const on = here !== '' && a.getAttribute('href') === href(here);
            if (on) {
                a.setAttribute('aria-current', 'page');
                current = a;
            } else {
                a.removeAttribute('aria-current');
            }
        });
        (current || list.querySelector('a'))?.focus({ preventScroll: true });
    }
    button.addEventListener('click', () => setOpen(panel.hidden));
    panel.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) setOpen(false); });
    window.addEventListener('hashchange', () => setOpen(false));
}
