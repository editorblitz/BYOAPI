/**
 * Options panel shared by the daily chart generators that draw one chart from
 * one fetch (Daily Spot: One Location, High/Low Range, Spread). It gives them
 * the same left/right options as Daily Spot: Multiple Locations. The markup is
 * templates/_daily_chart_options.html.
 *
 * The page keeps its own fetch and its own ECharts option; this object owns the
 * editor state and answers layout questions:
 *
 *   DailyChartOptions.bind({ rerender, refetch })   once, on page load
 *   DailyChartOptions.reset()                       on "Generate Chart"
 *   DailyChartOptions.setup({ title, source, legendNames })   after each fetch
 *   then in renderChart: titleText(), noteText(), sourceText(), yLabel(),
 *   yBounds(), trimFrom(), xAxis(), gridBottom(), legendPadding(), legendLabel()
 */
const DailyChartOptions = {
    MONTHS: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],

    customTitle: null,        // { line1, line2 } or null for the default
    customNote: null,         // string or null (default: no note line)
    customSource: null,       // string or null for the default
    customYMin: null,
    customYMax: null,
    customLegendLabels: {},   // original series name -> custom label
    defaults: { title: { line1: '', line2: '' }, source: '' },
    rerender: function() {},

    el: function(id) { return document.getElementById(id); },

    bind: function({ rerender, refetch }) {
        this.rerender = rerender;
        const onEnter = (ids, fn) => ids.forEach(id => {
            const el = this.el(id);
            if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') fn(); });
        });

        // The Update button beside the date range re-fetches and keeps the edits
        this.el('updateChartBtn').addEventListener('click', () => refetch());
        onEnter(['startDate', 'endDate'], () => refetch());

        this.el('twoLineTitleCheckbox').addEventListener('change', (e) => {
            this.el('titleLine2').classList.toggle('hidden', !e.target.checked);
        });
        this.el('applyTitleBtn').addEventListener('click', () => this.applyTitle());
        onEnter(['titleLine1', 'titleLine2'], () => this.applyTitle());

        if (this.el('applyLegendBtn')) {
            this.el('applyLegendBtn').addEventListener('click', () => this.applyLegendLabels());
            this.bindPaddingSlider('legendPadding', 'legendPaddingValue');
        }

        this.el('applyYAxisLabelBtn').addEventListener('click', () => this.rerender());
        onEnter(['yAxisLabelInput'], () => this.rerender());

        this.el('applyNoteSourceBtn').addEventListener('click', () => this.applyNoteSource());
        onEnter(['noteInput', 'sourceInput'], () => this.applyNoteSource());

        this.el('applyYAxisBtn').addEventListener('click', () => this.applyYAxis());
        this.el('resetYAxisBtn').addEventListener('click', () => this.resetYAxis());
        onEnter(['yAxisMin', 'yAxisMax'], () => this.applyYAxis());
        this.el('yAxisInterval').addEventListener('change', () => this.rerender());
        onEnter(['yAxisInterval'], () => this.rerender());

        // X-axis label options are the shared set (chart_x_axis.js)
        ChartXAxis.bind(() => this.rerender());
    },

    // Range slider with a live "N%" readout; double-click snaps back to 0.
    bindPaddingSlider: function(sliderId, readoutId) {
        const slider = this.el(sliderId);
        const readout = this.el(readoutId);
        const sync = () => { readout.textContent = `${slider.value}%`; };
        slider.addEventListener('input', () => { sync(); this.rerender(); });
        slider.addEventListener('dblclick', () => { slider.value = '0'; sync(); this.rerender(); });
        sync();
    },

    // "Generate Chart" starts a new chart from the defaults
    reset: function() {
        this.customTitle = null;
        this.customNote = null;
        this.customSource = null;
        this.customYMin = null;
        this.customYMax = null;
        this.customLegendLabels = {};
        this.el('yAxisMin').value = '';
        this.el('yAxisMax').value = '';
    },

    // Fill the editors once the chart's defaults are known
    setup: function({ title, source, legendNames }) {
        this.defaults = { title, source };
        const t = this.customTitle || title;
        this.el('titleLine1').value = t.line1 || '';
        this.el('titleLine2').value = t.line2 || '';
        this.el('twoLineTitleCheckbox').checked = !!t.line2;
        this.el('titleLine2').classList.toggle('hidden', !t.line2);
        this.el('noteInput').value = this.noteText();
        this.el('sourceInput').value = this.sourceText();

        const container = this.el('legendEditorContainer');
        if (container) {
            container.innerHTML = '';
            (legendNames || []).forEach(name => {
                const input = document.createElement('input');
                input.type = 'text';
                input.value = this.legendLabel(name);
                input.dataset.originalName = name;
                input.className = 'px-1.5 py-0.5 border border-gray-300 text-xs bg-white w-64';
                input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.applyLegendLabels(); });
                container.appendChild(input);
            });
        }
        this.el('chartControlsSection').classList.remove('hidden');
    },

    applyTitle: function() {
        const twoLine = this.el('twoLineTitleCheckbox').checked;
        const line1 = this.el('titleLine1').value.trim();
        const line2 = twoLine ? this.el('titleLine2').value.trim() : '';
        this.customTitle = { line1, line2 };
        this.rerender();
    },

    applyLegendLabels: function() {
        this.customLegendLabels = {};
        document.querySelectorAll('#legendEditorContainer input').forEach(input => {
            const original = input.dataset.originalName;
            const custom = input.value.trim();
            if (custom && custom !== original) this.customLegendLabels[original] = custom;
        });
        this.rerender();
    },

    applyNoteSource: function() {
        this.customNote = this.el('noteInput').value.trim();
        this.customSource = this.el('sourceInput').value.trim();
        this.rerender();
    },

    applyYAxis: function() {
        const minVal = parseFloat(this.el('yAxisMin').value);
        const maxVal = parseFloat(this.el('yAxisMax').value);
        this.customYMin = isNaN(minVal) ? null : minVal;
        this.customYMax = isNaN(maxVal) ? null : maxVal;
        this.rerender();
    },

    resetYAxis: function() {
        this.customYMin = null;
        this.customYMax = null;
        this.el('yAxisMin').value = '';
        this.el('yAxisMax').value = '';
        this.el('yAxisInterval').value = '';
        this.rerender();
    },

    titleText: function() {
        const t = this.customTitle || this.defaults.title;
        return t.line2 ? t.line1 + '\n' + t.line2 : t.line1;
    },

    // Blank means no note line
    noteText: function() {
        return this.customNote !== null ? this.customNote : '';
    },

    // A chart always has a source line; blank falls back to the default
    sourceText: function() {
        return this.customSource || this.defaults.source;
    },

    legendLabel: function(name) {
        return this.customLegendLabels[name] || name;
    },

    yLabel: function() {
        return (this.el('yAxisLabelInput').value || '').trim() || '$US/MMBtu';
    },

    // Axis min, max and interval from the data range and any overrides
    yBounds: function(dataMin, dataMax, autoInterval) {
        const lo = this.customYMin !== null ? this.customYMin : dataMin;
        const hi = this.customYMax !== null ? this.customYMax : dataMax;
        const custom = parseFloat(this.el('yAxisInterval').value);
        const interval = custom > 0 ? custom : autoInterval(lo, hi);
        return {
            min: Math.floor(lo / interval) * interval,
            max: Math.ceil(hi / interval) * interval,
            interval: interval
        };
    },

    legendPadding: function() {
        const el = this.el('legendPadding');
        return el ? (parseFloat(el.value) || 0) : 0;
    },

    // Space under the plot: the page's default (level labels need a little
    // less than slanted ones), plus room for a note line, plus the slider
    gridBottom: function(base, levelLabels) {
        return Math.max(0, base - (levelLabels ? 2 : 0) + (this.noteText() ? 4 : 0) + ChartXAxis.padding()) + '%';
    },

    toParts: function(isoDates) {
        return isoDates.map(iso => {
            const [y, m, d] = iso.split('-').map(Number);
            return { year: y, month: m, day: d };
        });
    },

    // With "Trim start for exact intervals" on, the index the chart should
    // start from; 0 otherwise. Slice the data with it before measuring.
    trimFrom: function(isoDates) {
        return ChartXAxis.trimFrom(this.toParts(isoDates), 'daily');
    },

    // { horizontal, axisLabel, axisTick } for the (already trimmed) dates
    xAxis: function(isoDates) {
        return ChartXAxis.build(this.toParts(isoDates), 'daily', '-');
    },

    // One log line when the trim changes
    trimMessage: function(trimFrom, isoDates) {
        if (!isoDates.length) return null;
        const [y, m, d] = isoDates[0].split('-');
        return ChartXAxis.trimMessage(trimFrom, `${d}-${this.MONTHS[parseInt(m, 10) - 1]}-${y}`);
    }
};
