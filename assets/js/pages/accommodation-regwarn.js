// คำเตือนด้านบนสุดของหน้าบ้านพัก: เลขลำดับในทะเบียนห้องพักหาย/ซ้ำ (ข้อมูลจาก overview.numbering ของหลังบ้าน)
// อยู่นอก .accommodation-layout จึงเห็นทุกมุมมอง (หน้าแรก / บิล / รายตึก)
(() => {
    const layout = document.querySelector('.accommodation-layout');
    if (!layout) return;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const box = document.createElement('section');
    box.id = 'registerWarning';
    box.className = 'regwarn';
    box.setAttribute('role', 'alert');
    box.hidden = true;
    layout.before(box);
    let shown = '';
    // ปุ่ม "รีเฟรชตอนนี้" ด้านบนไม่ได้อ่านทะเบียนใหม่ จึงมีปุ่มของคำเตือนเอง (ใช้ปุ่มรีเฟรชของตารางทะเบียนห้อง)
    box.addEventListener('click', event => {
        const button = event.target.closest('[data-regwarn-retry]');
        if (!button) return;
        button.disabled = true;
        button.textContent = 'กำลังตรวจ…';
        document.querySelector('#roomOverview [data-ro-refresh]')?.click();
    });
    const idle = () => { const button = box.querySelector('[data-regwarn-retry]'); if (button) { button.disabled = false; button.textContent = 'ตรวจใหม่'; } };
    window.addEventListener('ro-error', idle);

    window.addEventListener('ro-data', event => {
        const n = event.detail?.numbering;
        const missing = n?.missing || [], duplicate = n?.duplicate || [];
        const sig = JSON.stringify([missing, duplicate]);
        idle();
        if (sig === shown) return;   // โหลดซ้ำด้วยข้อมูลเดิม: ไม่วาดใหม่ รายการที่กางไว้จะได้ไม่หุบ
        shown = sig;
        box.hidden = !missing.length && !duplicate.length;
        if (box.hidden) { box.innerHTML = ''; return; }
        box.innerHTML = `
            <h2>⚠️ เลขลำดับในทะเบียนห้องพักผิดปกติ — ห้องและรายการบิลอาจหายหรือแสดงผิดห้อง</h2>
            ${missing.length ? `<p>มี <b>${missing.length}</b> ห้องไม่มีเลขลำดับ ห้องเหล่านี้และบิลของมันจะไม่แสดง (ข้อมูลในชีตยังอยู่)</p>` : ''}
            ${duplicate.length ? `<p>มีเลขลำดับซ้ำ <b>${duplicate.length}</b> เลข บิลอาจแสดงผิดห้องหรือถูกนับซ้ำ</p>` : ''}
            <p><b>วิธีแก้:</b> คอลัมน์ A ในแท็บ "ทะเบียนห้องพัก" เป็นสูตรไล่เลขเอง ให้ลบเฉพาะช่องคอลัมน์ A ที่มีคนพิมพ์เลขไว้ (ห้ามลบหรือแทรกทั้งแถว) แล้วกด "ตรวจใหม่" · ถ้าเลขยังไม่กลับ ให้กู้ชีตจากประวัติเวอร์ชัน</p>
            <button type="button" class="regwarn-retry" data-regwarn-retry>ตรวจใหม่</button>
            <details>
                <summary>ดูแถวที่มีปัญหา</summary>
                <ul>
                    ${missing.map(m => `<li>แถว ${esc(m.row)} · ${esc(m.project)} ${esc(m.unit)} — ไม่มีเลข</li>`).join('')}
                    ${duplicate.map(d => `<li>เลข ${esc(d.no)} ซ้ำที่แถว ${esc((d.rows || []).join(', '))}</li>`).join('')}
                </ul>
            </details>`;
    });
})();
