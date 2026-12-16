/**
 * Shared x-axis label options for the automated chart generators.
 * Same set as the Bar/Line custom chart (entropic_bar_line_chart.js): label
 * interval, trim start for exact intervals, hide year / month / day, year
 * stacked under the label, month only, and label angle.
 * The controls are in templates/_chart_x_axis_options.html.
 *
 * A page calls ChartXAxis.bind(onChange) once, then on every render:
 *   const from = ChartXAxis.trimFrom(dateParts, kind);   // drop points before this
 *   const x = ChartXAxis.build(dateParts, kind, sep);    // after slicing
 * dateParts is one {year, month, day} per point; kind is 'daily' or 'monthly';
 * sep joins the label parts ('-' gives 15-Dec-2026, ' ' gives Dec 2026).
 */
const ChartXAxis = {
    MONTHS: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    lastTrimMsg: null,

    el: function(id) { return document.getElementById(id); },
    checked: function(id) { const e = this.el(id); return !!(e && !e.disabled && e.checked); },

    bind: function(onChange) {
        ['xAxisLabelMode', 'xAxisLabelAngle', 'trimForIntervalCheckbox', 'hideYearCheckbox',
         'showYearUnderJanCheckbox', 'showYearUnderJanuaryCheckbox', 'hideMonthCheckbox',
         'hideDayCheckbox', 'monthOnlyCheckbox'].forEach(id => {
            const e = this.el(id);
            if (!e) return;
            e.addEventListener('change', () => {
                // The two "year under" options are alternatives
                if (e.checked && id === 'showYearUnderJanCheckbox') this.el('showYearUnderJanuaryCheckbox').checked = false;
                if (e.checked && id === 'showYearUnderJanuaryCheckbox') this.el('showYearUnderJanCheckbox').checked = false;
                this.sync();
                onChange();
            });
        });
        const slider = this.el('xAxisPadding');
        const readout = this.el('xAxisPaddingValue');
        if (slider && readout) {
            const show = () => { readout.textContent = `${slider.value}%`; };
            slider.addEventListener('input', () => { show(); onChange(); });
            slider.addEventListener('dblclick', () => { slider.value = '0'; show(); onChange(); });
            show();
        }
        this.sync();
    },

    // The year-under options need the year hidden; month only overrides the
    // label interval.
    sync: function() {
        const yearHidden = this.checked('hideYearCheckbox') || this.checked('monthOnlyCheckbox');
        ['showYearUnderJanCheckbox', 'showYearUnderJanuaryCheckbox'].forEach(id => {
            const sub = this.el(id);
            if (!sub) return;
            sub.disabled = !yearHidden;
            if (!yearHidden) sub.checked = false;
        });
        this.el('xAxisLabelMode').disabled = this.checked('monthOnlyCheckbox');
    },

    padding: function() {
        const slider = this.el('xAxisPadding');
        return slider ? (parseFloat(slider.value) || 0) : 0;
    },

    options: function(kind) {
        const monthOnly = this.checked('monthOnlyCheckbox');
        const hideYear = this.checked('hideYearCheckbox');
        return {
            mode: monthOnly ? 'monthStart' : this.el('xAxisLabelMode').value,
            exact: this.checked('trimForIntervalCheckbox'),
            angle: this.el('xAxisLabelAngle') ? this.el('xAxisLabelAngle').value : 'auto',
            monthOnly: monthOnly,
            hideYear: hideYear,
            hideMonth: this.checked('hideMonthCheckbox'),
            hideDay: kind === 'daily' && this.checked('hideDayCheckbox'),
            // 'first': year under the first label of each year; 'january': only under a January label
            yearUnder: !(hideYear || monthOnly) ? null
                : this.checked('showYearUnderJanuaryCheckbox') ? 'january'
                : this.checked('showYearUnderJanCheckbox') ? 'first' : null
        };
    },

    /**
     * With "Trim start for exact intervals" on: the index the chart should
     * start from so the labels land at even intervals ending on the last
     * point. Returns 0 when the option is off or nothing needs trimming.
     */
    trimFrom: function(dateParts, kind) {
        const o = this.options(kind);
        if (!o.exact) return 0;
        return this.trimStart(dateParts, o.monthOnly ? 'monthly' : o.mode, kind);
    },

    // auto/short: make the point count divide evenly by the label step.
    // weekly: start on the first Monday; monthly/yearly: start on the first
    // month/year boundary. Never trims more than a third of the points.
    trimStart: function(dates, mode, kind) {
        const n = dates.length;
        if (n < 4 || mode === 'all') return 0;
        const maxTrim = Math.max(3, Math.floor(n / 3));
        const guard = (idx) => idx <= maxTrim ? idx : 0;

        if (mode === 'weekly' && kind === 'daily') {
            for (let i = 0; i < n && i <= 10; i++) {
                const d = dates[i];
                if (new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() === 1) return guard(i);
            }
            return 0;
        }
        if (mode === 'monthly' && kind === 'daily') {
            if (dates[0].day === 1) return 0;
            const key0 = dates[0].year * 100 + dates[0].month;
            for (let i = 1; i < n; i++) {
                if (dates[i].year * 100 + dates[i].month !== key0) return guard(i);
            }
            return 0;
        }
        if (mode === 'weekly' || mode === 'monthly') return 0;
        if (mode === 'yearly') {
            const first = dates[0];
            if (first.month === 1 && (kind !== 'daily' || first.day === 1)) return 0;
            for (let i = 1; i < n; i++) {
                if (dates[i].year !== first.year) return guard(i);
            }
            return 0;
        }
        // auto / short: smallest trim where the remaining span divides evenly
        // by the step that span produces (must match labelIndices)
        const INTERVALS = mode === 'short' ? 11 : 12;
        for (let trim = 0; trim <= maxTrim; trim++) {
            const span = n - trim - 1;
            const step = Math.ceil(span / INTERVALS);
            if (span % step === 0) return trim;
        }
        return 0;
    },

    // Which x positions get a label and a tick.
    labelIndices: function(dateParts, mode, exact, kind) {
        const n = dateParts.length;
        if (n === 0) return new Set();
        const lastIdx = n - 1;
        if (n === 1) return new Set([0]);
        const everyPoint = () => { const all = new Set(); for (let i = 0; i < n; i++) all.add(i); return all; };

        if (mode === 'all') return everyPoint();

        if (mode === 'monthStart') {
            // First point of each calendar month, no first/last pinning. When
            // that is more labels than fit level on a 750px chart, keep every
            // k-th month (k divides 12 so January stays a label every year).
            const MAX_LABELS = 13;
            const starts = [];
            let prevKey = null;
            dateParts.forEach((d, i) => {
                const key = d.year * 100 + d.month;
                if (key !== prevKey) { starts.push({ i, month: d.month, day: d.day }); prevKey = key; }
            });
            // A range that starts mid-month gets no label for that partial
            // month. Day <= 7 still counts as a month start (weekends and
            // holidays on the 1st).
            if (kind === 'daily' && starts.length > 1 && starts[0].day > 7) starts.shift();
            const k = [1, 2, 3, 4, 6, 12].find(step => Math.ceil(starts.length / step) <= MAX_LABELS) || 12;
            return new Set(starts.filter(s => (s.month - 1) % k === 0).map(s => s.i));
        }

        if (mode === 'short') {
            const TARGET = 12;
            if (n <= TARGET) return everyPoint();
            const step = Math.ceil(lastIdx / (TARGET - 1));
            const indices = new Set();
            if (exact) {
                for (let i = lastIdx; i >= 0; i -= step) indices.add(i);
            } else {
                for (let i = 0; i < n; i += step) indices.add(i);
                indices.add(lastIdx);
            }
            return indices;
        }

        if (mode === 'weekly' && kind === 'daily') {
            // Snap to Mondays (nearest point), first and last pinned
            const ts = dateParts.map(d => Date.UTC(d.year, d.month - 1, d.day));
            const closest = (targetMs) => {
                let best = 0, bestDiff = Infinity;
                for (let i = 0; i < n; i++) {
                    const diff = Math.abs(ts[i] - targetMs);
                    if (diff < bestDiff) { bestDiff = diff; best = i; }
                }
                return best;
            };
            const indices = new Set([0, lastIdx]);
            const cursor = new Date(ts[0]);
            cursor.setUTCDate(cursor.getUTCDate() + (8 - cursor.getUTCDay()) % 7);
            while (cursor.getTime() <= ts[lastIdx]) {
                indices.add(closest(cursor.getTime()));
                cursor.setUTCDate(cursor.getUTCDate() + 7);
            }
            return indices;
        }

        if (mode === 'monthly' && kind === 'daily') {
            // First point of each calendar month, last pinned
            const indices = new Set([lastIdx]);
            let prevKey = null;
            dateParts.forEach((d, i) => {
                const key = d.year * 100 + d.month;
                if (key !== prevKey) { indices.add(i); prevKey = key; }
            });
            return indices;
        }

        if (mode === 'yearly') {
            // First point of each year, first and last pinned
            const indices = new Set([0, lastIdx]);
            let prevYear = null;
            dateParts.forEach((d, i) => {
                if (d.year !== prevYear) { indices.add(i); prevYear = d.year; }
            });
            return indices;
        }

        // auto
        const indices = new Set();
        if (exact) {
            // Even steps anchored on the last point
            const step = Math.ceil(lastIdx / 12);
            for (let i = lastIdx; i >= 0; i -= step) indices.add(i);
            return indices;
        }
        const numIntervals = Math.min(12, lastIdx);
        const step = lastIdx / numIntervals;
        for (let i = 0; i <= numIntervals; i++) indices.add(Math.round(i * step));
        indices.add(lastIdx);
        return indices;
    },

    /**
     * The x-axis pieces for an ECharts option, from the controls as they stand.
     * Returns { horizontal, twoLine, axisLabel, axisTick }; the page adds its
     * own font weight and colours to axisLabel.
     */
    build: function(dateParts, kind, sep) {
        const o = this.options(kind);
        const months = this.MONTHS;
        const indexSet = this.labelIndices(dateParts, o.mode, o.exact, kind);
        const inSet = (index) => indexSet.has(index);

        const text = (i) => {
            const d = dateParts[i];
            if (o.monthOnly) return months[d.month - 1];
            const parts = [];
            if (kind === 'daily' && !o.hideDay) parts.push(String(d.day).padStart(2, '0'));
            if (!o.hideMonth) parts.push(months[d.month - 1]);
            if (!o.hideYear) parts.push(String(d.year));
            return parts.join(sep);
        };

        // The interval modes pin the last point. With parts hidden it can
        // read the same as the label before it (Dec-2026, Dec-2026), so the
        // repeat is dropped.
        const ordered = [...indexSet].sort((a, b) => a - b);
        if (ordered.length > 1 && text(ordered[ordered.length - 1]) === text(ordered[ordered.length - 2])) {
            indexSet.delete(ordered[ordered.length - 1]);
        }

        let formatter = (value, index) => text(index);
        if (o.yearUnder) {
            const byIndex = {};
            const seenYears = new Set();
            [...indexSet].sort((a, b) => a - b).forEach(i => {
                const yr = String(dateParts[i].year);
                const eligible = o.yearUnder === 'january' ? dateParts[i].month === 1 : true;
                if (eligible && !seenYears.has(yr)) {
                    seenYears.add(yr);
                    byIndex[i] = text(i) + '\n' + yr;
                } else {
                    byIndex[i] = text(i);
                }
            });
            formatter = (value, index) => byIndex[index] || '';
        }

        // Auto: simplified monthly labels, month-only and year-under labels
        // sit level; full dates slant. Level / Diagonal force one.
        const twoLine = !!o.yearUnder;
        const compact = o.hideYear || o.hideMonth || o.hideDay;
        const autoRotate = (o.monthOnly || twoLine || (kind === 'monthly' && compact)) ? 0 : 45;
        const rotate = o.angle === 'level' ? 0 : o.angle === 'diagonal' ? 45 : autoRotate;
        const horizontal = rotate === 0;
        const nothingLeft = !o.monthOnly && !twoLine && o.hideYear && o.hideMonth && (kind !== 'daily' || o.hideDay);

        return {
            horizontal: horizontal,
            twoLine: twoLine,
            axisLabel: {
                show: !nothingLeft,
                rotate: rotate,
                interval: inSet,
                formatter: formatter,
                verticalAlign: twoLine ? 'top' : (horizontal ? 'middle' : 'top'),
                align: horizontal ? 'center' : 'right',
                margin: horizontal ? 14 : 8,
                fontSize: horizontal ? 14 : 13,
                lineHeight: twoLine ? 18 : undefined
            },
            axisTick: {
                alignWithLabel: true,
                interval: inSet,
                lineStyle: { color: '#D3D3D3' }
            }
        };
    },

    // One log line when the trim changes, none while it stays the same
    trimMessage: function(trimmed, firstLabel) {
        const msg = trimmed > 0
            ? `Trimmed ${trimmed} point(s) from the start (now begins ${firstLabel}) for exact label intervals.`
            : null;
        const changed = msg && msg !== this.lastTrimMsg;
        this.lastTrimMsg = msg;
        return changed ? msg : null;
    }
};
