// หน้าผังพิกัด → /api/assets/map: เลือกสถานที่ → เลือกของ → ย้ายไปพิกัดปลายทาง / เปลี่ยนของชำรุดจากสต็อก / จัดแบบแปลน
(() => {
    const $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const STATUS = { IN_USE: 'ใช้งาน', SPARE: 'สต็อก', WAIT_DISPOSAL: 'รอแจ้งทำลาย', CLAIM: 'ส่งเคลม', INSPECTION: 'กำลังตรวจสอบ', TRANSFER: 'โยกย้าย', OTHER: 'อื่นๆ' };
    const state = { options: null, can: {}, view: null, selected: new Map(), picker: null, pinning: false, busy: false, request: 0 };

    function status(text, kind = '') {
        $('amStatus').textContent = text;
        $('amStatus').className = `am-status${kind ? ` is-${kind}` : ''}`;
    }
    async function api(path, body) {
        let response;
        try {
            response = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}${path}`, body
                ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
        } catch { throw new Error('เชื่อมต่อหลังบ้านไม่ได้ — ตรวจสัญญาณแล้วลองใหม่'); }
        const data = await response.json().catch(() => ({}));
        if (response.status === 404 && !data.message) throw new Error('เครื่องหลังบ้านยังไม่ได้อัปเดต (รอสักครู่แล้วลองใหม่)');
        if (!response.ok || data.success === false) throw new Error(data.message || `ทำรายการไม่สำเร็จ (${response.status})`);
        return data;
    }
    const guard = task => async event => {
        try { await task(event); } catch (error) { status(error.message, 'error'); }
    };
    const spotOf = id => state.view?.spots.find(s => s.id === id);
    const assetOf = id => state.view?.spots.flatMap(s => s.assets).find(a => a.id === id);

    function renderSpots() {
        const picking = state.selected.size > 0;
        // วาดใหม่แล้วรายการในแต่ละการ์ดต้องไม่เด้งกลับไปบนสุด
        const scrolled = new Map([...$('amSpots').querySelectorAll('.am-spot')].map(el => [el.dataset.spot, el.querySelector('.am-list').scrollTop]));
        $('amSpots').innerHTML = state.view.spots.map(s => `<section class="am-card am-spot" data-spot="${esc(s.id)}">
            <header><h2>${esc(s.name)} · ${s.total}</h2><div class="am-row">
                ${state.can.move && s.movable && picking ? `<button type="button" class="am-btn am-btn-primary" data-here="${esc(s.id)}">ย้ายมาที่นี่</button>` : ''}
                ${state.can.move && s.movable && !picking ? `<button type="button" class="am-btn" data-bring="${esc(s.id)}" data-ga-noguard>➕ ดึงของเข้า</button>` : ''}</div></header>
            <ul class="am-list">${s.assets.map(a => `<li><button type="button" class="am-item${state.selected.has(a.id) ? ' is-on' : ''}" data-asset="${esc(a.id)}" data-ga-noguard aria-pressed="${state.selected.has(a.id)}"${state.can.move ? ' draggable="true"' : ''}>
                <b>${esc(a.name)}</b><small>${esc([a.code, STATUS[a.statusCode] || a.statusCode, a.holder].filter(Boolean).join(' · '))}</small></button></li>`).join('') || '<li><small>ไม่มีของ</small></li>'}</ul>
            ${s.total > s.assets.length ? `<small>แสดง ${s.assets.length} จาก ${s.total} ชิ้น — ที่เหลือค้นหาได้ในหน้าทะเบียน</small>` : ''}</section>`).join('');
        for (const el of $('amSpots').querySelectorAll('.am-spot')) el.querySelector('.am-list').scrollTop = scrolled.get(el.dataset.spot) || 0;
        $('amBar').hidden = !picking;
        $('amReplace').hidden = !(state.can.replace && state.selected.size === 1);
        $('amCount').textContent = `เลือก ${state.selected.size} ชิ้น`;
    }

    function renderPlan() {
        const view = state.view;
        $('amPlanCard').hidden = !view.image;
        if (view.image) $('amImage').src = view.image; else $('amImage').removeAttribute('src');
        window.AssetPlan.draw($('amPins'), view.spots);
        const keep = $('amPinSpot').value;
        $('amPinSpot').innerHTML = view.spots.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
        if (spotOf(keep)) $('amPinSpot').value = keep;
        if (!view.image) setPinning(false);
        $('amAddSpot').hidden = !view.canAddSpot;
        $('amPinMode').hidden = !view.image;
    }
    function setPinning(on) {
        state.pinning = on;
        $('amPinPick').hidden = !on;
        $('amPlan').classList.toggle('is-pinning', on);
        $('amPinMode').classList.toggle('is-on', on);
        $('amPinMode').setAttribute('aria-pressed', String(on));
    }

    function closePicker() { state.picker = null; $('amPicker').hidden = true; }
    // ล้างของสถานที่เดิมออกจากจอ — ระหว่างโหลดหรือโหลดไม่ได้ ต้องกดแก้ของเดิมไม่ได้
    function clearView() {
        state.view = null;
        $('amSpots').innerHTML = '';
        for (const id of ['amTools', 'amPlanCard', 'amBar']) $(id).hidden = true;
        setPinning(false);
    }
    async function load() {
        const id = $('amPlace').value, mine = ++state.request;
        state.selected.clear();
        $('amBar').hidden = true;
        closePicker();
        history.replaceState(null, '', id ? `#${id}` : location.pathname);
        if (state.view?.id !== id) clearView();
        if (!id) return status('เลือกอาคารหรือห้อง');
        status('กำลังโหลด…');
        const view = await api(`/api/assets/map/place/${id}`);
        if (mine !== state.request) return;   // เปลี่ยนสถานที่ไปแล้ว
        state.view = view;
        $('amTools').hidden = !state.can.plan;
        renderPlan();
        renderSpots();
        status('');
    }

    /** เขียนลงฐานข้อมูลแล้วโหลดผังใหม่เสมอ (สำเร็จหรือไม่) */
    async function write(path, body, message) {
        if (state.busy) return;
        state.busy = true;
        status('กำลังบันทึก…');
        let failure = null, data = null;
        try {
            try { data = await api(path, body); } catch (error) { failure = error; }
            await load().catch(error => { failure = failure || new Error(`บันทึกแล้ว แต่โหลดผังไม่สำเร็จ: ${error.message}`); });
            if (failure) status(failure.message, 'error'); else status(message(data), 'done');
        } finally { state.busy = false; }
    }

    async function moveTo(spotId) {
        const spot = spotOf(spotId), count = state.selected.size;
        if (!count || !spot?.movable || !window.confirm(`ย้าย ${count} ชิ้น ไปที่ "${spot.name}"?`)) return;
        await write('/api/assets/map/move', { to: spotId, items: [...state.selected].map(([id, from]) => ({ id, from })) }, d => `ย้ายแล้ว ${d.moved} ชิ้น`);
    }

    async function search() {
        const picker = state.picker;
        if (!picker) return;
        const data = await api(`/api/assets/map/search?companyId=${encodeURIComponent(picker.companyId)}&q=${encodeURIComponent($('amQuery').value.trim())}${picker.mode === 'replace' ? '&stock=1' : ''}`);
        if (state.picker !== picker) return;
        picker.found = data.assets;
        $('amResults').innerHTML = data.assets.map(a => `<li><button type="button" class="am-item" data-pick="${esc(a.id)}"><b>${esc(a.name)}</b><small>${esc([a.code, STATUS[a.statusCode] || a.statusCode, a.path].join(' · '))}</small></button></li>`).join('')
            || `<li><small>${picker.mode === 'replace' ? 'ไม่พบของในสต็อกที่ตรงคำค้น (ลองลบคำค้นออก)' : 'ไม่พบของที่ค้นหา'}</small></li>`;
    }
    async function openPicker(picker, title, query) {
        if (!picker.companyId) throw new Error('สถานที่นี้ไม่ได้ระบุบริษัท — เลือกของจากพิกัดอื่นแล้วกด "ย้ายมาที่นี่" แทน');
        state.picker = picker;
        $('amPicker').hidden = false;
        $('amPickTitle').textContent = title;
        $('amNoteField').hidden = picker.mode !== 'replace';
        $('amNote').value = '';
        $('amQuery').value = query;
        $('amResults').innerHTML = '';
        $('amPicker').scrollIntoView({ block: 'start' });   // แถบล่างจอจะได้ไม่บังรายการให้เลือก
        await search();
    }

    async function pick(id) {
        const picker = state.picker, asset = picker?.found?.find(a => a.id === id);
        if (!asset) return;
        if (picker.mode === 'bring') {
            const spot = spotOf(picker.spotId);
            if (!window.confirm(`ย้าย ${asset.code} จาก "${asset.path}" มาที่ "${spot.name}"?`)) return;
            await write('/api/assets/map/move', { to: spot.id, items: [{ id: asset.id, from: asset.locationId }] }, d => `ย้ายแล้ว ${d.moved} ชิ้น`);
        } else {
            const note = $('amNote').value.trim();
            if (!window.confirm(`${picker.broken.code} → รอแจ้งทำลาย\nใช้ ${asset.code} จากสต็อกแทน?`)) return;
            await write('/api/assets/map/replace', { brokenId: picker.broken.id, brokenFrom: picker.broken.locationId, stockId: asset.id, note },
                d => `เปลี่ยนแล้ว: ${d.broken} รอแจ้งทำลาย · ใช้ ${d.replacement} แทน`);
        }
    }

    function toggle(id) {
        const asset = assetOf(id);
        if (!state.can.move || !asset) return;
        if (state.selected.has(id)) state.selected.delete(id); else state.selected.set(id, asset.locationId);
        closePicker();
        renderSpots();
    }

    $('amPlace').addEventListener('change', guard(load));
    $('amSpots').addEventListener('click', guard(async event => {
        const asset = event.target.closest('[data-asset]'), here = event.target.closest('[data-here]'), bring = event.target.closest('[data-bring]');
        if (asset) toggle(asset.dataset.asset);
        if (here) await moveTo(here.dataset.here);
        if (bring) { const spot = spotOf(bring.dataset.bring); await openPicker({ mode: 'bring', spotId: spot.id, companyId: spot.companyId || state.view.companyId }, `ดึงของเข้า "${spot.name}"`, ''); }
    }));
    // ลากแล้ววาง (คอมพิวเตอร์)
    $('amSpots').addEventListener('dragstart', event => {
        const id = event.target.closest?.('[data-asset]')?.dataset.asset;
        if (!id) return;
        event.dataTransfer.setData('text/plain', id);
        if (!state.selected.has(id)) { state.selected.set(id, assetOf(id).locationId); event.target.classList.add('is-on'); }
    });
    for (const zone of [$('amSpots'), $('amPins')]) {
        zone.addEventListener('dragover', event => { const t = event.target.closest('[data-spot]'); if (t && spotOf(t.dataset.spot)?.movable) { event.preventDefault(); t.classList.add('is-drop'); } });
        zone.addEventListener('dragleave', event => event.target.closest('[data-spot]')?.classList.remove('is-drop'));
        zone.addEventListener('drop', guard(async event => {
            const t = event.target.closest('[data-spot]');
            if (!t) return;
            event.preventDefault();
            t.classList.remove('is-drop');
            await moveTo(t.dataset.spot);
            if (state.selected.size) renderSpots();
        }));
    }
    document.addEventListener('dragend', () => { if (state.view && state.selected.size) renderSpots(); });

    $('amPlan').addEventListener('click', guard(async event => {
        if (!state.view) return;
        if (state.pinning) {
            if (event.clientX === 0 && event.clientY === 0) return;   // คลิกจากแป้นพิมพ์ไม่มีตำแหน่ง
            const view = state.view, spotId = $('amPinSpot').value;
            const point = window.AssetPlan.pointOf($('amPins'), event);
            await api(`/api/assets/map/place/${view.id}/pins`, { spotId, ...point });
            if (state.view !== view) return;   // เปลี่ยนสถานที่ระหว่างบันทึกหมุด
            spotOf(spotId).pin = point;
            window.AssetPlan.draw($('amPins'), state.view.spots);
            return status(`วางหมุด ${spotOf(spotId).name} แล้ว`, 'done');
        }
        const pin = event.target.closest('[data-spot]');
        if (!pin) return;
        if (state.selected.size) await moveTo(pin.dataset.spot);
        else document.querySelector(`#amSpots [data-spot="${CSS.escape(pin.dataset.spot)}"]`)?.scrollIntoView({ block: 'start' });
    }));
    $('amPins').addEventListener('keydown', event => { if (event.key === 'Enter') event.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });

    $('amReplace').addEventListener('click', guard(replaceSelected));
    $('amClear').addEventListener('click', () => { state.selected.clear(); closePicker(); renderSpots(); });
    async function replaceSelected() {
        const [id] = state.selected.keys(), broken = assetOf(id);
        const companyId = state.view.spots.find(s => s.id === broken.locationId)?.companyId || state.view.companyId;
        await openPicker({ mode: 'replace', broken, companyId }, `เปลี่ยนของชำรุด: ${broken.name} (${broken.code})`, broken.name);
    }
    let timer = null;
    $('amQuery').addEventListener('input', () => { window.clearTimeout(timer); timer = window.setTimeout(guard(search), 300); });
    $('amResults').addEventListener('click', guard(async event => { const b = event.target.closest('[data-pick]'); if (b) await pick(b.dataset.pick); }));
    $('amPickCancel').addEventListener('click', closePicker);

    $('amUpload').addEventListener('click', () => $('amFile').click());
    $('amFile').addEventListener('change', guard(async () => {
        const file = $('amFile').files[0];
        $('amFile').value = '';
        if (!file || !state.view) return;
        const place = state.view.id;
        const image = await window.AssetPlan.shrink(file);
        if (state.view?.id !== place) return status('เปลี่ยนสถานที่ระหว่างเตรียมรูป ยังไม่ได้บันทึก', 'error');
        await write(`/api/assets/map/place/${place}/image`, { image }, () => 'บันทึกรูปแบบแปลนแล้ว กด "จัดหมุด" เพื่อวางพิกัด');
    }));
    $('amPinMode').addEventListener('click', () => setPinning(!state.pinning));
    $('amAddSpot').addEventListener('click', guard(async () => {
        if (!state.view) return;
        const name = (window.prompt('ชื่อพิกัดใหม่ เช่น A1') || '').trim();
        if (name) await write(`/api/assets/map/place/${state.view.id}/spots`, { name }, () => `เพิ่มพิกัด ${name} แล้ว`);
    }));

    guard(async () => {
        let session;
        try { session = await api('/api/session'); }
        catch (error) { throw new Error(`กรุณาเข้าสู่ระบบจากหน้าหลักก่อน (${error.message})`); }
        if (session.csrfToken) sessionStorage.setItem('csrfToken', session.csrfToken);
        const p = session.permissions || {};
        if (!p.ViewAssets) throw new Error('บัญชีนี้ไม่มีสิทธิ์ดูทรัพย์สิน');
        state.can = { move: Boolean(p.TransferAssets), replace: Boolean(p.TransferAssets && p.ChangeAssetStatus), plan: Boolean(p.ManageAssetMasters) };
        state.options = await api('/api/assets/map/options');
        const code = new Map(state.options.companies.map(c => [c.id, c.code]));
        $('amPlace').innerHTML = '<option value="">เลือก…</option>' + state.options.locations.filter(l => l.type !== 'POSITION')
            .map(l => `<option value="${esc(l.id)}">${esc(code.get(l.companyId) ? `${code.get(l.companyId)} · ` : '')}${esc(l.path)}</option>`).join('');
        $('amPlace').disabled = false;
        const wanted = location.hash.slice(1);
        if (state.options.locations.some(l => l.id === wanted)) $('amPlace').value = wanted;
        await load();
    })();
})();
