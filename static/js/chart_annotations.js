/**
 * ChartAnnotations — freeform drawing tools (line, arrow, label) for the
 * ECharts-based custom chart pages. The candlestick page has the same tools
 * on its raw canvas; this is the ECharts equivalent, shared by the line and
 * bar/line pages.
 *
 * Annotations are stored in *data* terms (an x key + raw y value) rather than
 * pixels, so they survive re-renders, x-range trims, unit changes and aspect
 * swaps. They are drawn through the ECharts `graphic` component, which means
 * chart.getDataURL() picks them up and the WebP export needs no changes.
 *
 * Host contract (an object the page passes in):
 *   getChart()             → the live echarts instance (pages dispose + re-init
 *                            the chart on every render, so this is a getter)
 *   encode(axisIdx, yVal, yAxisIndex)
 *                          → stable point {xKey, y}, or null to reject the click.
 *                            yAxisIndex is which y axis the value belongs to
 *                            (0 unless the page has an `annotAxis` select).
 *   decode(point)          → [axisIdx, yVal] in the *current* axes (point.axis
 *                            says which y axis the value is in), or null when
 *                            the point's x is no longer in the dataset. axisIdx
 *                            may fall outside the displayed range: shapes are
 *                            then clipped to the plot rather than dropped.
 *   log(msg)               → optional status logger
 *
 * Page wiring:
 *   this.annotations = ChartAnnotations.create({ host, storageKey, gridIndex });
 *   ... after every chart.setOption(option):  this.annotations.apply();
 *
 * Toolbar element ids (all optional — missing ones are skipped):
 *   annotLineBtn, annotArrowBtn, annotLabelBtn, annotColor, annotAxis,
 *   annotUndoBtn, annotClearBtn, annotHint, annotSummaryNote
 */
(function (global) {
    'use strict';

    const LINE_WIDTH = 1.8;
    const LABEL_FONT = 'bold 13px Arial';
    const Z = 100;   // above series, legend and the host's logo/source graphics

    function Annotator(opts) {
        this.host = opts.host;
        this.storageKey = opts.storageKey || 'chartAnnotations';
        this.gridIndex = opts.gridIndex || 0;
        this.items = [];          // {id, type:'line'|'arrow'|'label', p1, p2?, text?, color}
        this.mode = null;         // 'line' | 'arrow' | 'label' | null
        this.firstPoint = null;   // encoded point while a two-click shape is in progress
        this.counter = 0;
        this._boundZr = null;     // zrender instance we attached mouse handlers to
        this._appliedIds = [];    // graphic element ids from the last apply()
        this._appliedChart = null; // chart instance those ids belong to
        this._previewLineOn = false;
        this._previewHeadOn = false;
        this._popup = null;

        this.el = {};
        ['annotLineBtn', 'annotArrowBtn', 'annotLabelBtn', 'annotColor', 'annotAxis',
         'annotUndoBtn', 'annotClearBtn', 'annotHint', 'annotSummaryNote'].forEach(id => {
            this.el[id] = document.getElementById(id);
        });

        this.load();
        this.bindToolbar();
        this.updateHint();
    }

    // ── Toolbar ───────────────────────────────────────────────────────

    Annotator.prototype.bindToolbar = function () {
        const self = this;
        if (this.el.annotLineBtn) this.el.annotLineBtn.addEventListener('click', () => self.setMode('line'));
        if (this.el.annotArrowBtn) this.el.annotArrowBtn.addEventListener('click', () => self.setMode('arrow'));
        if (this.el.annotLabelBtn) this.el.annotLabelBtn.addEventListener('click', () => self.setMode('label'));
        if (this.el.annotUndoBtn) this.el.annotUndoBtn.addEventListener('click', () => self.undo());
        if (this.el.annotClearBtn) this.el.annotClearBtn.addEventListener('click', (e) => self.clearAll(e));
        document.addEventListener('keydown', (evt) => {
            if (evt.key === 'Escape' && self.mode && !self._popupOpen()) {
                self.setMode(null);
                self.log('Drawing cancelled.');
            }
        });
    };

    Annotator.prototype.setMode = function (mode) {
        if (this.mode === mode) mode = null;   // clicking the active tool toggles it off
        const wasPreviewing = this.firstPoint !== null;
        this.mode = mode;
        this.firstPoint = null;
        const btns = { line: 'annotLineBtn', arrow: 'annotArrowBtn', label: 'annotLabelBtn' };
        Object.keys(btns).forEach(m => {
            const b = this.el[btns[m]];
            if (b) b.classList.toggle('active', this.mode === m);
        });
        const chart = this.host.getChart();
        if (chart) {
            const dom = chart.getDom();
            if (dom) dom.style.cursor = this.mode ? 'crosshair' : '';
            this._setTooltip(chart, this._tooltipAllowed());
        }
        if (wasPreviewing || this._previewLineOn) this.clearPreview();
        this.updateHint();
    };

    // The hover tooltip (and its axis pointer) gets in the way of drawing
    // and of reading an annotated chart, so it is off whenever a tool is
    // armed or the chart carries any annotations, and comes back only once
    // the chart is annotation-free again. Re-applied after each render,
    // since the pages rebuild the chart with the tooltip on.
    Annotator.prototype._tooltipAllowed = function () {
        return !this.mode && this.items.length === 0;
    };

    Annotator.prototype._setTooltip = function (chart, on) {
        try {
            if (!on) chart.dispatchAction({ type: 'hideTip' });
            chart.setOption({ tooltip: { show: on }, axisPointer: { show: on } });
        } catch (e) { /* chart without a tooltip — nothing to do */ }
    };

    Annotator.prototype.updateHint = function () {
        const n = this.items.length;
        const plural = n === 1 ? '' : 's';
        let hint;
        if (!this.mode) {
            if (n === 0) {
                hint = 'Pick a tool, then click on the plot.';
            } else if (this.items.some(a => a.type === 'label')) {
                hint = n + ' annotation' + plural + ' on chart. Drag a label to move it.';
            } else {
                const hidden = this._hiddenCount;
                hint = n + ' annotation' + plural + ' on chart'
                    + (hidden ? ' (' + hidden + ' outside the current data or range)' : '') + '.';
            }
        } else if (this.mode === 'label') {
            hint = 'Click where the label should go. Esc cancels.';
        } else if (this.firstPoint) {
            hint = 'Click the end point. Esc cancels.';
        } else {
            hint = 'Click the start point on the plot. Esc cancels.';
        }
        if (this.el.annotHint) {
            this.el.annotHint.textContent = hint;
            this.el.annotHint.classList.toggle('armed', !!this.mode);
        }
        if (this.el.annotSummaryNote) {
            this.el.annotSummaryNote.textContent = n ? n + ' on chart' : '';
            this.el.annotSummaryNote.classList.toggle('hidden', n === 0);
        }
        if (this.el.annotUndoBtn) this.el.annotUndoBtn.disabled = n === 0;
        if (this.el.annotClearBtn) this.el.annotClearBtn.disabled = n === 0;
    };

    Annotator.prototype.color = function () {
        return (this.el.annotColor && this.el.annotColor.value) || '#003A50';
    };

    // Which y axis new annotations anchor to (dual-axis pages expose a select).
    Annotator.prototype.currentAxis = function () {
        const v = this.el.annotAxis ? parseInt(this.el.annotAxis.value, 10) : 0;
        return isNaN(v) ? 0 : v;
    };

    // ECharts finder for the cartesian made of the grid's x axis + one y axis.
    Annotator.prototype._finder = function (yAxisIndex) {
        return { xAxisIndex: 0, yAxisIndex: yAxisIndex || 0 };
    };

    Annotator.prototype.log = function (msg) {
        if (this.host.log) this.host.log(msg);
    };

    // ── Persistence ───────────────────────────────────────────────────

    Annotator.prototype.save = function () {
        try { localStorage.setItem(this.storageKey, JSON.stringify(this.items)); } catch (e) { /* fine */ }
    };

    Annotator.prototype.load = function () {
        try {
            const raw = localStorage.getItem(this.storageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                this.items = parsed.filter(a => a && a.p1 && a.type);
                this.counter = this.items.reduce((m, a) => Math.max(m, a.id || 0), 0);
            }
        } catch (e) { this.items = []; }
    };

    // ── Chart binding & coordinate helpers ────────────────────────────

    Annotator.prototype.bindChart = function (chart) {
        const zr = chart.getZr();
        if (!zr || zr === this._boundZr) return;
        this._boundZr = zr;
        zr.on('click', (e) => this.handleClick(e));
        zr.on('mousemove', (e) => this.handleMove(e));
        if (this.mode) chart.getDom().style.cursor = 'crosshair';
    };

    Annotator.prototype._axisCount = function (chart) {
        try {
            const xa = chart.getOption().xAxis;
            const ax = Array.isArray(xa) ? xa[this.gridIndex] || xa[0] : xa;
            return (ax && ax.data && ax.data.length) || 0;
        } catch (e) { return 0; }
    };

    // Pixel width of one category band, from two neighbouring indices.
    Annotator.prototype._band = function (chart, idx, n) {
        if (n < 2) return 0;
        const f = this._finder(0);
        const j = idx + 1 < n ? idx + 1 : idx - 1;
        const a = chart.convertToPixel(f, [idx, 0])[0];
        const b = chart.convertToPixel(f, [j, 0])[0];
        return Math.abs(b - a);
    };

    Annotator.prototype._gridRect = function (chart) {
        try {
            const grid = chart.getModel().getComponent('grid', this.gridIndex);
            const r = grid.coordinateSystem.getRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
        } catch (e) {
            const w = chart.getWidth(), h = chart.getHeight();
            return { x: 0, y: 0, w: w, h: h };
        }
    };

    // Screen pixel → encoded data point. Clicks outside the plot return null;
    // with `clamp` (label dragging) the pixel is pulled inside the plot instead.
    Annotator.prototype.pixelToPoint = function (chart, px, py, yAxisIndex, clamp) {
        if (yAxisIndex === undefined || yAxisIndex === null) yAxisIndex = this.currentAxis();
        const f = this._finder(yAxisIndex);
        if (clamp) {
            const r = this._gridRect(chart);
            px = Math.max(r.x, Math.min(r.x + r.w, px));
            py = Math.max(r.y, Math.min(r.y + r.h, py));
        } else if (!chart.containPixel({ gridIndex: this.gridIndex }, [px, py])) {
            return null;
        }
        const d = chart.convertFromPixel(f, [px, py]);
        if (!d || !isFinite(d[0]) || !isFinite(d[1])) return null;
        const n = this._axisCount(chart);
        let xi = Math.round(d[0]);
        xi = Math.max(0, Math.min(n - 1, xi));
        // Fractional offset (in bands) so shapes can start between two dates.
        const band = this._band(chart, xi, n);
        const xPix = chart.convertToPixel(f, [xi, 0])[0];
        const xOff = band ? (px - xPix) / band : 0;
        const pt = this.host.encode(xi, d[1], yAxisIndex);
        if (!pt) return null;
        pt.xOff = Math.max(-1, Math.min(1, xOff));
        pt.axis = yAxisIndex;
        return pt;
    };

    // Encoded data point → screen pixel (unclamped; may lie outside the plot
    // when the x-range or y-range no longer covers it), or null when the
    // point's x is gone from the dataset. Category axes extrapolate linearly
    // beyond their ends, so an off-range index still yields a sensible pixel.
    Annotator.prototype.pointToPixel = function (chart, pt, rect) {
        const d = this.host.decode(pt);
        if (!d) return null;
        const f = this._finder(pt.axis || 0);
        const n = this._axisCount(chart);
        const idx = Math.max(0, Math.min(n - 1, d[0]));
        const p = chart.convertToPixel(f, [idx, d[1]]);
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
        const band = this._band(chart, idx, n);
        p[0] += ((d[0] - idx) + (pt.xOff || 0)) * band;
        return {
            x: p[0], y: p[1],
            inside: p[0] >= rect.x && p[0] <= rect.x + rect.w && p[1] >= rect.y && p[1] <= rect.y + rect.h
        };
    };

    // Liang–Barsky: clip segment a→b to rect. Returns [a', b'] or null when
    // the segment misses the plot entirely.
    Annotator.prototype.clipSegment = function (a, b, rect) {
        let t0 = 0, t1 = 1;
        const dx = b.x - a.x, dy = b.y - a.y;
        const checks = [[-dx, a.x - rect.x], [dx, rect.x + rect.w - a.x], [-dy, a.y - rect.y], [dy, rect.y + rect.h - a.y]];
        for (const [p, q] of checks) {
            if (p === 0) { if (q < 0) return null; continue; }
            const r = q / p;
            if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
            else { if (r < t0) return null; if (r < t1) t1 = r; }
        }
        return [
            { x: a.x + t0 * dx, y: a.y + t0 * dy },
            { x: a.x + t1 * dx, y: a.y + t1 * dy, headCut: t1 < 1 }
        ];
    };

    // ── Mouse handling ────────────────────────────────────────────────

    Annotator.prototype.handleClick = function (e) {
        if (!this.mode) return;
        const chart = this.host.getChart();
        if (!chart) return;
        const pt = this.pixelToPoint(chart, e.offsetX, e.offsetY);
        if (!pt) { this.log('Click inside the plot area to place the annotation.'); return; }
        const color = this.color();

        if (this.mode === 'label') {
            const self = this;
            this.showPrompt({
                message: 'Label text', placeholder: 'e.g. Winter Storm Uri',
                x: e.event.clientX, y: e.event.clientY,
                onSubmit: function (text) {
                    if (text && text.trim()) {
                        self.items.push({ id: ++self.counter, type: 'label', p1: pt, text: text.trim(), color: color });
                        self.save();
                        self.log('Label added: <strong>' + self.escape(text.trim()) + '</strong>');
                    }
                    self.setMode(null);
                    self.apply();
                },
                onCancel: function () { self.setMode(null); }
            });
            return;
        }

        if (this.firstPoint === null) {
            this.firstPoint = pt;
            this.updateHint();
            return;
        }
        this.items.push({ id: ++this.counter, type: this.mode, p1: this.firstPoint, p2: pt, color: color });
        this.firstPoint = null;
        this.save();
        this.log((this.mode === 'arrow' ? 'Arrow' : 'Line') + ' added.');
        this.setMode(null);
        this.apply();
    };

    Annotator.prototype.handleMove = function (e) {
        if (!this.mode || !this.firstPoint) return;
        const chart = this.host.getChart();
        if (!chart) return;
        const rect = this._gridRect(chart);
        const a = this.pointToPixel(chart, this.firstPoint, rect);
        if (!a) return;
        const bx = Math.max(rect.x, Math.min(rect.x + rect.w, e.offsetX));
        const by = Math.max(rect.y, Math.min(rect.y + rect.h, e.offsetY));
        const color = this.color();
        this._syncChart(chart);
        const els = [{
            id: 'annotPreviewLine', type: 'line', $action: 'replace', silent: true, z: Z,
            shape: { x1: a.x, y1: a.y, x2: bx, y2: by },
            style: { stroke: color, lineWidth: LINE_WIDTH, lineDash: [5, 4], opacity: 0.7 }
        }];
        this._previewLineOn = true;
        if (this.mode === 'arrow') {
            els.push({
                id: 'annotPreviewHead', type: 'polygon', $action: 'replace', silent: true, z: Z,
                shape: { points: this.arrowHead(a.x, a.y, bx, by) },
                style: { fill: color, opacity: 0.7 }
            });
            this._previewHeadOn = true;
        }
        chart.setOption({ graphic: els });
    };

    Annotator.prototype.clearPreview = function () {
        const chart = this.host.getChart();
        if (!chart || chart !== this._appliedChart) { this._previewLineOn = this._previewHeadOn = false; return; }
        // ECharts throws when asked to remove an id it never drew, so only
        // remove elements we know are on this chart instance.
        const els = [];
        if (this._previewLineOn) els.push({ id: 'annotPreviewLine', $action: 'remove' });
        if (this._previewHeadOn) els.push({ id: 'annotPreviewHead', $action: 'remove' });
        this._previewLineOn = this._previewHeadOn = false;
        if (els.length) chart.setOption({ graphic: els });
    };

    // The pages dispose + re-init the chart on every render. Anything we drew
    // died with the old instance, so forget it rather than try to remove it.
    Annotator.prototype._syncChart = function (chart) {
        if (chart === this._appliedChart) return;
        this._appliedChart = chart;
        this._appliedIds = [];
        this._previewLineOn = this._previewHeadOn = false;
    };

    // ── Rendering ─────────────────────────────────────────────────────

    Annotator.prototype.arrowHead = function (x1, y1, x2, y2) {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const size = 10;
        return [
            [x2, y2],
            [x2 - size * Math.cos(angle - Math.PI / 6), y2 - size * Math.sin(angle - Math.PI / 6)],
            [x2 - size * Math.cos(angle + Math.PI / 6), y2 - size * Math.sin(angle + Math.PI / 6)]
        ];
    };

    // Build graphic elements for every annotation and push them onto the
    // chart. Elements carry stable ids, so a re-apply replaces in place and
    // anything removed since last time is deleted explicitly.
    Annotator.prototype.apply = function () {
        const chart = this.host.getChart();
        if (!chart) return;
        this.bindChart(chart);
        this._syncChart(chart);
        this._setTooltip(chart, this._tooltipAllowed());

        const rect = this._gridRect(chart);
        const els = [];
        let hidden = 0;

        this.items.forEach(a => {
            const p1 = this.pointToPixel(chart, a.p1, rect);
            if (!p1) { hidden++; return; }
            const base = 'annot' + a.id;
            if (a.type === 'label') {
                if (!p1.inside) { hidden++; return; }
                const self = this;
                els.push({
                    id: base + 'T', type: 'text', $action: 'replace', z: Z,
                    x: p1.x, y: p1.y,
                    // Labels can be dragged into place; on drop the new pixel is
                    // converted back to a date + value and saved.
                    draggable: true, cursor: 'move',
                    ondragend: function () { self.moveLabel(a.id, this.x, this.y); },
                    style: {
                        text: a.text, font: LABEL_FONT, fill: a.color,
                        align: 'left', verticalAlign: 'middle',
                        backgroundColor: 'rgba(255,255,255,0.88)', padding: [2, 4]
                    }
                });
                return;
            }
            const p2 = this.pointToPixel(chart, a.p2, rect);
            if (!p2) { hidden++; return; }
            const seg = this.clipSegment(p1, p2, rect);
            if (!seg) { hidden++; return; }
            const [s1, s2] = seg;
            els.push({
                id: base + 'L', type: 'line', $action: 'replace', silent: true, z: Z,
                shape: { x1: s1.x, y1: s1.y, x2: s2.x, y2: s2.y },
                style: { stroke: a.color, lineWidth: LINE_WIDTH, lineCap: 'round' }
            });
            // The arrowhead only makes sense at the true end point; when the
            // end is clipped away the shaft alone shows the arrow continues.
            if (a.type === 'arrow' && !s2.headCut) {
                els.push({
                    id: base + 'H', type: 'polygon', $action: 'replace', silent: true, z: Z,
                    shape: { points: this.arrowHead(s1.x, s1.y, s2.x, s2.y) },
                    style: { fill: a.color }
                });
            }
        });

        // Remove anything drawn last time that no longer exists.
        const ids = els.map(e => e.id);
        const stale = this._appliedIds.filter(id => ids.indexOf(id) < 0);
        stale.forEach(id => els.push({ id: id, $action: 'remove' }));
        this._appliedIds = ids;
        this._hiddenCount = hidden;

        if (els.length) chart.setOption({ graphic: els });
        this.updateHint();
    };

    // Re-anchor a dragged label at its new pixel position (same y axis).
    Annotator.prototype.moveLabel = function (id, px, py) {
        const chart = this.host.getChart();
        const a = this.items.find(it => it.id === id);
        if (!chart || !a) return;
        const pt = this.pixelToPoint(chart, px, py, a.p1.axis || 0, true);
        if (pt) {
            a.p1 = pt;
            this.save();
            this.log('Label moved: <strong>' + this.escape(a.text) + '</strong>');
        }
        this.apply();   // snaps the element to the stored anchor either way
    };

    // ── Undo / clear ──────────────────────────────────────────────────

    Annotator.prototype.undo = function () {
        if (!this.items.length) return;
        const a = this.items.pop();
        this.save();
        this.log('Removed the last ' + (a.type === 'label' ? 'label' : a.type) + '.');
        this.apply();
    };

    Annotator.prototype.clearAll = function (evt) {
        if (!this.items.length) return;
        const self = this;
        const n = this.items.length;
        this.showConfirm({
            message: 'Clear all ' + n + ' annotation' + (n === 1 ? '' : 's') + '?',
            x: evt && evt.clientX, y: evt && evt.clientY,
            onConfirm: function () {
                self.items = [];
                self.save();
                self.log('All annotations cleared.');
                self.apply();
            }
        });
    };

    // ── Small floating prompt / confirm popup ─────────────────────────

    Annotator.prototype._ensurePopup = function () {
        if (this._popup) return this._popup;
        const wrap = document.createElement('div');
        wrap.className = 'annot-popup';
        wrap.style.display = 'none';
        wrap.setAttribute('role', 'dialog');
        wrap.innerHTML =
            '<div class="annot-popup-message"></div>' +
            '<input type="text" class="annot-popup-input" style="display:none;">' +
            '<div class="annot-popup-actions">' +
              '<button type="button" class="annot-popup-btn annot-cancel">Cancel</button>' +
              '<button type="button" class="annot-popup-btn primary annot-ok">OK</button>' +
            '</div>';
        document.body.appendChild(wrap);
        this._popup = {
            wrap: wrap,
            msg: wrap.querySelector('.annot-popup-message'),
            input: wrap.querySelector('.annot-popup-input'),
            ok: wrap.querySelector('.annot-ok'),
            cancel: wrap.querySelector('.annot-cancel'),
            cb: null, keyHandler: null
        };
        this._popup.ok.addEventListener('click', () => { if (this._popup.cb) this._popup.cb.submit(); });
        this._popup.cancel.addEventListener('click', () => { if (this._popup.cb) this._popup.cb.cancel(); });
        return this._popup;
    };

    Annotator.prototype._popupOpen = function () {
        return !!(this._popup && this._popup.wrap.style.display !== 'none');
    };

    Annotator.prototype._openPopup = function (p, x, y, cb) {
        p.cb = cb;
        p.wrap.style.left = '-9999px';
        p.wrap.style.top = '-9999px';
        p.wrap.style.display = 'block';
        const w = p.wrap.offsetWidth, h = p.wrap.offsetHeight;
        let left, top;
        if (x === undefined || y === undefined) {
            left = (window.innerWidth - w) / 2; top = (window.innerHeight - h) / 2;
        } else {
            left = x + 12; top = y + 12;
            if (left + w > window.innerWidth - 8) left = x - 12 - w;
            if (top + h > window.innerHeight - 8) top = y - 12 - h;
        }
        p.wrap.style.left = Math.max(8, left) + 'px';
        p.wrap.style.top = Math.max(8, top) + 'px';
        if (p.keyHandler) document.removeEventListener('keydown', p.keyHandler, true);
        p.keyHandler = function (evt) {
            if (!p.cb) return;
            if (evt.key === 'Enter') { evt.preventDefault(); p.cb.submit(); }
            else if (evt.key === 'Escape') { evt.preventDefault(); evt.stopPropagation(); p.cb.cancel(); }
        };
        document.addEventListener('keydown', p.keyHandler, true);
    };

    Annotator.prototype._closePopup = function () {
        const p = this._popup;
        if (!p) return;
        p.wrap.style.display = 'none';
        if (p.keyHandler) { document.removeEventListener('keydown', p.keyHandler, true); p.keyHandler = null; }
        p.cb = null;
    };

    Annotator.prototype.showPrompt = function (opts) {
        const p = this._ensurePopup();
        const self = this;
        p.msg.textContent = opts.message || '';
        p.input.style.display = 'block';
        p.input.value = opts.value || '';
        p.input.placeholder = opts.placeholder || '';
        this._openPopup(p, opts.x, opts.y, {
            submit: function () { const v = p.input.value; self._closePopup(); if (opts.onSubmit) opts.onSubmit(v); },
            cancel: function () { self._closePopup(); if (opts.onCancel) opts.onCancel(); }
        });
        setTimeout(function () { p.input.focus(); p.input.select(); }, 0);
    };

    Annotator.prototype.showConfirm = function (opts) {
        const p = this._ensurePopup();
        const self = this;
        p.msg.textContent = opts.message || '';
        p.input.style.display = 'none';
        this._openPopup(p, opts.x, opts.y, {
            submit: function () { self._closePopup(); if (opts.onConfirm) opts.onConfirm(); },
            cancel: function () { self._closePopup(); if (opts.onCancel) opts.onCancel(); }
        });
        setTimeout(function () { p.ok.focus(); }, 0);
    };

    Annotator.prototype.escape = function (s) {
        return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    };

    global.ChartAnnotations = {
        create: function (opts) { return new Annotator(opts); }
    };
})(window);
