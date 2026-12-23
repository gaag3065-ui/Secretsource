// หน้า HR · มุมมอง "บ้านทั้งหมด / สัญญาเช่า": สรุปจำนวนบ้านด้านบน + การ์ดรายหลัง (แทนตาราง) — ฟังก์ชันล้วน ไม่แตะ DOM
//   ข้อมูลที่ใช้มาจาก /api/accommodation-hr/overview (units: project, unit, status, type, rent, mt, or, start, end, remaining, noticeBy, files)
(() => {
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = v => String(v ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    const SOON_DAYS = 90;
    const FILTERS = [
        ['all', 'ทั้งหมด', ''], ['signed', 'ทำสัญญาแล้ว', 'is-ok'], ['process', 'ยังไม่เซ็นสัญญา', 'is-wait'],
        ['soon', `ใกล้หมดสัญญา (≤${SOON_DAYS} วัน)`, 'is-warn'], ['expired', 'หมดสัญญาแล้ว', 'is-bad'],
        ['haslease', '📄 มีไฟล์สัญญา', ''], ['hasins', '🖼️ มี PDF ตรวจห้อง', ''], ['empty', 'ไม่มีพนักงานพัก', '']
    ];
    // ลำดับการเรียงการ์ด (ค่าที่ไม่มี = ไปท้ายสุดเสมอ)
    const SORTS = { no: 'ลำดับที่ (#)', mt: 'ระยะทาง: ใกล้ Mireka Tower ก่อน', or: 'ระยะทาง: ใกล้ Orion City ก่อน', ms: 'ระยะทาง: ใกล้ Marina Square ก่อน', rentAsc: 'ค่าเช่า: ต่ำ → สูง', rentDesc: 'ค่าเช่า: สูง → ต่ำ', end: 'วันหมดสัญญา: เร็วที่สุดก่อน' };
    const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; };
    const sortKey = (u, sort) => sort === 'mt' ? num(u.mt) : sort === 'or' ? num(u.or) : sort === 'ms' ? num(u.ms) : sort === 'rentAsc' ? (Number(u.rent) > 0 ? Number(u.rent) : null)
        : sort === 'rentDesc' ? (Number(u.rent) > 0 ? -Number(u.rent) : null) : sort === 'end' ? (parseDmy(u.end)?.getTime() ?? null) : u.no;
    const SIGNED = 'ทำสัญญาแล้ว';
    function parseDmy(text) {
        const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || '').trim());
        if (!m) return null;
        const year = Number(m[3]) > 2400 ? Number(m[3]) - 543 : Number(m[3]), d = new Date(year, Number(m[2]) - 1, Number(m[1]));
        return Number.isNaN(d.getTime()) ? null : d;
    }
    // วันที่เหลือของสัญญา (ลบ = หมดแล้ว) · ไม่มีวันสิ้นสุด = null
    function daysLeft(end, now) {
        const d = parseDmy(end); if (!d) return null;
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.round((d - today) / 86400000);
    }
    const money = n => (Number.isFinite(Number(n)) && Number(n) > 0) ? Number(n).toLocaleString('th-TH') : '';
    const km = v => { const t = String(v ?? '').trim(); return t ? (/กม/.test(t) ? esc(t) : `${esc(t)} กม.`) : '<span class="hr-none">–</span>'; };
    const kindsOf = (u, ppl, now) => {
        const left = daysLeft(u.end, now), kinds = [u.status === SIGNED ? 'signed' : 'process'];
        if (left !== null && left < 0) kinds.push('expired'); else if (left !== null && left <= SOON_DAYS) kinds.push('soon');
        if (!ppl.length) kinds.push('empty');
        if ((u.signedLeases || []).length || (u.contracts || []).length) kinds.push('haslease');
        if ((u.inspections || []).length) kinds.push('hasins');
        return kinds;
    };
    // ไฟล์ที่เปิดสิทธิ์ดูแบบผู้มีลิงก์ (url https) เปิดตรง · ไม่มี url ใช้ปุ่มเปิดผ่านระบบ (data-open)
    function fileChip(f, cls, label, title) {
        return /^https:\/\//.test(f.url || '')
            ? `<a class="hr-chip ${cls}" href="${esc(f.url)}" target="_blank" rel="noopener" title="${esc(title)}">${label}</a>`
            : `<button type="button" class="hr-chip ${cls}" data-open="${esc(f.id)}" title="${esc(title)}">${label}</button>`;
    }
    function leaseBlock(u, left) {
        if (!u.start && !u.end) return '<div class="hh-lease"><span class="hr-none">ยังไม่ระบุวันที่สัญญา</span></div>';
        const flag = left === null ? '' : left < 0 ? '<span class="hr-pill is-bad">หมดสัญญาแล้ว</span>' : left <= SOON_DAYS ? `<span class="hr-pill is-warn">อีก ${left} วันหมดสัญญา</span>` : '';
        return `<div class="hh-lease${left !== null && left < 0 ? ' is-bad' : left !== null && left <= SOON_DAYS ? ' is-warn' : ''}"><b>📅 ${esc(u.start || '?')} – ${esc(u.end || '?')}</b>${flag}
            <small>${[u.remaining, u.noticeBy && 'แจ้งยกเลิกก่อน ' + u.noticeBy].filter(Boolean).map(esc).join(' · ')}</small></div>`;
    }
    function card(u, ppl, now) {
        const ins = u.inspections || [], companies = [...new Set(ppl.map(p => p.company).filter(Boolean))].join(', '), left = daysLeft(u.end, now);
        const files = [...(u.signedLeases || []).map((f, i, a) => `<button type="button" class="hr-chip hr-chip-ok" data-open="${esc(f.id)}" title="สัญญาที่เซ็นแล้ว: ${esc(f.name)}">✅ สัญญาเซ็นแล้ว${a.length > 1 ? ' ' + (i + 1) : ''}</button>`),
            ...(u.contracts || []).map((c, i, a) => `<a class="hr-chip" href="${esc(c.url)}" target="_blank" rel="noopener" title="ไฟล์สัญญาเช่า: ${esc(c.name)}">📄 สัญญา${a.length > 1 ? ' ' + (i + 1) : ''}</a>`),
            ...ins.map((f, i) => fileChip(f, 'hr-chip-pdf', `🖼️ PDF ตรวจห้อง${ins.length > 1 ? ' ' + (i + 1) : ''}`, f.name))].join('');
        const rent = money(u.rent);
        return `<article class="hh-card" data-no="${esc(u.no)}">
            <header class="hh-head"><span class="hh-no">${esc(u.no)}</span><div class="hh-name"><b>${esc(u.project)}</b><small>ยูนิต ${esc(u.unit)}${u.type ? ' · ' + esc(u.type) : ''}</small></div>
                <span class="hr-pill ${u.status === SIGNED ? 'is-ok' : 'is-process'}">${esc(u.status || '-')}</span></header>
            <dl class="hh-key">
                <div class="hh-key-rent"><dt>💰 ค่าเช่า / เดือน</dt><dd>${rent ? `${rent} <small class="hh-unit">บาท</small>` : '<span class="hr-none">–</span>'}</dd></div>
                <div title="ระยะทางถึง Mireka Tower"><dt>📍 Mireka Tower</dt><dd>${km(u.mt)}</dd></div>
                <div title="ระยะทางถึง Orion City"><dt>📍 Orion City</dt><dd>${km(u.or)}</dd></div>
                <div title="ระยะทางถึง Marina Square - Uptown Colombo"><dt>📍 Marina Square</dt><dd>${km(u.ms)}</dd></div>
            </dl>
            <p class="hh-people"><span>👥 ผู้เข้าพัก</span> ${ppl.length ? `<b>${ppl.length} คน</b> <small>${esc(companies)}</small>` : '<span class="hr-pill is-empty">ไม่มีพนักงาน</span>'}</p>
            ${leaseBlock(u, left)}
            ${u.leaseSigner || u.leaseAgent ? `<p class="hh-sign">${u.leaseSigner ? `<span>✍️ ผู้เซ็นสัญญา <b>${esc(u.leaseSigner)}</b></span>` : ''}${u.leaseAgent ? `<span>🤝 เอเย่นต์ <b>${esc(u.leaseAgent)}</b></span>` : ''}</p>` : ''}
            <div class="hh-files">${files}${ins.length ? '' : '<span class="hr-warn">ยังไม่แนบ PDF รูปตรวจห้อง</span>'}</div>
        </article>`;
    }
    // ผังย่อทุกหลัง: ช่องเลขที่ตามลำดับทะเบียน แยกสีตามสถานะสัญญา · ช่องที่ไม่ตรงตัวกรอง/ค้นหาจางลง · กดแล้วเลื่อนไปการ์ดหลังนั้น
    function statusMap(units, kindsByNo, shownNos) {
        const tone = k => k.includes('expired') ? 'is-expired' : k.includes('soon') ? 'is-soon' : k.includes('signed') ? 'is-signed' : 'is-process';
        const LEGEND = [['is-signed', 'ทำสัญญาแล้ว'], ['is-process', 'ยังไม่เซ็นสัญญา'], ['is-soon', `ใกล้หมดสัญญา (≤${SOON_DAYS} วัน)`], ['is-expired', 'หมดสัญญาแล้ว']];
        return `<div class="hh-map-wrap"><div class="hh-map-top"><b>ผังภาพรวมทุกหลัง</b><span>กดเลขเพื่อไปที่บ้านหลังนั้น</span>
            <span class="hh-legend">${LEGEND.map(([c, t]) => `<span><i class="hh-dot ${c}"></i>${esc(t)}</span>`).join('')}</span></div>
            <div class="hh-map" role="group" aria-label="ผังสถานะสัญญาทุกหลัง">${units.map(u => `<button type="button" class="hh-cell ${tone(kindsByNo.get(u.no))}${shownNos.has(u.no) ? '' : ' is-dim'}" data-go="${esc(u.no)}" title="${esc(`#${u.no} ${u.project} ${u.unit} · ${u.status || '-'}`)}" aria-label="${esc(`ไปที่บ้านลำดับ ${u.no} ${u.project}`)}">${esc(u.no)}</button>`).join('')}</div></div>`;
    }
    function summary(units, kindsByNo, people, filter, shownNos) {
        const count = k => units.filter(u => kindsByNo.get(u.no).includes(k)).length, total = units.length;
        const signed = count('signed'), placed = people.filter(p => p.roomNo).length;
        const rentSum = units.filter(u => u.status === SIGNED).reduce((s, u) => s + (Number(u.rent) > 0 ? Number(u.rent) : 0), 0);
        const pct = total ? Math.round(signed / total * 100) : 0;
        const kpi = ([k, label, tone]) => `<button type="button" class="hh-kpi ${tone}${filter === k ? ' is-on' : ''}" data-hf="${k}" aria-pressed="${filter === k}"><b>${k === 'all' ? total : count(k)}</b><span>${esc(label)}</span></button>`;
        return `<section class="hh-sum" aria-label="สรุปบ้านทั้งหมด">
            <div class="hh-hero"><span class="hh-hero-n">${total}</span><span class="hh-hero-l">บ้านทั้งหมด<small>หลัง</small></span></div>
            <div class="hh-hero-side">
                <div class="hh-bar" role="img" aria-label="ทำสัญญาแล้ว ${signed} จาก ${total} หลัง"><i style="width:${pct}%"></i></div>
                <p class="hh-line">ทำสัญญาแล้ว <b>${signed}</b> หลัง (${pct}%) · พนักงานพักในบ้านที่จับคู่แล้ว <b>${placed}</b> คน${rentSum ? ` · ค่าเช่ารวมบ้านที่ทำสัญญาแล้ว <b>${rentSum.toLocaleString('th-TH')}</b> บาท/เดือน` : ''}</p>
            </div>
            <div class="hh-kpis" role="group" aria-label="กรองตามสถานะ (กดซ้ำเพื่อยกเลิก)">${FILTERS.map(kpi).join('')}</div>
            ${statusMap(units, kindsByNo, shownNos)}
        </section>`;
    }
    // units = ทุกบ้าน · people = พนักงานทั้งหมด · options: { filter, query, sort, now }
    function build(units, people, { filter = 'all', query = '', sort = 'no', now = new Date() } = {}) {
        const byNo = new Map(); people.forEach(p => { if (p.roomNo) (byNo.get(p.roomNo) || byNo.set(p.roomNo, []).get(p.roomNo)).push(p); });
        const kindsByNo = new Map(units.map(u => [u.no, kindsOf(u, byNo.get(u.no) || [], now)]));
        const q = norm(query);
        const list = units.filter(u => (filter === 'all' || kindsByNo.get(u.no).includes(filter))
            && (!q || norm([u.project, u.unit, u.status, u.type, (byNo.get(u.no) || []).map(p => `${p.name} ${p.nickname || ''} ${p.employeeId} ${p.company}`).join(' ')].join(' ')).includes(q)));
        const key = u => sortKey(u, SORTS[sort] ? sort : 'no');
        list.sort((a, b) => { const x = key(a), y = key(b); return x === y ? a.no - b.no : x === null ? 1 : y === null ? -1 : x - y; });
        const shownNos = new Set(list.map(u => u.no));
        return { summary: summary(units, kindsByNo, people, filter, shownNos), shown: list.length,
            cards: list.map(u => card(u, byNo.get(u.no) || [], now)).join('') || '<p class="hr-empty hh-none">ไม่พบบ้านตามเงื่อนไข</p>' };
    }
    window.HrHouses = { build, daysLeft, parseDmy, SOON_DAYS, SORTS };
})();
