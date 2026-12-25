// ช่องลายเซ็นของใบรับ - ส่งเงินสด: เซ็นด้วยเมาส์/นิ้ว หรืออัปรูป → ตัดขอบว่าง + พื้นกระดาษโปร่งใส (หลังบ้านจึงวางกึ่งกลางเส้นได้พอดี)
// รูปลายเซ็นอยู่ในหน่วยความจำของหน้านี้เท่านั้น ไม่เก็บลงเครื่อง
// ใช้: const signs = CashSign.create({ form, onError }) · signs.values() · signs.clear()
window.CashSign = (() => {
    const MAX_W = 440, MAX_H = 170;          // ขนาดรูปที่ส่งให้หลังบ้าน (ช่องในเอกสาร 88×34pt)
    const PAD_W = 800, PAD_H = 300;

    document.head.insertAdjacentHTML('beforeend', `<style>
        .cr-signer { display: grid; gap: 6px; align-content: start; min-width: 0; }
        .cr-sign { display: grid; gap: 6px; }
        .cr-sign-view { display: flex; align-items: center; justify-content: center; height: 72px; border: 1px dashed #c5ccd4; border-radius: 9px; background: #fbfcfd; color: #98a2b3; font-size: 12.5px; }
        .cr-sign-view img { max-width: calc(100% - 12px); max-height: 62px; }
        .cr-sign-actions { display: flex; flex-wrap: wrap; gap: 6px; }
        .cr-form .cr-sign-actions button { display: inline-flex; align-items: center; min-height: 34px; box-sizing: border-box; border: 1px solid #d0d5dd; border-radius: 9px; padding: 4px 12px; background: #fff; color: #344054; font: inherit; font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer; }
        .cr-form .cr-sign-actions [data-sign="remove"] { color: #b42318; }
        .cr-form .cr-sign-actions [hidden] { display: none; }
        .cr-pad { width: min(640px, calc(100vw - 20px)); border: 0; border-radius: 16px; padding: 16px; box-shadow: 0 24px 70px rgba(16,24,40,.35); overflow-wrap: anywhere; }
        .cr-pad::backdrop { background: rgba(16,24,40,.45); }
        .cr-pad h3 { margin: 0 0 10px; font-size: 16px; }
        .cr-pad canvas { display: block; width: 100%; box-sizing: border-box; aspect-ratio: 8 / 3; border: 1px dashed #98a2b3; border-radius: 10px; background: #fff; touch-action: none; cursor: crosshair; }
        .cr-pad p { min-height: 18px; margin: 6px 0; color: #b42318; font-size: 12.5px; }
        .cr-pad-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
        .cr-pad-actions button { border: 1px solid #d0d5dd; border-radius: 10px; padding: 9px 16px; background: #fff; font: inherit; font-weight: 600; white-space: nowrap; cursor: pointer; }
        .cr-pad-actions [data-pad="clear"] { margin-right: auto; }
        .cr-pad-actions [data-pad="ok"] { border-color: #087f74; background: #087f74; color: #fff; }
    </style>`);

    const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

    // ค่าสูงสุด/ต่ำสุดในหน้าต่างกว้าง 2r+1 ตามแนวเดียว (van Herk — เวลาคงที่ต่อจุด)
    function slide(src, dst, start, step, n, r, pick) {
        const size = 2 * r + 1, at = i => src[start + step * Math.max(0, Math.min(n - 1, i - r))], total = n + 2 * r;
        const left = new Float32Array(total), right = new Float32Array(total);
        for (let i = 0; i < total; i++) left[i] = i % size ? pick(left[i - 1], at(i)) : at(i);
        for (let i = total - 1; i >= 0; i--) right[i] = i % size === size - 1 || i === total - 1 ? at(i) : pick(right[i + 1], at(i));
        for (let i = 0; i < n; i++) dst[start + step * i] = pick(right[i], left[i + 2 * r]);
    }
    // ความสว่างของ "พื้นหลัง" ทีละจุด (ปิดช่องเส้นหมึกที่แคบกว่าหน้าต่าง) → เงาไล่ระดับและขอบโต๊ะถือเป็นพื้นหลัง ไม่ใช่หมึก
    function background(gray, width, height, r) {
        let current = gray;
        for (const pick of [Math.max, Math.min]) {
            const rows = new Float32Array(gray.length), both = new Float32Array(gray.length);
            for (let y = 0; y < height; y++) slide(current, rows, y * width, 1, width, r, pick);
            for (let x = 0; x < width; x++) slide(rows, both, x, width, height, r, pick);
            current = both;
        }
        return current;
    }
    // ก้อนหมึกที่แนบขอบรูปเป็นแนวยาว = ขอบกระดาษ/ของที่ติดมาในภาพ (เส้นลายเซ็นแตะขอบได้แค่เป็นจุด)
    function dropEdges(data, width, height) {
        const ink = p => data[p * 4 + 3] > 60, seen = new Uint8Array(width * height);
        const edge = [];
        for (let x = 0; x < width; x++) edge.push(x, (height - 1) * width + x);
        for (let y = 0; y < height; y++) edge.push(y * width, y * width + width - 1);
        for (const from of edge) {
            if (seen[from] || !ink(from)) continue;
            const stack = [from], part = [];
            const touch = [0, 0, 0, 0];
            seen[from] = 1;
            while (stack.length) {
                const p = stack.pop(), x = p % width, y = (p - x) / width;
                part.push(p);
                if (y === 0) touch[0]++;
                if (y === height - 1) touch[1]++;
                if (x === 0) touch[2]++;
                if (x === width - 1) touch[3]++;
                for (const [on, q] of [[x > 0, p - 1], [x < width - 1, p + 1], [y > 0, p - width], [y < height - 1, p + width]]) {
                    if (on && !seen[q] && ink(q)) { seen[q] = 1; stack.push(q); }
                }
            }
            if (touch.some((n, side) => n > 0.15 * (side < 2 ? width : height))) for (const p of part) data[p * 4 + 3] = 0;
        }
    }

    // ตัดพื้นกระดาษออก (เทียบกับพื้นรอบๆ จุดนั้น) แล้วครอบเฉพาะเส้นหมึก · คืน '' ถ้าไม่พบลายเซ็น
    function toInk(source) {
        const { width, height } = source;
        const image = source.getContext('2d').getImageData(0, 0, width, height), d = image.data;
        const gray = new Float32Array(width * height);
        for (let p = 0; p < gray.length; p++) gray[p] = 0.299 * d[p * 4] + 0.587 * d[p * 4 + 1] + 0.114 * d[p * 4 + 2];
        const paper = background(gray, width, height, Math.max(15, Math.round(Math.max(width, height) / 50)));
        const columns = new Array(width).fill(0), rows = new Array(height).fill(0);
        let ink = 0;
        for (let p = 0; p < gray.length; p++) d[p * 4 + 3] = Math.max(0, Math.min(255, (paper[p] - gray[p] - 30) * 255 / 60));
        dropEdges(d, width, height);
        for (let p = 0; p < gray.length; p++) {
            if (d[p * 4 + 3] > 60) { columns[p % width]++; rows[Math.floor(p / width)]++; ink++; }
        }
        // แถว/คอลัมน์ที่มีจุดเดียว = ฝุ่น ไม่นับเป็นขอบของลายเซ็น
        const first = list => list.findIndex(n => n >= 2), last = list => list.length - 1 - [...list].reverse().findIndex(n => n >= 2);
        if (ink < 40 || first(columns) < 0 || first(rows) < 0) return '';
        if (ink > width * height * 0.4) throw new Error('พื้นหลังของรูปเข้มเกินไป — ถ่ายลายเซ็นบนกระดาษขาวให้สว่าง');
        source.getContext('2d').putImageData(image, 0, 0);
        const x = Math.max(0, first(columns) - 2), y = Math.max(0, first(rows) - 2);
        const w = Math.min(width, last(columns) + 3) - x, h = Math.min(height, last(rows) + 3) - y;
        const scale = Math.min(1, MAX_W / w, MAX_H / h);
        const out = canvasOf(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
        out.getContext('2d').drawImage(source, x, y, w, h, 0, 0, out.width, out.height);
        return out.toDataURL('image/png');
    }

    async function fromFile(file) {
        let bitmap;
        try { bitmap = await createImageBitmap(file); } catch { throw new Error('เปิดรูปนี้ไม่ได้ — ใช้ไฟล์ JPG, PNG หรือ WEBP'); }
        const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
        const canvas = canvasOf(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';                       // รูปพื้นโปร่งใสให้ถือเป็นกระดาษขาว
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const url = toInk(canvas);
        if (!url) throw new Error('ไม่พบลายเซ็นในรูป — ใช้ปากกาสีเข้มบนกระดาษขาว');
        return url;
    }

    function openPad(title, done) {
        const dialog = Object.assign(document.createElement('dialog'), { className: 'cr-pad' });
        dialog.innerHTML = `<h3></h3><canvas width="${PAD_W}" height="${PAD_H}" aria-label="พื้นที่เซ็น"></canvas><p role="status"></p>
            <div class="cr-pad-actions"><button type="button" data-pad="clear">ล้าง</button><button type="button" data-pad="cancel">ยกเลิก</button><button type="button" data-pad="ok">ใช้ลายเซ็นนี้</button></div>`;
        dialog.querySelector('h3').textContent = `เซ็นชื่อ · ${title}`;
        document.body.append(dialog);
        const canvas = dialog.querySelector('canvas'), ctx = canvas.getContext('2d'), message = dialog.querySelector('p');
        let pointer = null, hasInk = false;
        const close = () => { dialog.close(); dialog.remove(); };
        const point = event => {
            const box = canvas.getBoundingClientRect();
            return { x: (event.clientX - box.left) * PAD_W / box.width, y: (event.clientY - box.top) * PAD_H / box.height, scale: PAD_W / box.width };
        };
        canvas.addEventListener('pointerdown', event => {
            if (pointer !== null) return;              // ฝ่ามือ/นิ้วที่สองไม่ทำให้เส้นกระโดด
            event.preventDefault();
            pointer = event.pointerId;
            canvas.setPointerCapture(pointer);
            const p = point(event);
            Object.assign(ctx, { lineWidth: 2.6 * p.scale, lineCap: 'round', lineJoin: 'round', strokeStyle: '#10213a' });
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            message.textContent = '';
        });
        canvas.addEventListener('pointermove', event => {
            if (event.pointerId !== pointer) return;
            const p = point(event);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            hasInk = true;
        });
        for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, event => { if (event.pointerId === pointer) pointer = null; });
        dialog.addEventListener('click', event => {
            const action = event.target.closest('[data-pad]')?.dataset.pad;
            if (action === 'cancel') close();
            if (action === 'clear') { ctx.clearRect(0, 0, PAD_W, PAD_H); hasInk = false; message.textContent = ''; }
            if (action !== 'ok') return;
            // พื้นผืนวาดโปร่งใส → เติมขาวก่อนตัดขอบด้วยวิธีเดียวกับรูปอัปโหลด
            const flat = canvasOf(PAD_W, PAD_H), flatCtx = flat.getContext('2d');
            flatCtx.fillStyle = '#fff';
            flatCtx.fillRect(0, 0, PAD_W, PAD_H);
            flatCtx.drawImage(canvas, 0, 0);
            const url = hasInk ? toInk(flat) : '';
            if (!url) { message.textContent = 'ยังไม่ได้เซ็น — ลากเมาส์หรือนิ้วในกรอบ'; return; }
            done(url);
            close();
        });
        dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
        dialog.showModal();
    }

    function create({ form, onError }) {
        const values = {};
        const slots = [...form.querySelectorAll('.cr-sign')];
        const paint = slot => {
            const url = values[slot.dataset.slot];
            const view = slot.querySelector('.cr-sign-view');
            view.replaceChildren(url ? Object.assign(new Image(), { src: url, alt: `ลายเซ็น ${slot.dataset.title}` }) : 'ยังไม่มีลายเซ็น');
            slot.querySelector('[data-sign="draw"]').textContent = url ? '✍️ เซ็นใหม่' : '✍️ เซ็น';
            slot.querySelector('[data-sign="remove"]').hidden = !url;
        };
        const set = (slot, url) => { values[slot.dataset.slot] = url; onError(''); paint(slot); };
        for (const slot of slots) {
            slot.innerHTML = `<div class="cr-sign-view"></div><div class="cr-sign-actions"><button type="button" data-sign="draw"></button>
                <button type="button" data-sign="upload">อัปรูป</button><input type="file" accept="image/jpeg,image/png,image/webp" hidden><button type="button" data-sign="remove">ลบ</button></div>`;
            slot.querySelector('[data-sign="draw"]').addEventListener('click', () => openPad(slot.dataset.title, url => set(slot, url)));
            slot.querySelector('[data-sign="remove"]').addEventListener('click', () => { delete values[slot.dataset.slot]; paint(slot); });
            const input = slot.querySelector('input[type=file]');
            slot.querySelector('[data-sign="upload"]').addEventListener('click', () => input.click());
            input.addEventListener('change', async () => {
                const file = input.files[0];
                input.value = '';
                if (!file) return;
                try { set(slot, await fromFile(file)); } catch (error) { onError(error.message); }
            });
            input.addEventListener('cancel', event => event.stopPropagation());   // ยกเลิกหน้าต่างเลือกไฟล์ ไม่ใช่การปิดใบรับเงิน
            paint(slot);
        }
        return {
            values: () => ({ ...values }),
            clear() { for (const key of Object.keys(values)) delete values[key]; slots.forEach(paint); }
        };
    }

    return { create };
})();
