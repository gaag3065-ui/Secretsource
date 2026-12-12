// เวลาจำกัดของคำขออ่านข้อมูลในหน้า "จัดการห้องพักพนักงาน"
// เดิมคำขอที่หลังบ้าน/Google ไม่ตอบจะค้างไม่รู้จบ → ปุ่มรีเฟรชถูกล็อก หน้าค้าง "กำลังโหลด…" ตลอดไป · ตอนนี้ครบเวลาแล้วแจ้งข้อความและให้ลองใหม่ได้
// ใช้: fetch(url, { ...window.AccNet.readOptions() }) แล้วโยน error ผ่าน window.AccNet.friendly(error)
(() => {
    const READ_MS = 45 * 1000;
    const canTimeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function';
    window.AccNet = {
        READ_MS,
        // window.__ACC_NET_MS: ให้เทสต์ตั้งเวลาสั้นลงเพื่อพิสูจน์การหมดเวลาโดยไม่ต้องรอจริง
        readOptions(ms = READ_MS) { return canTimeout ? { signal: AbortSignal.timeout(Number(window.__ACC_NET_MS) || ms) } : {}; },
        isTimeout(error) { return Boolean(error) && (error.name === 'TimeoutError' || error.name === 'AbortError'); },
        friendly(error, ms = READ_MS) {
            return this.isTimeout(error) ? new Error(`โหลดช้าเกิน ${Math.max(1, Math.round((Number(window.__ACC_NET_MS) || ms) / 1000))} วินาที (หลังบ้านหรือ Google ตอบช้า) — กดรีเฟรชเพื่อลองใหม่`) : error;
        }
    };
})();
