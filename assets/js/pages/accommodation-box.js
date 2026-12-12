// กล่องพับได้ (details) ที่ใช้ทั้งหน้า "จัดการห้องพักพนักงาน" — จำสถานะเปิด/ปิดของแต่ละกล่องไว้ในเครื่องนี้
// ใช้: AccBox.html({ id, title, sub, badges, body }) สร้างกล่องจากข้อความ · AccBox.wrap(id, title, nodes, opts) ห่อ Element ที่มีอยู่
//      AccBox.badge(text, tone) สร้างป้ายสรุปบนหัวกล่อง · AccBox.setBadges(id, html) อัปเดตป้าย · AccBox.open(id) เปิดกล่อง (เช่นกดลิงก์จากงานที่ต้องติดตาม)
(() => {
    const KEY = 'accBoxes';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
    let memory = read();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* เก็บไม่ได้ก็ใช้ค่าในหน้านี้ต่อ */ } };
    const selector = id => `details.bx[data-box="${CSS.escape(id)}"]`;
    const head = (title, sub, badges) => `<summary><span class="bx-title">${esc(title)}</span><span class="bx-badges">${badges || ''}</span>${sub ? `<small class="bx-sub">${esc(sub)}</small>` : ''}</summary>`;
    const AccBox = {
        isOpen(id, fallback = true) { return id in memory ? Boolean(memory[id]) : fallback; },
        set(id, open) { memory[id] = Boolean(open); save(); },
        badge(text, tone = 'na') { return `<i class="bx-badge is-${esc(tone)}">${esc(text)}</i>`; },
        html({ id, title, sub = '', badges = '', body = '', open = true, nested = false }) {
            return `<details class="bx${nested ? ' bx-nested' : ''}" data-box="${esc(id)}"${AccBox.isOpen(id, open) ? ' open' : ''}>${head(title, sub, badges)}<div class="bx-body">${body}</div></details>`;
        },
        wrap(id, title, nodes, { sub = '', open = true, nested = false } = {}) {
            const box = document.createElement('details');
            box.className = `bx${nested ? ' bx-nested' : ''}`; box.dataset.box = id; box.open = AccBox.isOpen(id, open);
            box.innerHTML = `${head(title, sub, '')}<div class="bx-body"></div>`;
            box.querySelector('.bx-body').append(...[].concat(nodes).filter(Boolean));
            return box;
        },
        setBadges(id, html) { const el = document.querySelector(`${selector(id)} > summary .bx-badges`); if (el) el.innerHTML = html || ''; },
        // เปิดกล่อง (และกล่องแม่ที่ซ้อนอยู่) แล้วเลื่อนให้เห็น
        open(id, scroll = true) {
            const box = document.querySelector(selector(id)); if (!box) return false;
            for (let el = box; el; el = el.parentElement?.closest('details.bx')) { el.open = true; if (el.dataset.box) AccBox.set(el.dataset.box, true); }
            if (scroll) box.scrollIntoView({ block: 'start' });
            return true;
        }
    };
    // toggle ไม่ลอยขึ้น (bubble) จึงดักตอนจับ (capture) ที่ document เดียว ใช้ได้กับกล่องที่สร้างใหม่ทุกครั้งที่หน้าวาดซ้ำ
    document.addEventListener('toggle', event => { const el = event.target; if (el instanceof HTMLDetailsElement && el.classList.contains('bx') && el.dataset.box) AccBox.set(el.dataset.box, el.open); }, true);
    window.AccBox = AccBox;
})();
