// ป้ายสรุปบนการ์ดของหน้า "จัดการห้องพักพนักงาน"
// ใช้: AccBox.badge(text, tone) สร้างป้าย · AccBox.setBadges(id, html) อัปเดตป้ายบนการ์ดย่อย (data-sub-open = id)
(() => {
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    window.AccBox = {
        badge(text, tone = 'na') { return `<i class="bx-badge is-${esc(tone)}">${esc(text)}</i>`; },
        setBadges(id, html) { const el = document.querySelector(`[data-sub-open="${CSS.escape(id)}"] .rx-tile-badges`); if (el) el.innerHTML = html || ''; }
    };
})();
