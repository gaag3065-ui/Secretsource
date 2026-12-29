// หน้ารีเซ็ตรหัสผ่าน / Authenticator: โทเค็นมาจากส่วน #t=... ของลิงก์ (ไม่ถูกส่งไปกับการโหลดหน้า) แล้วลบออกจากแถบที่อยู่ทันที
(() => {
    const API = APP_CONFIG.API_BASE_URL;
    const $ = id => document.getElementById(id);
    let token = '', info = null;

    const say = (text, type = '') => { $('resetStatus').textContent = text; $('resetStatus').dataset.type = type; };
    const tokenOf = text => /(?:^|#t=)([a-f0-9]{64})$/.exec(String(text).trim())?.[1] || '';

    async function call(path, body) {
        let response;
        try {
            response = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
        } catch { throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่'); }
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
            const error = new Error(data.message || 'ทำรายการไม่สำเร็จ กรุณาลองใหม่');
            error.status = response.status;
            throw error;
        }
        return data;
    }

    function showAsk(message = '') {
        $('resetForm').hidden = true;
        $('askPanel').hidden = false;
        say(message, message ? 'error' : '');
    }

    async function open(value) {
        token = value;
        $('askPanel').hidden = true;
        say('กำลังตรวจสอบลิงก์…');
        try {
            info = await call('/api/password-reset/check', { token });
        } catch (error) { showAsk(error.message); return; }
        $('resetWho').textContent = `บัญชี: ${info.name || info.username} (${info.username})`;
        $('passwordFields').hidden = !info.password;
        $('newPassword').required = $('newPassword2').required = info.password;
        $('mfaNote').hidden = !info.mfa;
        $('resetForm').hidden = false;
        say('');
    }

    function takeFromAddress() {
        const found = tokenOf(location.hash);
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        return found;
    }

    $('pasteForm').onsubmit = event => {
        event.preventDefault();
        const found = tokenOf($('pasteLink').value);
        if (!found) return say('ลิงก์ไม่ถูกต้อง กรุณาคัดลอกมาให้ครบ', 'error');
        $('pasteLink').value = '';
        open(found);
    };
    $('showPassword').onchange = event => {
        $('newPassword').type = $('newPassword2').type = event.target.checked ? 'text' : 'password';
    };
    $('resetForm').onsubmit = async event => {
        event.preventDefault();
        const password = $('newPassword').value;
        if (info.password) {
            if (password !== password.trim()) return say('รหัสผ่านต้องไม่มีช่องว่างหัวท้าย', 'error');
            if (password.length < 12) return say('รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร', 'error');
            if (new TextEncoder().encode(password).length > 72) return say('รหัสผ่านยาวเกิน 72 ไบต์', 'error');
            if (password !== $('newPassword2').value) return say('รหัสผ่านทั้ง 2 ช่องไม่ตรงกัน', 'error');
        }
        $('resetSubmit').disabled = true;
        say('กำลังบันทึก…');
        try {
            await call('/api/password-reset/complete', info.password ? { token, password } : { token });
            $('resetForm').reset();
            $('resetForm').hidden = true;
            say(info.mfa
                ? 'รีเซ็ตเรียบร้อย เข้าสู่ระบบแล้วสแกน QR Code ด้วยแอป Authenticator เครื่องใหม่'
                : 'ตั้งรหัสผ่านใหม่แล้ว เข้าสู่ระบบด้วยรหัสใหม่ได้เลย', 'success');
        } catch (error) {
            if (error.status === 410) showAsk(error.message);
            else say(error.message, 'error');
        } finally { $('resetSubmit').disabled = false; }
    };

    addEventListener('hashchange', () => { const found = takeFromAddress(); if (found) open(found); });
    const first = takeFromAddress();
    if (first) open(first); else showAsk();
})();
