// ระยะทางจากที่พักถึงที่ทำงาน (กม. จากทะเบียนห้องพัก ช่อง mt / or / ms): เรียงใกล้ → ไกล + ช่องแสดงในตารางภาพรวมห้องพัก
//   ฟังก์ชันล้วน ไม่แตะ DOM · ใช้โดย accommodation-rooms.js
(() => {
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const PLACES = [['mt', 'Mireka Tower'], ['or', 'Orion City'], ['ms', 'Marina Square']];
    const SORTS = [['mt', 'ใกล้ → ไกล จาก Mireka Tower'], ['or', 'ใกล้ → ไกล จาก Orion City'], ['ms', 'ใกล้ → ไกล จาก Marina Square'], ['no', 'ตามลำดับที่ (#)']];
    // อ่านเป็นกิโลเมตร: รับ "1.8", "1,8", "1.8 กม.", "500 ม." · ว่างหรืออ่านไม่ได้ = null
    function km(value) {
        const m = /^(\d+(?:[.,]\d+)?)\s*(กม\.?|km|ม\.?|m)?$/i.exec(String(value ?? '').trim());
        if (!m) return null;
        const n = Number(m[1].replace(',', '.'));
        return /^(ม\.?|m)$/i.test(m[2] || '') ? n / 1000 : n;
    }
    // ไม่แก้อาร์เรย์เดิม · ห้องที่ไม่มีระยะของจุดที่เลือกอยู่ท้ายเสมอ · ระยะเท่ากันคงลำดับทะเบียน
    function sort(rooms, key) {
        if (!PLACES.some(([k]) => k === key)) return rooms.slice();
        const at = r => km(r[key]) ?? Infinity;
        return rooms.slice().sort((a, b) => (at(a) === at(b) ? 0 : at(a) < at(b) ? -1 : 1));
    }
    const cell = (room, key) => PLACES.map(([k, label]) => {
        const n = km(room[k]);
        return `<div class="ro-dist${k === key ? ' is-on' : ''}"><span>📍 ${label}</span><b>${n === null ? esc(String(room[k] ?? '').trim() || 'ยังไม่ระบุ') : `${esc(Number(n.toFixed(2)))} กม.`}</b></div>`;
    }).join('');
    const select = key => `<label class="ro-sort">เรียงตามระยะทาง <select data-ro-sort>${SORTS.map(([k, label]) => `<option value="${k}"${k === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`;
    window.AccDistance = { km, sort, cell, select };
})();
