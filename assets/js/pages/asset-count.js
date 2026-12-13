// หน้าตรวจนับทรัพย์สิน → /api/assets/count: เปิดรอบ → เลือกห้อง → สแกน/พิมพ์ → ย้าย/ถ่ายรูป → ส่งออก/ปิดรอบ
(() => {
    const $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const CHIPS = [['missing', 'ยังไม่พบ'], ['counted', 'นับแล้ว'], ['elsewhere', 'พบคนละที่'], ['unknown', 'ไม่มีในทะเบียน']];
    const state = { options: null, can: {}, round: null, filter: 'missing', page: 1, busy: false, photoAsset: null, unsent: new Map() };

    function status(text, kind = '') {
        $('acStatus').textContent = text;
        $('acStatus').className = `ac-status${kind ? ` is-${kind}` : ''}`;
    }
    async function api(path, body) {
        let response;
        try {
            response = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}${path}`, body
                ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
        } catch { throw new Error('เชื่อมต่อหลังบ้านไม่ได้ — ตรวจสัญญาณแล้วลองใหม่'); }
        const data = await response.json().catch(() => ({}));
        if (response.status === 404 && !data.message) throw new Error('เครื่องหลังบ้านยังไม่ได้อัปเดต (รอสักครู่แล้วลองใหม่)');
        if (!response.ok || data.success === false) throw Object.assign(new Error(data.message || `ทำรายการไม่สำเร็จ (${response.status})`), { data });
        return data;
    }
    const guard = task => async event => {
        event?.preventDefault();
        try { await task(event); } catch (error) { status(error.message, 'error'); }
    };
    const fill = (select, items, first) => { select.innerHTML = (first === undefined ? '' : `<option value="">${esc(first)}</option>`) + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(''); };
    const locationsFor = companyId => state.options.locations.filter(l => !l.companyId || l.companyId === companyId);
    const progress = s => `นับแล้ว ${s.counted}/${s.total}${s.elsewhere ? ` · พบคนละที่ ${s.elsewhere}` : ''}${s.unknown ? ` · ไม่มีในทะเบียน ${s.unknown}` : ''}`;

    async function showHome() {
        window.AssetScanner.stop();
        state.round = null;
        history.replaceState(null, '', location.pathname + location.search);
        $('acRound').hidden = true;
        $('acHome').hidden = false;
        const { rounds } = await api('/api/assets/count');
        $('acRounds').innerHTML = rounds.map(r => `<button type="button" class="ac-btn ac-round" data-round="${esc(r.id)}">
            <span>${r.status === 'OPEN' ? '🟢' : '🔒'} ${esc(r.name)}</span><small>${esc(r.companyCode)} · ${esc(r.scope)} · ${esc(progress(r.summary))}</small></button>`).join('')
            || '<p class="ac-sub">ยังไม่มีรอบตรวจนับ</p>';
        status('');
    }

    function renderSummary() {
        const s = state.round.summary;
        const counts = { missing: s.missing, counted: s.counted + s.extra, elsewhere: s.elsewhere, unknown: s.unknown };
        $('acSummary').innerHTML = CHIPS.map(([k, label]) => `<button type="button" class="ac-btn${state.filter === k ? ' is-on' : ''}" data-filter="${k}">${label} ${counts[k]}</button>`).join('');
        $('acScopeText').textContent = `${state.round.companyCode} · ${state.round.scope} · ${progress(s)}${s.moved ? ` · ย้ายแล้ว ${s.moved}` : ''}`;
    }

    async function loadList(more = false) {
        state.page = more ? state.page + 1 : 1;
        const data = await api(`/api/assets/count/${state.round.id}/items?filter=${state.filter}&page=${state.page}`);
        const html = data.items.map(i => `<li><b>${esc(i.code)}</b><span>${esc(i.name)}</span>
            <small>${esc([i.state, i.expected && `ทะเบียน: ${i.expected}`, i.found && `พบที่: ${i.found}`, i.holder && `ผู้ถือ: ${i.holder}`].filter(Boolean).join(' · '))}</small></li>`).join('');
        if (more) $('acList').insertAdjacentHTML('beforeend', html); else $('acList').innerHTML = html || '<li>ไม่มีรายการ</li>';
        $('acListTitle').textContent = CHIPS.find(c => c[0] === state.filter)[1];
        $('acMore').hidden = !data.more;
    }

    async function openRound(id) {
        window.AssetScanner.stop();
        const { round } = await api(`/api/assets/count/${id}`);
        state.round = round;
        state.filter = 'missing';
        history.replaceState(null, '', `#${round.id}`);
        $('acHome').hidden = true;
        $('acRound').hidden = false;
        $('acTitle').textContent = round.name;
        const company = state.options.companies.find(c => c.code === round.companyCode);
        const rooms = locationsFor(company?.id).filter(l => l.countable);
        fill($('acRoom'), rooms.map(l => [l.id, l.path]), 'เลือกห้อง…');
        const wanted = localStorage.getItem(`acRoom:${round.id}`) || round.locationId;
        $('acRoom').value = rooms.some(l => l.id === wanted) ? wanted : '';
        $('acExport').hidden = !state.can.export;
        renderUnsent();
        const open = round.status === 'OPEN';
        $('acScanPanel').hidden = !open || !state.can.count;
        $('acClose').hidden = !open || !state.can.count;
        $('acVideo').hidden = true;
        $('acCamera').textContent = '📷 เปิดกล้องสแกน';
        $('acLast').hidden = true;
        renderSummary();
        await loadList();
        status(open ? '' : 'รอบนี้ปิดแล้ว — ดูและส่งออกได้อย่างเดียว');
    }

    function showResult(data, roomId) {
        const card = $('acLast'), a = data.asset;
        const title = data.result === 'unknown' ? `❌ ไม่มีในทะเบียน: ${data.code}` : data.result === 'elsewhere' ? `⚠ พบคนละที่: ${a.code}` : `✅ นับแล้ว: ${a.code}`;
        card.className = `ac-last${data.result === 'unknown' ? ' is-bad' : data.result === 'elsewhere' || data.warnings.length ? ' is-warn' : ''}`;
        card.innerHTML = `<strong>${esc(title)}</strong>${a ? `<span>${esc(a.name)}${a.serial ? ` · S/N ${esc(a.serial)}` : ''}</span><span>ผู้ถือ: ${esc(a.holder || '-')}</span><span>ทะเบียนระบุ: ${esc(a.locationPath)}</span>` : '<span>จดไว้ในรอบนี้แล้ว — แจ้งขึ้นทะเบียนภายหลังได้</span>'}
            ${data.already ? '<span class="ac-warn">สแกนซ้ำ (เคยนับแล้ว)</span>' : ''}${data.warnings.map(w => `<span class="ac-warn">⚠ ${esc(w)}</span>`).join('')}
            <div class="ac-row">${a && data.canMove && state.can.transfer ? `<button type="button" class="ac-btn ac-btn-primary" data-move="${esc(a.id)}" data-room="${esc(roomId)}">ย้ายมาห้องนี้</button>` : ''}
            ${a && state.can.photo ? `<button type="button" class="ac-btn" data-photo="${esc(a.id)}" data-code="${esc(a.code)}">📷 ถ่ายรูป</button>` : ''}</div>`;
        card.hidden = false;
    }

    // รหัสที่ส่งไม่สำเร็จค้างอยู่บนจอจนกว่าจะบันทึกได้หรือผู้ใช้กดทิ้ง (สแกนชิ้นถัดไปไม่ลบทิ้ง)
    function renderUnsent() {
        if (!state.round) return;   // กดกลับหน้ารายการระหว่างกำลังส่ง — รหัสยังเก็บอยู่ใน state.unsent
        const rows = [...state.unsent].filter(([, u]) => u.roundId === state.round.id);
        $('acUnsent').hidden = !rows.length;
        $('acUnsent').innerHTML = rows.map(([key, u]) => `<li><b>ยังไม่ได้บันทึก: ${esc(u.code)}</b><small>${esc(u.message)}</small>
            <div class="ac-row"><button type="button" class="ac-btn" data-retry="${esc(key)}">ส่งใหม่</button><button type="button" class="ac-btn" data-drop="${esc(key)}">ทิ้ง</button></div></li>`).join('');
    }

    async function count(code, roomId = $('acRoom').value) {
        if (!roomId) { status('เลือกห้องที่กำลังนับก่อน', 'error'); return; }
        const roundId = state.round.id, key = `${roundId}|${roomId}|${code.toUpperCase()}`;
        const keep = message => { state.unsent.set(key, { code, roomId, roundId, message }); renderUnsent(); status(`ยังไม่ได้บันทึก ${code}: ${message}`, 'error'); };
        if (state.busy) return keep('กำลังบันทึกชิ้นก่อนหน้า กด "ส่งใหม่"');
        state.busy = true;
        status(`กำลังบันทึก ${code}…`);
        try {
            let data;
            try { data = await api(`/api/assets/count/${roundId}/scan`, { code, locationId: roomId }); }
            catch (error) { return keep(error.message); }
            state.unsent.delete(key);
            renderUnsent();
            if (state.round?.id !== roundId) return;
            state.round.summary = data.summary;
            showResult(data, roomId);
            if ($('acCode').value.trim() === code) $('acCode').value = '';
            renderSummary();
            status('');
            await loadList().catch(error => status(`บันทึก ${code} แล้ว แต่โหลดรายการไม่สำเร็จ: ${error.message}`, 'error'));
        } finally { state.busy = false; }
    }

    // ย่อรูปจากกล้องก่อนส่ง (ด้านยาวไม่เกิน 1600px)
    async function shrink(file) {
        const image = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
        const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.82);
    }
    async function savePhoto(file, asset) {
        status(`กำลังอัปโหลดรูป ${asset.code}…`);
        const fileData = await shrink(file);
        const safe = asset.code.replace(/[^A-Za-z0-9_-]/g, '_');
        const storedFileName = `Asset_ASSET_PHOTO_${safe}_${Date.now()}.jpg`;
        const uploaded = await api('/api/upload-drive', { caseId: safe, fileName: storedFileName, fileData, uploadContext: 'ASSET' });
        await api(`/api/assets/${encodeURIComponent(asset.id)}/attachments`, {
            attachmentType: 'ASSET_PHOTO', originalFileName: file.name || storedFileName, storedFileName,
            storageFileId: uploaded.fileId, fileUrl: uploaded.fileUrl, mimeType: 'image/jpeg', fileSize: Math.floor((fileData.length - fileData.indexOf(',') - 1) * 3 / 4)
        });
        status(`บันทึกรูปของ ${asset.code} แล้ว`, 'done');
    }

    async function exportCsv() {
        const { round, rows } = await api(`/api/assets/count/${state.round.id}/export`);
        // ค่าที่ขึ้นต้นด้วย = + - @ ใส่ ' กันโปรแกรมตารางตีเป็นสูตร
        const cell = v => { const t = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
        const head = ['หมายเลขทรัพย์สิน', 'รายการ', 'S/N', 'ผู้ถือ', 'ผลนับ', 'ที่อยู่ตามทะเบียน', 'พบที่', 'ผู้นับ', 'เวลานับ'];
        const lines = [head, ...rows.map(r => [r.code, r.name, r.serial, r.holder, r.state, r.expected, r.found, r.countedBy, r.countedAt ? new Date(r.countedAt).toLocaleString('th-TH') : ''])];
        const link = Object.assign(document.createElement('a'), {
            href: URL.createObjectURL(new Blob(['﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })),
            download: `${round.name.replace(/[<>:"/\\|?*]/g, '_')}.csv`
        });
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    $('acCompany').addEventListener('change', () => fill($('acScope'), locationsFor($('acCompany').value).map(l => [l.id, l.path]), 'ทุกพื้นที่'));
    $('acCreate').addEventListener('submit', guard(async () => {
        status('กำลังเปิดรอบ…');
        const { round } = await api('/api/assets/count', { name: $('acName').value, companyId: $('acCompany').value, locationId: $('acScope').value || null });
        await openRound(round.id);
    }));
    $('acRounds').addEventListener('click', guard(async event => { const b = event.target.closest('[data-round]'); if (b) await openRound(b.dataset.round); }));
    $('acBack').addEventListener('click', guard(showHome));
    $('acSummary').addEventListener('click', guard(async event => {
        const b = event.target.closest('[data-filter]');
        if (!b) return;
        state.filter = b.dataset.filter;
        renderSummary();
        await loadList();
    }));
    $('acMore').addEventListener('click', guard(() => loadList(true)));
    $('acRoom').addEventListener('change', () => { localStorage.setItem(`acRoom:${state.round.id}`, $('acRoom').value); $('acLast').hidden = true; status(''); });
    $('acManual').addEventListener('submit', guard(async () => { const code = $('acCode').value.trim(); if (code) await count(code); }));
    $('acCamera').addEventListener('click', guard(async () => {
        const off = () => { window.AssetScanner.stop(); $('acVideo').hidden = true; $('acCamera').textContent = '📷 เปิดกล้องสแกน'; };
        if (!$('acVideo').hidden) return off();
        if (!window.AssetScanner.supported()) throw new Error('เบราว์เซอร์นี้สแกนบาร์โค้ดไม่ได้ (ใช้ Chrome บน Android) — พิมพ์เลขแทนได้');
        $('acVideo').hidden = false;
        $('acCamera').textContent = 'ปิดกล้อง';
        try { await window.AssetScanner.start($('acVideo'), count); }
        catch { off(); throw new Error('เปิดกล้องไม่ได้ — อนุญาตการใช้กล้องแล้วลองใหม่ หรือพิมพ์เลขแทน'); }
    }));
    $('acLast').addEventListener('click', guard(async event => {
        const move = event.target.closest('[data-move]'), photo = event.target.closest('[data-photo]');
        if (photo) { state.photoAsset = { id: photo.dataset.photo, code: photo.dataset.code }; $('acPhoto').click(); }
        if (!move || !window.confirm('ย้ายทรัพย์สินนี้มาห้องที่กำลังนับ?')) return;
        move.disabled = true;
        try {
            const data = await api(`/api/assets/count/${state.round.id}/move`, { assetId: move.dataset.move, locationId: move.dataset.room });
            state.round.summary = data.summary;
            move.remove();
            renderSummary();
            status('ย้ายในทะเบียนแล้ว', 'done');
            await loadList();
        } finally { move.disabled = false; }
    }));
    $('acUnsent').addEventListener('click', guard(async event => {
        const retry = event.target.closest('[data-retry]'), drop = event.target.closest('[data-drop]');
        if (drop) { state.unsent.delete(drop.dataset.drop); renderUnsent(); status(''); }
        const item = retry && state.unsent.get(retry.dataset.retry);
        if (item) await count(item.code, item.roomId);
    }));
    $('acPhoto').addEventListener('change', guard(async () => {
        const file = $('acPhoto').files[0], asset = state.photoAsset;
        $('acPhoto').value = '';
        if (file && asset) await savePhoto(file, asset);
    }));
    $('acExport').addEventListener('click', guard(exportCsv));
    $('acClose').addEventListener('click', guard(async () => {
        if (!window.confirm('ปิดรอบนี้? ปิดแล้วจะสแกนหรือย้ายในรอบนี้ไม่ได้อีก')) return;
        await api(`/api/assets/count/${state.round.id}/close`, {});
        await openRound(state.round.id);
    }));
    window.addEventListener('beforeunload', event => { if (state.unsent.size) event.preventDefault(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !$('acVideo').hidden) { window.AssetScanner.stop(); $('acVideo').hidden = true; $('acCamera').textContent = '📷 เปิดกล้องสแกน'; } });

    guard(async () => {
        let session;
        try { session = await api('/api/session'); }
        catch (error) { throw new Error(`กรุณาเข้าสู่ระบบจากหน้าหลักก่อน (${error.message})`); }
        if (session.csrfToken) sessionStorage.setItem('csrfToken', session.csrfToken);
        const p = session.permissions || {};
        if (!p.ViewAssets) throw new Error('บัญชีนี้ไม่มีสิทธิ์ดูทรัพย์สิน');
        state.can = { count: Boolean(p.UpdateAssets), transfer: Boolean(p.TransferAssets), photo: Boolean(p.UploadFiles && p.UploadAssetFiles), export: Boolean(p.ExportAssetReports) };
        state.options = await api('/api/assets/count/options');
        fill($('acCompany'), state.options.companies.map(c => [c.id, c.code]));
        $('acCompany').dispatchEvent(new Event('change'));
        $('acName').value = `นับทรัพย์สิน ${new Date().toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}`;
        $('acCreate').hidden = !state.can.count;
        const wanted = location.hash.slice(1);
        if (wanted) await openRound(wanted).catch(showHome); else await showHome();
    })();
})();
