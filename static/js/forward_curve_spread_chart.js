/**
 * Forward Curve Spread Chart - Publication-ready NGI forward spread curve charts
 * Shows the spread between two locations (Location 1 - Location 2) across
 * contract months, one line per trade date.
 * Generates charts at 750x400px, exports as 828x447px WebP
 * Cloned from forward_curve_charts.js; the data comes from
 * /api/forward-spreads (mode=curve), which does the fetching and math.
 */

const ForwardCurveSpreadChart = {
    chart: null,
    tradeDates: [],       // Array of { date, color, style } objects
    fullApiResponse: null,
    customLegendLabels: {}, // Map of original series name -> custom label
    customTitle: null,      // { line1, line2 } or null for auto
    customNote: null,       // string ('' hides the note line) or null for auto
    customSource: null,     // string or null for auto
    customYMin: null,
    customYMax: null,
    location1Name: '',
    location2Name: '',
    regions: [],            // [{region, locations: [{code, name}]}] from the server
    latestTradeDate: null,
    MAX_TRADE_DATES: 7,

    // Color palette matching NGI publication style
    colorPalette: [
        '#1d4063',  // Dark Navy Blue
        '#37b4ee',  // Sky Blue
        '#fabc28',  // Gold/Amber
        '#dc3545',  // Red
        '#28a745',  // Green
        '#6f42c1',  // Purple
        '#fd7e14',  // Orange
        '#20c997'   // Teal
    ],

    // Default line style rotation
    defaultStyles: ['solid', 'solid', 'dashed', 'dotted', 'dashed', 'solid', 'dotted', 'dashed'],

    // SVG path icons for legend (thin filled rectangles mimicking line styles)
    legendIcons: {
        solid:  'path://M0,5L40,5L40,7L0,7Z',
        dashed: 'path://M0,5L10,5L10,7L0,7Z M15,5L25,5L25,7L15,7Z M30,5L40,5L40,7L30,7Z',
        dotted: 'path://M0,5L4,5L4,7L0,7Z M8,5L12,5L12,7L8,7Z M16,5L20,5L20,7L16,7Z M24,5L28,5L28,7L24,7Z M32,5L36,5L36,7L32,7Z'
    },

    init: async function() {
        this.bindEvents();
        this.setupLogToggle();
        await this.loadSetup();
        this.setupDropdowns();
        this.setupDefaultDates(this.latestTradeDate);
        this.log('Forward Curve Spread Chart system initialized.');
    },

    log: function(msg) {
        const time = new Date().toLocaleTimeString();
        const logHtml = `<div class="border-l-2 border-slate-700 pl-2 mb-1 hover:bg-slate-800"><span class="text-slate-500 mr-2">[${time}]</span>${msg}</div>`;
        const logContainer = document.getElementById('logContent');
        if(logContainer) {
            logContainer.insertAdjacentHTML('beforeend', logHtml);
            logContainer.scrollTop = logContainer.scrollHeight;
        }
        const lastLog = document.getElementById('lastLogMsg');
        if(lastLog) lastLog.textContent = msg.replace(/<[^>]*>/g, '');
    },

    setupLogToggle: function() {
        const logToggle = document.getElementById('logToggle');
        const logDrawer = document.getElementById('logDrawer');
        const logArrow = document.getElementById('logArrow');

        if(logToggle) {
            logToggle.addEventListener('click', () => {
                const isOpen = logDrawer.style.height !== '0px' && logDrawer.style.height !== '';
                if(isOpen) {
                    logDrawer.style.height = '0';
                    logArrow.style.transform = 'rotate(0deg)';
                } else {
                    logDrawer.style.height = '16rem';
                    logArrow.style.transform = 'rotate(180deg)';
                }
            });
        }
    },

    // Locations (grouped by region), contract months and the latest trade
    // date come from the server, so the pickers only offer forward locations.
    loadSetup: async function() {
        try {
            this.log('Fetching forward locations and the latest trade date...');
            const res = await fetch('/api/forward-spreads/setup');
            const data = await res.json();
            if (res.status === 401 || data.auth_required) {
                window.location.href = '/auth';
                return;
            }
            if (!data.success) throw new Error(data.error || `API Error ${res.status}`);
            this.regions = data.regions || [];
            this.latestTradeDate = data.latest_trade_date || null;
            this.contracts = data.contracts || [];
            this.log(`Latest trade date: <strong>${this.latestTradeDate || 'unknown'}</strong>`);
        } catch (err) {
            this.log(`<span class="text-red-400">Could not load forward locations: ${err.message}</span>`);
            alert('Could not load the forward locations: ' + err.message);
        }
    },

    setupDropdowns: function() {
        [1, 2].forEach(slot => {
            const regionSelect = document.getElementById('regionSelect' + slot);
            regionSelect.innerHTML = '';
            this.regions.forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.region;
                opt.textContent = r.region;
                regionSelect.appendChild(opt);
            });
            this.updateLocations(slot);
        });

        // Default to Waha minus Henry Hub (the Waha basis, a common spread)
        const has = (sel, code) => Array.from(sel.options).some(o => o.value === code);
        const loc1 = document.getElementById('locationSelect1');
        const loc2 = document.getElementById('locationSelect2');
        if (has(loc1, 'WTXWAHA')) loc1.value = 'WTXWAHA';
        if (has(loc2, 'SLAHH')) loc2.value = 'SLAHH';
    },

    updateLocations: function(slot) {
        const region = document.getElementById('regionSelect' + slot).value;
        const locationSelect = document.getElementById('locationSelect' + slot);
        locationSelect.innerHTML = '';
        const group = this.regions.find(r => r.region === region);
        (group ? group.locations : []).forEach(loc => {
            const option = document.createElement('option');
            option.value = loc.code;
            option.textContent = loc.name;
            locationSelect.appendChild(option);
        });
    },




    formatLocalDate: function(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    },

    // Starts with the latest trade date only; add more to compare snapshots.
    setupDefaultDates: function(latestTradeDate) {
        const latest = latestTradeDate || this.formatLocalDate(new Date());
        this.tradeDates = latestTradeDate
            ? [{ date: latest, color: this.colorPalette[0], style: this.defaultStyles[0] }]
            : [];
        document.getElementById('tradeDateInput').value = latest;
        this.renderTradeDatesList();
    },

    bindEvents: function() {
        document.getElementById('regionSelect1').addEventListener('change', () => this.updateLocations(1));
        document.getElementById('regionSelect2').addEventListener('change', () => this.updateLocations(2));
        document.getElementById('twoLineTitleCheckbox').addEventListener('change', (e) => {
            document.getElementById('titleLine2').classList.toggle('hidden', !e.target.checked);
        });
        document.getElementById('applyTitleBtn').addEventListener('click', () => this.applyTitle());
        document.getElementById('applyNoteSourceBtn').addEventListener('click', () => this.applyNoteSource());
        ['noteInput', 'sourceInput'].forEach(id => {
            document.getElementById(id).addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.applyNoteSource();
            });
        });
        document.getElementById('applyYAxisLabelBtn').addEventListener('click', () => this.applyYAxisLabel());
        document.getElementById('yAxisLabelInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.applyYAxisLabel();
        });
        document.getElementById('applyYAxisBtn').addEventListener('click', () => this.applyYAxis());
        document.getElementById('resetYAxisBtn').addEventListener('click', () => this.resetYAxis());
        ['yAxisMin', 'yAxisMax'].forEach(id => {
            document.getElementById(id).addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.applyYAxis();
            });
        });
        ['titleLine1', 'titleLine2'].forEach(id => {
            document.getElementById(id).addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.applyTitle();
            });
        });
        document.getElementById('addTradeDateBtn').addEventListener('click', () => this.addTradeDate());
        document.getElementById('generateBtn').addEventListener('click', () => this.handleGenerate());
        document.getElementById('downloadBtn').addEventListener('click', () => this.downloadChart());
        document.getElementById('updateContractRangeBtn').addEventListener('click', () => this.updateContractRange());
        document.getElementById('applyLegendBtn').addEventListener('click', () => this.applyLegendLabels());
        document.getElementById('exportColorsBtn').addEventListener('click', () => this.exportColors());
        document.getElementById('importColorsBtn').addEventListener('click', () => document.getElementById('importColorsFile').click());
        document.getElementById('importColorsFile').addEventListener('change', (e) => this.importColors(e));
        // X-axis label options and the x-axis padding slider (chart_x_axis.js)
        ChartXAxis.bind(() => { if (this.fullApiResponse && this.chart) this.rerenderChart(); });
        document.getElementById('yAxisInterval').addEventListener('input', () => {
            if (this.fullApiResponse && this.chart) this.rerenderChart();
        });
        this.bindPaddingSlider('legendPadding', 'legendPaddingValue');
    },

    // Range slider with a live "N%" readout; double-click snaps back to 0.
    bindPaddingSlider: function(sliderId, readoutId) {
        const slider = document.getElementById(sliderId);
        const readout = document.getElementById(readoutId);
        const sync = () => { readout.textContent = `${slider.value}%`; };
        const rerender = () => { if (this.fullApiResponse && this.chart) this.rerenderChart(); };
        slider.addEventListener('input', () => { sync(); rerender(); });
        slider.addEventListener('dblclick', () => { slider.value = '0'; sync(); rerender(); });
        sync();
    },

    addTradeDate: function() {
        const input = document.getElementById('tradeDateInput');
        const date = input.value;
        if (date && this.tradeDates.length >= this.MAX_TRADE_DATES) {
            alert(`You can compare up to ${this.MAX_TRADE_DATES} trade dates.`);
            return;
        }
        if (date && !this.tradeDates.some(td => td.date === date)) {
            const idx = this.tradeDates.length;
            this.tradeDates.push({
                date: date,
                color: this.colorPalette[idx % this.colorPalette.length],
                style: this.defaultStyles[idx % this.defaultStyles.length]
            });
            this.renderTradeDatesList();
            this.log(`Added trade date: <strong>${date}</strong>`);
        }
    },

    removeTradeDate: function(date) {
        this.tradeDates = this.tradeDates.filter(td => td.date !== date);
        this.renderTradeDatesList();
        this.log(`Removed trade date: ${date}`);
        if (this.fullApiResponse && this.chart) this.rerenderChart();
    },

    renderTradeDatesList: function() {
        const container = document.getElementById('tradeDatesList');
        const emptyMsg = document.getElementById('emptyDatesMsg');

        // Remove only date items
        Array.from(container.querySelectorAll('.date-item')).forEach(el => el.remove());

        if (this.tradeDates.length === 0) {
            emptyMsg.classList.remove('hidden');
            return;
        }

        emptyMsg.classList.add('hidden');

        this.tradeDates.forEach(td => {
            const div = document.createElement('div');
            div.className = 'date-item flex items-center gap-1.5 bg-white p-1.5 border border-gray-300 text-sm mb-1';

            // Color picker
            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.value = td.color;
            colorInput.className = 'color-picker';
            colorInput.addEventListener('input', (e) => {
                td.color = e.target.value;
                if (this.fullApiResponse && this.chart) this.rerenderChart();
            });

            // Date label
            const label = document.createElement('span');
            label.className = 'flex-1 text-xs';
            label.textContent = td.date;

            // Line style selector
            const styleSelect = document.createElement('select');
            styleSelect.className = 'text-xs border border-gray-300 px-1 py-0.5 bg-white';
            ['solid', 'dashed', 'dotted'].forEach(s => {
                const opt = document.createElement('option');
                opt.value = s;
                opt.textContent = s.charAt(0).toUpperCase() + s.slice(1);
                styleSelect.appendChild(opt);
            });
            styleSelect.value = td.style;
            styleSelect.addEventListener('change', (e) => {
                td.style = e.target.value;
                if (this.fullApiResponse && this.chart) this.rerenderChart();
            });

            // Remove button
            const removeBtn = document.createElement('button');
            removeBtn.className = 'text-gray-500 hover:text-red-600 font-bold px-1';
            removeBtn.textContent = '\u00d7';
            removeBtn.addEventListener('click', () => this.removeTradeDate(td.date));

            div.appendChild(colorInput);
            div.appendChild(label);
            div.appendChild(styleSelect);
            div.appendChild(removeBtn);
            container.appendChild(div);
        });
    },

    getLocationName: function(slot) {
        const sel = document.getElementById('locationSelect' + slot);
        return sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : '';
    },

    // One line when it clears the logo, otherwise the best two-line split
    // that does (measured in the title font, see chart_title_fit.js).
    getDefaultTitleParts: function() {
        const a = this.location1Name, b = this.location2Name;
        return ChartTitleFit.choose(`NGI's ${a} to ${b} Forward Spread`, [
            [`NGI's ${a} to ${b}`, 'Forward Price Spread'],
            [`NGI's ${a} to`, `${b} Forward Spread`]
        ], "'Inter', Arial, sans-serif");
    },

    getTitleText: function() {
        const t = this.customTitle || this.getDefaultTitleParts();
        return t.line2 ? t.line1 + '\n' + t.line2 : t.line1;
    },

    setupTitleEditor: function() {
        const t = this.customTitle || this.getDefaultTitleParts();
        document.getElementById('titleLine1').value = t.line1 || '';
        document.getElementById('titleLine2').value = t.line2 || '';
        document.getElementById('twoLineTitleCheckbox').checked = !!t.line2;
        document.getElementById('titleLine2').classList.toggle('hidden', !t.line2);
        document.getElementById('titleEditorSection').classList.remove('hidden');
    },

    // With one trade date there is no legend, so the note carries the date
    getDefaultNote: function() {
        const base = `${this.location1Name} minus ${this.location2Name}, fixed forward prices`;
        const meta = (this.fullApiResponse && this.fullApiResponse.metadata) || {};
        const dates = meta.trade_dates || [];
        if (dates.length !== 1) return `${base} by trade date.`;
        const [y, m, d] = dates[0].split('-').map(Number);
        const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
        return `${base} for the ${MONTHS[m - 1]} ${d}, ${y}, trade date.`;
    },

    getDefaultSource: function() {
        return "NGI's Forward Look";
    },

    getNoteText: function() {
        return this.customNote !== null ? this.customNote : this.getDefaultNote();
    },

    getSourceText: function() {
        return this.customSource || this.getDefaultSource();
    },

    setupNoteSource: function() {
        document.getElementById('noteInput').value = this.getNoteText();
        document.getElementById('sourceInput').value = this.getSourceText();
    },

    applyNoteSource: function() {
        this.customNote = document.getElementById('noteInput').value.trim();
        this.customSource = document.getElementById('sourceInput').value.trim();
        this.rerenderChart();
        this.log('Note/Source updated.');
    },

    applyYAxisLabel: function() {
        this.rerenderChart();
        this.log('Y-axis label updated.');
    },

    applyYAxis: function() {
        const minVal = document.getElementById('yAxisMin').value;
        const maxVal = document.getElementById('yAxisMax').value;
        this.customYMin = minVal !== '' && !isNaN(parseFloat(minVal)) ? parseFloat(minVal) : null;
        this.customYMax = maxVal !== '' && !isNaN(parseFloat(maxVal)) ? parseFloat(maxVal) : null;
        this.rerenderChart();
        this.log('Y-axis range updated.');
    },

    resetYAxis: function() {
        this.customYMin = null;
        this.customYMax = null;
        document.getElementById('yAxisMin').value = '';
        document.getElementById('yAxisMax').value = '';
        this.rerenderChart();
        this.log('Y-axis range reset to auto.');
    },

    applyTitle: function() {
        const twoLine = document.getElementById('twoLineTitleCheckbox').checked;
        const line1 = document.getElementById('titleLine1').value.trim();
        const line2 = twoLine ? document.getElementById('titleLine2').value.trim() : '';
        this.customTitle = { line1, line2 };
        this.rerenderChart();
        this.log('Title updated.');
    },


    // Convert style string to ECharts lineStyle.type
    styleToEcharts: function(style) {
        switch(style) {
            case 'dashed': return [8, 4];
            case 'dotted': return [3, 3];
            default: return 'solid';
        }
    },

    // Get SVG path icon for legend based on line style
    getLegendIcon: function(style) {
        return this.legendIcons[style] || this.legendIcons.solid;
    },

    handleGenerate: async function() {
        try {
            if (this.tradeDates.length === 0) {
                alert('Please add at least one trade date.');
                return;
            }

            const location1 = document.getElementById('locationSelect1').value;
            const location2 = document.getElementById('locationSelect2').value;
            if (!location1 || !location2) {
                alert('Please select both Location 1 and Location 2.');
                return;
            }
            if (location1 === location2) {
                alert('Please select two different locations.');
                return;
            }
            const pairLabel = `${this.getLocationName(1)} to ${this.getLocationName(2)}`;

            const params = new URLSearchParams();
            params.append('mode', 'curve');
            params.append('location1', location1);
            params.append('location2', location2);
            params.append('months_forward', 'all');
            this.tradeDates.forEach(td => params.append('trade_dates[]', td.date));

            this.log(`Fetching forward spread curves for <strong>${pairLabel}</strong> (${this.tradeDates.length} trade dates)...`);

            const response = await fetch(`/api/forward-spreads?${params.toString()}`);
            const data = await response.json();

            // Check for session expiration
            if (response.status === 401 || data.auth_required) {
                this.log('Session expired. Redirecting to login...');
                window.location.href = '/auth';
                return;
            }

            if (!response.ok) {
                throw new Error(data.error || `Failed to fetch data: ${response.status}`);
            }

            if (data.metadata && data.metadata.warning) {
                this.log(`Warning: ${data.metadata.warning}`);
            }

            // Store full response for contract range filtering
            this.fullApiResponse = data;
            this.location1Name = (data.metadata && data.metadata.location1_name) || this.getLocationName(1);
            this.location2Name = (data.metadata && data.metadata.location2_name) || this.getLocationName(2);
            this.customTitle = null;
            this.setupTitleEditor();
            this.customNote = null;
            this.customSource = null;
            this.setupNoteSource();
            this.customYMin = null;
            this.customYMax = null;
            document.getElementById('yAxisMin').value = '';
            document.getElementById('yAxisMax').value = '';
            document.getElementById('chartControlsSection').classList.remove('hidden');

            // Format series names to DD-Mon-YYYY and add (Current) annotation
            this.formatSeriesNames(data);

            this.renderChart(data);
            this.log(`Chart rendered: <strong>750\u00d7400px</strong> display \u2022 ${data.series.length} series, ${data.dates.length} contract months`);

            // Show download button, contract range section, and legend editor
            document.getElementById('downloadBtn').classList.remove('hidden');
            this.setupContractRangeDropdowns(data.dates);
            document.getElementById('contractRangeSection').classList.remove('hidden');
            this.customLegendLabels = {};
            this.setupLegendEditor(data);
            document.getElementById('xAxisOptionsSection').classList.remove('hidden');

        } catch (error) {
            console.error('Error fetching chart data:', error);
            this.log(`<span class="text-red-400">Error: ${error.message}</span>`);
            alert(error.message || 'Failed to load chart data. Please try again.');
        }
    },

    formatSeriesNames: function(data) {
        if (!data.series || data.series.length === 0) return;

        const monthMap = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

        let latestIdx = 0;
        let latestDate = new Date(0);

        // Reformat each series name from "Jan 15, 2024" to "15-Jan-2024"
        data.series.forEach((s, i) => {
            const match = s.name.match(/^(\w+)\s+(\d+),\s+(\d+)$/);
            if (match) {
                const [_, month, day, year] = match;
                const d = new Date(parseInt(year), monthMap[month], parseInt(day));

                s.name = `${day.padStart(2, '0')}-${month}-${year}`;

                if (d > latestDate) {
                    latestDate = d;
                    latestIdx = i;
                }
            }
        });

        // Add "(Current)" to the most recent trade date
        data.series[latestIdx].name += ' (Current)';
    },

    // Map API series back to tradeDates by issue_date from raw_records
    getSeriesConfig: function(data, idx) {
        // metadata.requested_dates lines up with the series: the date the
        // user picked for each curve
        const requested = data.metadata && data.metadata.requested_dates
            ? data.metadata.requested_dates[idx]
            : null;
        const tradeDateObj = requested
            ? this.tradeDates.find(td => td.date === requested)
            : null;

        return {
            color: tradeDateObj ? tradeDateObj.color : this.colorPalette[idx % this.colorPalette.length],
            style: tradeDateObj ? tradeDateObj.style : this.defaultStyles[idx % this.defaultStyles.length]
        };
    },

    setupContractRangeDropdowns: function(dates) {
        const fromSelect = document.getElementById('contractFrom');
        const toSelect = document.getElementById('contractTo');

        fromSelect.innerHTML = '';
        toSelect.innerHTML = '';

        dates.forEach(d => {
            const fromOpt = document.createElement('option');
            fromOpt.value = d;
            fromOpt.textContent = d;
            fromSelect.appendChild(fromOpt);

            const toOpt = document.createElement('option');
            toOpt.value = d;
            toOpt.textContent = d;
            toSelect.appendChild(toOpt);
        });

        fromSelect.value = dates[0];
        toSelect.value = dates[dates.length - 1];
    },

    updateContractRange: function() {
        if (!this.fullApiResponse) return;
        this.rerenderChart();
    },

    setupLegendEditor: function(data) {
        const container = document.getElementById('legendEditorContainer');
        container.innerHTML = '';

        if (!data.series || data.series.length === 0) return;

        data.series.forEach((s, idx) => {
            const input = document.createElement('input');
            input.type = 'text';
            input.value = this.customLegendLabels[s.name] || s.name;
            input.dataset.originalName = s.name;
            input.className = 'px-1.5 py-0.5 border border-gray-300 text-xs bg-white w-32';
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.applyLegendLabels();
            });
            container.appendChild(input);
        });

        // One curve needs no legend, so there is nothing to rename
        document.getElementById('legendEditorSection').classList.toggle('hidden', data.series.length < 2);
    },

    applyLegendLabels: function() {
        const inputs = document.querySelectorAll('#legendEditorContainer input');
        this.customLegendLabels = {};
        inputs.forEach(input => {
            const original = input.dataset.originalName;
            const custom = input.value.trim();
            if (custom && custom !== original) {
                this.customLegendLabels[original] = custom;
            }
        });
        this.rerenderChart();
        this.log('Legend labels updated.');
    },

    // Re-render chart from stored data (used for color/style changes and contract range updates)
    rerenderChart: function() {
        if (!this.fullApiResponse) return;

        const fromVal = document.getElementById('contractFrom').value;
        const toVal = document.getElementById('contractTo').value;
        const allDates = this.fullApiResponse.dates;
        const fromIdx = allDates.indexOf(fromVal);
        const toIdx = allDates.indexOf(toVal);

        let chartData;
        if (fromIdx !== -1 && toIdx !== -1 && fromIdx <= toIdx) {
            chartData = {
                ...this.fullApiResponse,
                dates: allDates.slice(fromIdx, toIdx + 1),
                series: this.fullApiResponse.series.map(s => ({
                    ...s,
                    data: s.data.slice(fromIdx, toIdx + 1)
                }))
            };
        } else {
            chartData = this.fullApiResponse;
        }

        this.renderChart(chartData);
    },

    renderChart: function(data) {
        const chartDom = document.getElementById('chart');

        // Dispose of existing chart instance
        if (this.chart) {
            this.chart.dispose();
        }

        this.chart = echarts.init(chartDom);

        if (!data || !data.series || data.series.length === 0) {
            alert('No data available. Please try different parameters.');
            return;
        }

        // X-axis label options. "Trim start for exact intervals" drops leading
        // contracts, so it is applied before anything is measured.
        const MONTH_NUM = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
        const toParts = (label) => {
            const m = String(label).match(/^(\w{3})\w*\s+(\d{4})$/);
            return { year: m ? parseInt(m[2], 10) : 0, month: m ? (MONTH_NUM[m[1]] || 1) : 1, day: 1 };
        };
        const trimFrom = ChartXAxis.trimFrom(data.dates.map(toParts), 'monthly');
        if (trimFrom > 0) {
            data = {
                ...data,
                dates: data.dates.slice(trimFrom),
                series: data.series.map(s => ({ ...s, data: s.data.slice(trimFrom) }))
            };
        }
        const trimMsg = ChartXAxis.trimMessage(trimFrom, data.dates[0]);
        if (trimMsg) this.log(trimMsg);
        const xParts = data.dates.map(toParts);
        const xAxisParts = ChartXAxis.build(xParts, 'monthly', ' ');

        const titleText = this.getTitleText();
        // A two-line title pushes the divider, legend and plot down a little
        const isTwoLine = titleText.includes('\n');
        const dividerTop = isTwoLine ? 73 : 63;

        // Calculate Y-axis bounds
        let allPrices = [];
        data.series.forEach(s => {
            s.data.forEach(p => {
                if (p !== null && p !== undefined && !isNaN(p)) {
                    allPrices.push(p);
                }
            });
        });

        // A manual Y-axis range replaces the data's low and/or high
        const minPrice = this.customYMin !== null ? this.customYMin : Math.min(...allPrices);
        const maxPrice = this.customYMax !== null ? this.customYMax : Math.max(...allPrices);
        const noteText = this.getNoteText();
        const yAxisInput = document.getElementById('yAxisInterval');
        const customInterval = yAxisInput && yAxisInput.value ? parseFloat(yAxisInput.value) : null;
        const interval = (customInterval && customInterval > 0) ? customInterval : this.calculateYAxisInterval(minPrice, maxPrice);
        const adjustedMin = Math.floor(minPrice / interval) * interval;
        const adjustedMax = Math.ceil(maxPrice / interval) * interval;

        // Build series configs from trade date settings
        const seriesConfigs = data.series.map((s, idx) => this.getSeriesConfig(data, idx));

        // Build ECharts series (apply custom legend labels if set)
        const series = data.series.map((s, idx) => {
            const cfg = seriesConfigs[idx];
            const displayName = this.customLegendLabels[s.name] || s.name;
            return {
                name: displayName,
                type: 'line',
                data: s.data.map(v => (v === null || v === undefined || isNaN(v)) ? null : v),
                color: cfg.color,
                itemStyle: { color: cfg.color },
                lineStyle: {
                    color: cfg.color,
                    width: 3,
                    type: this.styleToEcharts(cfg.style)
                },
                symbol: 'none',
                connectNulls: true
            };
        });

        // Build legend data with per-item SVG path icons matching line style
        // A single curve is named by the note line, not a legend
        const hasLegend = data.series.length > 1;
        const legendData = data.series.map((s, idx) => ({
            name: this.customLegendLabels[s.name] || s.name,
            icon: this.getLegendIcon(seriesConfigs[idx].style),
            itemStyle: { color: seriesConfigs[idx].color }
        }));

        const option = {
            color: seriesConfigs.map(c => c.color),
            toolbox: { show: false },
            textStyle: { fontFamily: "'Inter', Arial, sans-serif" },
            title: [{
                text: titleText,
                left: '3%',
                top: '10',
                textStyle: {
                    color: '#003A50',
                    fontWeight: 'bold',
                    fontSize: isTwoLine ? 21 : 24,
                    lineHeight: isTwoLine ? 24 : 28
                }
            }],
            legend: {
                show: hasLegend,
                top: isTwoLine ? '82' : '72',
                left: 'center',
                textStyle: {
                    fontFamily: "'Inter', Arial, sans-serif",
                    fontSize: 13,
                    fontWeight: 520,
                    color: '#000'
                },
                itemWidth: 28,
                itemHeight: 12,
                itemGap: 16,
                data: legendData
            },
            graphic: [
                {
                    type: 'image',
                    right: 40,
                    top: 18,
                    style: {
                        image: '/static/images/ngi_logo.png',
                        width: 70,
                        height: 35
                    }
                },
                {
                    type: 'group',
                    left: 'center',
                    top: dividerTop,
                    children: [{
                        type: 'rect',
                        z: 100,
                        left: 'center',
                        top: 'middle',
                        shape: {
                            width: 700,
                            height: 1.4
                        },
                        style: {
                            fill: '#003A50'
                        }
                    }]
                },
                // Note line; a blank note hides it
                ...(noteText ? [{
                    type: 'text',
                    left: '3.5%',
                    bottom: '7%',
                    style: {
                        text: `{bold|Note:} ${noteText}`,
                        font: "12px 'Inter', Arial, sans-serif",
                        rich: {
                            bold: {
                                fontWeight: 'bold',
                                fontSize: 12,
                                fontFamily: "'Inter', Arial, sans-serif"
                            }
                        },
                        fill: '#000'
                    }
                }] : []),
                {
                    type: 'text',
                    left: '3.5%',
                    bottom: '1.6%',
                    style: {
                        text: `{bold|Source:} ${this.getSourceText()}`,
                        font: "14px 'Inter', Arial, sans-serif",
                        rich: {
                            bold: {
                                fontWeight: 'bold',
                                fontSize: 14,
                                fontFamily: "'Inter', Arial, sans-serif"
                            }
                        },
                        fill: '#000'
                    }
                },
                // Y-axis label pinned near the chart's left edge rather than
                // anchored to the axis line. With grid.containLabel the tick
                // labels always start at grid.left, so the gap between this
                // label and the tick labels stays constant however wide the
                // prices get (same layout as the custom / multi-location charts).
                {
                    type: 'text',
                    left: '3%',
                    top: 'middle',
                    rotation: Math.PI / 2,
                    style: {
                        text: (document.getElementById('yAxisLabelInput').value || '').trim() || '$US/MMBtu',
                        font: "750 12px 'Inter', Arial, sans-serif",
                        fill: '#000'
                    }
                }
            ],
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'cross' }
            },
            grid: (() => {
                // Sliders are offsets from the default layout (0 = default).
                // Clamp so negative padding can't pull the plot into the legend
                // or push the x-axis labels off the bottom.
                const legendPadding = parseFloat(document.getElementById('legendPadding').value) || 0;
                // Without a legend the plot moves up into its row
                const topPad = hasLegend
                    ? Math.max(isTwoLine ? 23 : 20, (isTwoLine ? 28 : 25) + legendPadding) + '%'
                    : (isTwoLine ? '26%' : '22%');
                const xAxisPadding = ChartXAxis.padding();
                // Level labels need less room than slanted ones, and without
                // the note line the plot takes back its row
                const defaultBot = (xAxisParts.horizontal ? 10 : 14) - (noteText ? 0 : 4);
                const botPad = Math.max(0, defaultBot + xAxisPadding) + '%';
                return {
                    left: '5.5%',
                    right: '4%',
                    top: topPad,
                    bottom: botPad,
                    containLabel: true
                };
            })(),
            xAxis: {
                type: 'category',
                // Level labels are centred on their point, so the line is
                // inset half a step to keep the end labels inside the chart
                boundaryGap: xAxisParts.horizontal,
                data: data.dates,
                axisLabel: { ...xAxisParts.axisLabel, fontWeight: 550, color: 'black' },
                axisLine: {
                    lineStyle: { color: '#D3D3D3' }
                },
                axisTick: xAxisParts.axisTick
            },
            yAxis: {
                type: 'value',
                min: adjustedMin,
                max: adjustedMax,
                interval: interval,
                axisLine: { show: false },
                axisLabel: {
                    // Sign before the dollar sign: -$0.250, not $-0.250
                    formatter: function(value) {
                        const abs = Math.abs(value).toFixed(3);
                        if (value < 0 && Number(abs) !== 0) {
                            return `{red|-$${abs}}`;
                        }
                        return `$${abs}`;
                    },
                    textStyle: {
                        fontFamily: "'Inter', Arial, sans-serif",
                        fontSize: 14,
                        color: 'black'
                    },
                    rich: {
                        red: {
                            color: 'red',
                            fontFamily: "'Inter', Arial, sans-serif",
                            fontSize: 14
                        }
                    }
                },
                splitLine: {
                    lineStyle: {
                        color: '#D3D3D3',
                        width: 1
                    }
                }
            },
            series: series
        };

        this.chart.setOption(option);
    },

    calculateYAxisInterval: function(min, max) {
        const range = max - min;

        if (range > 100) return 20;
        if (range > 50) return 10;
        if (range > 20) return 5;
        if (range > 8) return 2;
        if (range > 4) return 1;
        if (range > 2) return 0.5;
        if (range > 1) return 0.25;
        // Spreads between neighbouring hubs can be a few cents wide
        if (range > 0.4) return 0.1;
        if (range > 0.2) return 0.05;
        if (range > 0.08) return 0.02;
        return 0.01;
    },

    downloadChart: function() {
        if (!this.chart) return;

        this.log('Preparing chart for download...');

        // Get full chart as PNG at 2x pixel ratio (1500x800)
        const fullChartBase64 = this.chart.getDataURL({
            type: 'png',
            pixelRatio: 2,
            backgroundColor: '#fff'
        });

        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            // EXACT cropping: 20px left, 19px right, 11px top from 1500x800
            const cropLeft = 20;
            const cropTop = 11;
            const cropWidth = 1500 - 20 - 19;  // 1461px
            const cropHeight = 800 - 11;       // 789px

            // Scale to 828x447 while preserving aspect ratio
            const targetWidth = 828;
            const targetHeight = 447;
            const scaleX = targetWidth / cropWidth;
            const scaleY = targetHeight / cropHeight;
            const scale = Math.min(scaleX, scaleY);

            const scaledWidth = Math.round(cropWidth * scale);
            const scaledHeight = Math.round(cropHeight * scale);

            // Set canvas to target dimensions
            canvas.width = targetWidth;
            canvas.height = targetHeight;

            // Fill with white background
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, targetWidth, targetHeight);

            // Center the scaled image
            const offsetX = (targetWidth - scaledWidth) / 2;
            const offsetY = (targetHeight - scaledHeight) / 2;

            // Draw the cropped and scaled image
            ctx.drawImage(
                img,
                cropLeft, cropTop, cropWidth, cropHeight,
                offsetX, offsetY, scaledWidth, scaledHeight
            );

            // Convert to WebP and download
            canvas.toBlob((blob) => {
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');

                const sanitize = (t) => t.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, ' ').trim();
                const filename = `NGI ${sanitize(this.location1Name)} to ${sanitize(this.location2Name)} Forward Spread Curve.webp`;

                link.download = filename;
                link.href = url;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);

                this.log(`Chart downloaded as <strong>${filename}</strong> (828\u00d7447px WebP)`);
            }, 'image/webp');
        };

        img.src = fullChartBase64;
    },

    exportColors: function() {
        if (!this.tradeDates.length) {
            alert('No color settings to export.');
            return;
        }
        const data = {
            preset: 'Forward Curve Spread Colors',
            colors: this.tradeDates.map(td => ({ color: td.color, style: td.style }))
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = 'forward-curve-spread-colors.json';
        link.href = url;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        this.log('Color settings exported.');
    },

    importColors: function(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = JSON.parse(evt.target.result);
                if (!data.colors || !Array.isArray(data.colors)) {
                    throw new Error('Invalid format: missing colors array');
                }
                // Apply imported colors to existing trade dates
                data.colors.forEach((c, i) => {
                    if (i < this.tradeDates.length) {
                        if (c.color) this.tradeDates[i].color = c.color;
                        if (c.style) this.tradeDates[i].style = c.style;
                    }
                });
                this.renderTradeDatesList();
                if (this.fullApiResponse) this.rerenderChart();
                this.log(`Imported color settings from <strong>${file.name}</strong>`);
            } catch (err) {
                alert('Could not read color file: ' + err.message);
            }
        };
        reader.readAsText(file);
        // Reset so the same file can be re-imported
        e.target.value = '';
    }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => ForwardCurveSpreadChart.init());
