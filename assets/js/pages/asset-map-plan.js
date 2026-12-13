// แบบแปลน: รูป + หมุด (SVG ใช้พิกัดเป็น %) · ย่อรูปก่อนอัปโหลด
window.AssetPlan = (() => {
    const SVG = 'http://www.w3.org/2000/svg';
    const node = (tag, attrs, text) => {
        const el = document.createElementNS(SVG, tag);
        Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
        if (text !== undefined) el.textContent = text;
        return el;
    };

    function draw(svg, spots) {
        svg.replaceChildren(...spots.filter(s => s.pin).map(s => {
            const g = node('g', { class: 'am-pin', 'data-spot': s.id, role: 'button', tabindex: '0' });
            const at = { cx: `${s.pin.x}%`, cy: `${s.pin.y}%` };
            g.append(node('circle', { ...at, r: 14 }), node('text', { x: at.cx, y: at.cy, dy: '-18' }, `${s.name} (${s.total})`));
            return g;
        }));
    }

    /** ตำแหน่งที่แตะบนรูป เป็นเปอร์เซ็นต์ */
    function pointOf(svg, event) {
        const box = svg.getBoundingClientRect();
        const clamp = v => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100;
        return { x: clamp((event.clientX - box.left) / box.width * 100), y: clamp((event.clientY - box.top) / box.height * 100) };
    }

    async function shrink(file) {
        const image = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
        const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';   // PNG โปร่งใสแปลงเป็น JPEG แล้วไม่กลายเป็นพื้นดำ
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let out = '';
        for (const quality of [0.85, 0.7, 0.5]) { out = canvas.toDataURL('image/jpeg', quality); if (out.length <= 2 * 1024 * 1024) break; }
        return out;
    }

    return { draw, pointOf, shrink };
})();
