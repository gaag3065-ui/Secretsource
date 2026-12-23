// ศูนย์จัดการสิทธิ์: ออกลิงก์รีเซ็ตครั้งเดียวให้พนักงาน (ลืมรหัสผ่าน / เปลี่ยนโทรศัพท์)
(() => {
    const $ = id => document.getElementById(id);
    let username = '';

    const say = (text, type = '') => { $('rlStatus').textContent = text; $('rlStatus').dataset.type = type; };

    window.openResetLinkDialog = account => {
        username = account.username;
        $('rlForm').reset();
        $('rlTitle').textContent = `ลิงก์รีเซ็ตของ ${account.name || account.username} (${account.username})`;
        $('rlResult').hidden = true;
        $('rlLink').value = '';
        $('rlMake').hidden = false;
        say('');
        $('rlDialog').showModal();
    };

    $('rlClose').onclick = () => $('rlDialog').close();
    $('rlDialog').onclose = () => { $('rlLink').value = ''; };

    $('rlForm').onsubmit = async event => {
        event.preventDefault();
        if (!$('rlResult').hidden) return;   // ออกแล้ว — กด Enter ซ้ำต้องไม่ออกลิงก์ใหม่ทับของที่ส่งไปแล้ว
        const body = { password: $('rlPassword').checked, mfa: $('rlMfa').checked };
        if (!body.password && !body.mfa) return say('เลือกอย่างน้อย 1 อย่าง', 'error');
        const forUser = username;
        $('rlMake').disabled = true;
        say('กำลังออกลิงก์…');
        try {
            const response = await authFetch(`${APP_CONFIG.API_BASE_URL}/api/admin/accounts/${encodeURIComponent(forUser)}/reset-link`,
                { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
            const data = await response.json().catch(() => ({}));
            if (response.status === 404 && !data.message) throw new Error('เครื่องหลังบ้านยังไม่ได้อัปเดต (git pull แล้วรีสตาร์ท)');
            if (!response.ok || !data.success) throw new Error(data.message || 'ออกลิงก์ไม่สำเร็จ');
            if (forUser !== username || !$('rlDialog').open) return;
            $('rlLink').value = `${new URL('reset.html', location.href).href}#t=${data.token}`;
            $('rlResult').hidden = false;
            $('rlMake').hidden = true;
            say('ส่งลิงก์นี้ให้เจ้าของบัญชีเท่านั้น ใช้ได้ครั้งเดียวภายใน 30 นาที', 'success');
        } catch (error) { say(error.message, 'error'); }
        finally { $('rlMake').disabled = false; }
    };

    $('rlCopy').onclick = async () => {
        try { await navigator.clipboard.writeText($('rlLink').value); say('คัดลอกแล้ว', 'success'); }
        catch { $('rlLink').select(); say('กด Ctrl+C เพื่อคัดลอก', 'error'); }
    };
})();
