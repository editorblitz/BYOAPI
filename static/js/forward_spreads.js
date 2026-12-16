// NGI Forward Spreads - Frontend Logic
//
// Two views of the spread between two forward locations (Location 1 minus
// Location 2): across contract months on one or more trade dates (curve), and
// for one contract month over a range of trade dates (by_contract).
// The server (data_routes/forward_spreads.py) fetches and computes everything;
// this file fills the pickers, sends the request and draws the result.

const App = {
    state: {
        mode: 'curve',
        chartInstance: null,
        hiddenSeries: new Set(),
        yAxisZoomEnabled: false,
        lastData: null,

        regions: [],            // [{region, locations: [{code, name}]}] from the server
        latestTradeDate: null,  // YYYY-MM-DD
        tradeDates: [],         // curve mode: selected trade dates, newest first
        maxTradeDates: 7
    },

    DEFAULT_LOCATION_1: 'WTXWAHA',
    DEFAULT_LOCATION_2: 'SLAHH',

    // --- INITIALIZATION ---
    init: async function() {
        this.bindEvents();
        this.setMode(this.state.mode);
        this.setSystemStatus('working');
        await this.loadSetup();
        this.setSystemStatus('ready');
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
        if(lastLog) lastLog.textContent = msg;
    },

    // Locations, contract months and the latest trade date, in one request
    loadSetup: async function() {
        try {
            this.log('Fetching forward locations, contract months and the latest trade date...');
            const res = await fetch('/api/forward-spreads/setup');
            const data = await res.json();

            if (res.status === 401 || data.auth_required) {
                window.location.href = '/auth';
                return;
            }
            if (!data.success) throw new Error(data.error || `API Error ${res.status}`);

            this.state.regions = data.regions || [];
            this.state.latestTradeDate = data.latest_trade_date || null;
            this.state.maxTradeDates = data.max_trade_dates || this.state.maxTradeDates;

            this.setupLocations();
            this.setupContractMonths(data.contracts || []);
            this.setupDates();

            const count = this.state.regions
                .filter(r => r.region !== 'Favorites')
                .reduce((n, r) => n + r.locations.length, 0);
            this.log(`Loaded ${count} forward locations. Latest trade date: ${this.state.latestTradeDate || 'unknown'}.`);
        } catch (err) {
            this.log(`Could not load forward locations: ${err.message}`);
            this.setSystemStatus('error');
            alert('Could not load the forward locations: ' + err.message);
        }
    },

    setupLocations: function() {
        [1, 2].forEach(n => {
            const regionSelect = document.getElementById(`regionSelect${n}`);
            regionSelect.innerHTML = '';
            this.state.regions.forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.region;
                opt.text = r.region;
                regionSelect.appendChild(opt);
            });
            this.updateLocationDropdown(n);
        });
        this.selectLocation(1, this.DEFAULT_LOCATION_1);
        this.selectLocation(2, this.DEFAULT_LOCATION_2);
    },

    updateLocationDropdown: function(n) {
        const region = document.getElementById(`regionSelect${n}`).value;
        const locSelect = document.getElementById(`locationSelect${n}`);
        locSelect.innerHTML = '';
        const group = this.state.regions.find(r => r.region === region);
        (group ? group.locations : []).forEach(l => {
            const opt = document.createElement('option');
            opt.value = l.code;
            opt.text = l.name;
            locSelect.appendChild(opt);
        });
    },

    // Point picker n at a location code, switching its region if needed.
    // Prefers the region already showing, then the first region that has it.
    selectLocation: function(n, code, preferredRegion) {
        const has = (r) => r && r.locations.some(l => l.code === code);
        const regionSelect = document.getElementById(`regionSelect${n}`);
        const preferred = this.state.regions.find(r => r.region === preferredRegion);
        const current = this.state.regions.find(r => r.region === regionSelect.value);
        const group = has(preferred) ? preferred : has(current) ? current : this.state.regions.find(has);
        if (!group) return;
        regionSelect.value = group.region;
        this.updateLocationDropdown(n);
        document.getElementById(`locationSelect${n}`).value = code;
    },

    swapLocations: function() {
        const pick = (n) => ({
            region: document.getElementById(`regionSelect${n}`).value,
            code: document.getElementById(`locationSelect${n}`).value
        });
        const first = pick(1), second = pick(2);
        this.selectLocation(1, second.code, second.region);
        this.selectLocation(2, first.code, first.region);
        this.log('Swapped Location 1 and Location 2.');
    },

    locationName: function(n) {
        const sel = document.getElementById(`locationSelect${n}`);
        return sel.selectedOptions.length ? sel.selectedOptions[0].text : '';
    },

    setupContractMonths: function(contracts) {
        const select = document.getElementById('contractMonthSelect');
        select.innerHTML = '';
        contracts.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.value;
            opt.text = c.label;
            select.appendChild(opt);
        });
        // First contract quoted is the prompt month
        if (select.options.length) select.selectedIndex = 0;
    },

    formatLocalDate: function(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    },

    // Curve mode starts with the latest trade date only; the by-contract
    // range ends on it and reaches back three months.
    setupDates: function() {
        const latest = this.state.latestTradeDate || this.formatLocalDate(new Date());
        document.getElementById('tradeDateInput').value = latest;
        document.getElementById('tradeDateInput').max = latest;
        document.getElementById('contractEndDate').value = latest;
        this.applyTimeframe(3);
        this.state.tradeDates = this.state.latestTradeDate ? [latest] : [];
        this.renderTradeDatesList();
    },

    applyTimeframe: function(months) {
        const endInput = document.getElementById('contractEndDate');
        const end = endInput.value ? new Date(endInput.value + 'T00:00:00') : new Date();
        const start = new Date(end);
        start.setMonth(start.getMonth() - months);
        document.getElementById('contractStartDate').value = this.formatLocalDate(start);
        document.querySelectorAll('.timeframe-btn').forEach(b =>
            b.classList.toggle('active', parseInt(b.dataset.timeframe, 10) === months));
    },

    bindEvents: function() {
        document.querySelectorAll('.mode-tab').forEach(btn => {
            btn.addEventListener('click', (e) => this.setMode(e.currentTarget.dataset.mode));
        });

        [1, 2].forEach(n => {
            document.getElementById(`regionSelect${n}`).addEventListener('change', () => this.updateLocationDropdown(n));
        });
        document.getElementById('swapLocationsBtn').addEventListener('click', () => this.swapLocations());

        // Curve mode: trade dates
        document.getElementById('addTradeDateBtn').addEventListener('click', () => this.addTradeDate());
        document.getElementById('tradeDateInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.addTradeDate();
        });

        // By Contract mode: quick ranges; typing a date clears the highlight
        document.querySelectorAll('.timeframe-btn').forEach(btn => {
            btn.addEventListener('click', () => this.applyTimeframe(parseInt(btn.dataset.timeframe, 10)));
        });
        ['contractStartDate', 'contractEndDate'].forEach(id => {
            document.getElementById(id).addEventListener('change', () => {
                document.querySelectorAll('.timeframe-btn').forEach(b => b.classList.remove('active'));
            });
        });

        document.getElementById('analyzeBtn').addEventListener('click', () => this.analyze());

        // Log drawer
        document.getElementById('logToggle').addEventListener('click', () => {
            const drawer = document.getElementById('logDrawer');
            const arrow = document.getElementById('logArrow');
            if(drawer.classList.contains('h-0')) {
                drawer.classList.remove('h-0');
                drawer.classList.add('h-64');
                arrow.classList.add('rotate-180');
            } else {
                drawer.classList.add('h-0');
                drawer.classList.remove('h-64');
                arrow.classList.remove('rotate-180');
            }
        });

        document.getElementById('copyTableBtn').addEventListener('click', () => this.copyTable());

        const yZoomToggle = document.getElementById('toggleYZoom');
        if(yZoomToggle) {
            yZoomToggle.addEventListener('change', (e) => {
                this.state.yAxisZoomEnabled = e.target.checked;
                if (this.state.lastData) this.renderChart(this.state.lastData);
            });
        }
    },

    setMode: function(mode) {
        this.state.mode = mode;
        this.state.hiddenSeries.clear();

        document.querySelectorAll('.mode-tab').forEach(btn => {
            if(btn.dataset.mode === mode) {
                btn.className = 'mode-tab flex-1 py-2 text-xs font-semibold uppercase text-gray-900 border-b-2 border-gray-900 bg-white';
            } else {
                btn.className = 'mode-tab flex-1 py-2 text-xs font-semibold uppercase text-gray-600 hover:bg-gray-50';
            }
        });

        document.getElementById('curveSection').classList.toggle('hidden', mode !== 'curve');
        document.getElementById('byContractSection').classList.toggle('hidden', mode !== 'by_contract');
    },

    setSystemStatus: function(state) {
        const dot = document.getElementById('statusDot');
        const label = document.getElementById('statusLabel');
        if(!dot || !label) return;

        const base = 'w-2 h-2 rounded-full';

        switch(state) {
            case 'working':
                dot.className = `${base} bg-yellow-500 animate-pulse`;
                label.textContent = 'Working';
                break;
            case 'error':
                dot.className = `${base} bg-red-500`;
                label.textContent = 'Attention Needed';
                break;
            default:
                dot.className = `${base} bg-green-500`;
                label.textContent = 'Ready';
        }
    },

    addTradeDate: function() {
        const value = document.getElementById('tradeDateInput').value;
        if (!value) return;
        if (this.state.tradeDates.includes(value)) {
            this.log(`Trade date ${value} is already in the list.`);
            return;
        }
        if (this.state.tradeDates.length >= this.state.maxTradeDates) {
            alert(`You can compare up to ${this.state.maxTradeDates} trade dates.`);
            return;
        }
        this.state.tradeDates.push(value);
        this.state.tradeDates.sort().reverse();   // newest first, as drawn
        this.renderTradeDatesList();
        this.log(`Added trade date: ${value}`);
    },

    renderTradeDatesList: function() {
        const container = document.getElementById('tradeDatesList');
        const emptyMsg = document.getElementById('emptyDatesMsg');
        Array.from(container.querySelectorAll('.date-item')).forEach(el => el.remove());
        emptyMsg.classList.toggle('hidden', this.state.tradeDates.length > 0);

        this.state.tradeDates.forEach(date => {
            const div = document.createElement('div');
            div.className = 'date-item flex justify-between items-center bg-white p-2 border border-gray-300 text-sm mb-1';

            const label = document.createElement('span');
            label.className = 'flex-1';
            label.textContent = date;
            if (date === this.state.latestTradeDate) {
                const tag = document.createElement('span');
                tag.className = 'ml-2 text-xs text-gray-500';
                tag.textContent = 'latest';
                label.appendChild(tag);
            }

            const removeBtn = document.createElement('button');
            removeBtn.className = 'text-gray-500 hover:text-red-600 font-bold px-1';
            removeBtn.textContent = '×';
            removeBtn.title = 'Remove this trade date';
            removeBtn.addEventListener('click', () => {
                this.state.tradeDates = this.state.tradeDates.filter(d => d !== date);
                this.renderTradeDatesList();
                this.log(`Removed trade date: ${date}`);
            });

            div.appendChild(label);
            div.appendChild(removeBtn);
            container.appendChild(div);
        });
    },

    analyze: async function() {
        const btn = document.getElementById('analyzeBtn');
        const mode = this.state.mode;
        const location1 = document.getElementById('locationSelect1').value;
        const location2 = document.getElementById('locationSelect2').value;

        // Validation
        if (!location1 || !location2) {
            alert('Please select two locations.');
            return;
        }
        if (location1 === location2) {
            alert('Please pick two different locations.');
            return;
        }
        if (mode === 'curve' && this.state.tradeDates.length === 0) {
            alert('Please add at least one trade date.');
            return;
        }
        if (mode === 'by_contract') {
            if (!document.getElementById('contractMonthSelect').value) {
                alert('Please select a contract month.');
                return;
            }
            if (!document.getElementById('contractStartDate').value || !document.getElementById('contractEndDate').value) {
                alert('Please select a date range.');
                return;
            }
        }

        const params = new URLSearchParams();
        params.append('mode', mode);
        params.append('location1', location1);
        params.append('location2', location2);
        if (mode === 'curve') {
            this.state.tradeDates.forEach(d => params.append('trade_dates[]', d));
            params.append('months_forward', document.getElementById('monthsForwardSelect').value);
        } else {
            params.append('contract', document.getElementById('contractMonthSelect').value);
            params.append('start_date', document.getElementById('contractStartDate').value);
            params.append('end_date', document.getElementById('contractEndDate').value);
        }

        btn.textContent = 'Fetching...';
        btn.disabled = true;
        this.setSystemStatus('working');
        this.state.hiddenSeries.clear();
        let failed = false;

        try {
            this.log(`Requesting ${this.locationName(1)} - ${this.locationName(2)} spread: ${params.toString()}`);
            const res = await fetch(`/api/forward-spreads?${params.toString()}`);
            const text = await res.text();
            let data;

            try {
                data = JSON.parse(text);
            } catch(parseErr) {
                throw new Error('Unexpected response from server. Please refresh your session.');
            }

            if (res.status === 401 || data.auth_required) {
                this.log('Session expired. Redirecting to login...');
                window.location.href = '/auth';
                return;
            }

            if(!res.ok) {
                throw new Error(data.error || `API Error ${res.status}`);
            }

            this.state.lastData = data;
            this.renderChart(data);
            this.renderTable(data);

            if (data.metadata && data.metadata.warning) {
                this.log(`⚠️ Warning: ${data.metadata.warning}`);
            }
            this.log(`Analysis complete. Received ${(data.dates && data.dates.length) || 0} data points.`);

        } catch(err) {
            failed = true;
            this.log(`Error: ${err.message}`);
            alert(err.message);
        } finally {
            btn.textContent = 'Submit';
            btn.disabled = false;
            this.setSystemStatus(failed ? 'error' : 'ready');
        }
    },

    // Sign goes before the dollar sign: -$0.250, not $-0.250
    formatMoney: function(value, decimals) {
        if (typeof value !== 'number' || isNaN(value)) return '-';
        const abs = Math.abs(value).toFixed(decimals);
        return (value < 0 && Number(abs) !== 0 ? '-' : '') + '$' + abs;
    },

    renderChart: function(data) {
        const chartDom = document.getElementById('chartContainer');
        if(!this.state.chartInstance) {
            this.state.chartInstance = echarts.init(chartDom);
            window.addEventListener('resize', () => this.state.chartInstance.resize());
        }

        this.state.chartInstance.clear();
        this.updateChartHeader(data);
        this.updateCustomLegend(data);

        const self = this;
        const zoom = this.state.yAxisZoomEnabled;
        const byContract = data.metadata && data.metadata.mode === 'by_contract';

        const option = {
            animation: true,
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(0, 0, 0, 0.85)',
                borderColor: 'transparent',
                textStyle: { color: '#fff', fontSize: 12, fontFamily: 'system-ui, -apple-system, sans-serif' },
                formatter: function(params) {
                    let html = `<div style="font-weight: 600; margin-bottom: 4px;">${params[0].axisValueLabel}</div>`;
                    params.forEach(p => {
                        if(!p.seriesName || self.state.hiddenSeries.has(p.seriesName)) return;
                        html += `<div style="margin: 2px 0;"><span style="color:${p.color}">●</span> ${p.seriesName}: ${self.formatMoney(p.value, 3)}</div>`;
                    });
                    return html;
                }
            },
            legend: { show: false },
            dataZoom: zoom ? [
                { type: 'slider', yAxisIndex: 0, filterMode: 'none', width: 18, right: 5, top: 20, bottom: 50, showDetail: false },
                { type: 'inside', yAxisIndex: 0, filterMode: 'none' }
            ] : undefined,
            grid: {
                left: 50,
                right: zoom ? 130 : 60,
                bottom: 80,
                top: 20,
                containLabel: false
            },
            xAxis: {
                type: 'category',
                boundaryGap: false,
                data: data.dates,
                axisLine: { lineStyle: { color: '#e6e6e6', width: 1 } },
                axisTick: { show: false },
                axisLabel: {
                    color: '#666',
                    fontSize: 10,
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    rotate: 45,
                    // About 24 labels at most, so slanted dates don't pile up
                    interval: Math.max(0, Math.ceil(data.dates.length / 24) - 1)
                },
                splitLine: { show: false }
            },
            yAxis: {
                type: 'value',
                scale: true,
                position: 'right',
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: {
                    color: '#666',
                    fontSize: 11,
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    formatter: (v) => self.formatMoney(v, 2),
                    align: 'left',
                    margin: 10
                },
                splitLine: { lineStyle: { color: '#f0f0f0', width: 1, type: 'solid' } }
            },
            series: data.series.map((s, idx) => {
                const isHidden = s.name && this.state.hiddenSeries.has(s.name);
                const seriesColor = s.color || s.itemStyle?.color || s.lineStyle?.color;
                return {
                    ...s,
                    color: seriesColor,
                    lineStyle: { ...s.lineStyle, color: seriesColor, width: s.lineStyle?.width || 2, opacity: isHidden ? 0 : 1 },
                    itemStyle: { ...s.itemStyle, color: seriesColor, opacity: isHidden ? 0 : 1 },
                    // A contract not quoted on a given snapshot leaves a gap in the curve
                    connectNulls: byContract,
                    smooth: false,
                    silent: isHidden,
                    // Zero line: where the two locations are at parity (drawn
                    // only when zero is inside the visible range)
                    markLine: idx === 0 ? {
                        silent: true,
                        symbol: 'none',
                        label: { show: false },
                        lineStyle: { color: '#9ca3af', width: 1, type: 'dashed' },
                        data: [{ yAxis: 0 }]
                    } : undefined
                };
            })
        };

        this.state.chartInstance.setOption(option, { notMerge: true });
    },

    updateChartHeader: function(data) {
        const m = data.metadata || {};
        const pair = `${m.location1_name} - ${m.location2_name}`;
        let title = `Forward Spread: ${pair}`;
        let subtitle = '';

        if (m.mode === 'curve') {
            const n = (m.trade_dates || []).length;
            const horizon = m.months_forward ? `next ${m.months_forward} contract months` : 'full curve';
            subtitle = n === 1
                ? `Spread across contract months on ${m.trade_date_labels[0]} (${horizon})`
                : `Spread across contract months on ${n} trade dates (${horizon})`;
        } else if (m.mode === 'by_contract') {
            title = `${m.contract_month} Forward Spread: ${pair}`;
            subtitle = `Spread for the ${m.contract_month} contract from ${m.start_date} to ${m.end_date}`;
        }

        document.getElementById('chartTitle').textContent = title;
        document.getElementById('chartSubtitle').textContent = subtitle;

        const statsEl = document.getElementById('spreadStats');
        if (m.stats) {
            const s = m.stats;
            const first = m.mode === 'curve' ? 'Prompt' : 'Latest';
            const firstValue = m.mode === 'curve' && data.series.length
                ? data.series[0].data.find(v => v !== null && v !== undefined)
                : s.latest;
            statsEl.textContent = `${m.stats_label}:  ${first} ${this.formatMoney(firstValue, 3)}  ·  Avg ${this.formatMoney(s.average, 3)}  ·  Low ${this.formatMoney(s.low, 3)}  ·  High ${this.formatMoney(s.high, 3)}`;
        } else {
            statsEl.textContent = '';
        }
    },

    updateCustomLegend: function(data) {
        const legendEl = document.getElementById('customLegend');
        legendEl.innerHTML = '';
        legendEl.classList.add('flex-wrap');

        data.series.filter(s => s.name).forEach(series => {
            const seriesName = series.name;
            const isHidden = this.state.hiddenSeries.has(seriesName);

            const item = document.createElement('div');
            item.className = 'flex items-center gap-2 cursor-pointer select-none hover:opacity-75 transition-opacity';
            item.addEventListener('click', () => this.toggleSeriesVisibility(seriesName));

            const line = document.createElement('div');
            line.className = 'h-0.5 w-5 transition-opacity';
            line.style.backgroundColor = series.color || '#000';
            if (isHidden) line.style.opacity = '0.3';

            const label = document.createElement('span');
            label.textContent = seriesName;
            label.className = 'text-gray-700 transition-opacity';
            if (isHidden) {
                label.style.opacity = '0.3';
                label.style.textDecoration = 'line-through';
            }

            item.appendChild(line);
            item.appendChild(label);
            legendEl.appendChild(item);
        });
    },

    toggleSeriesVisibility: function(seriesName) {
        if (this.state.hiddenSeries.has(seriesName)) {
            this.state.hiddenSeries.delete(seriesName);
        } else {
            this.state.hiddenSeries.add(seriesName);
        }
        if (this.state.lastData) this.renderChart(this.state.lastData);
    },

    // table_rows are lists aligned to table_columns; the first cell is the
    // contract month or trade date, the rest are prices or spreads.
    renderTable: function(data) {
        const headerRow = document.getElementById('tableHeaderRow');
        headerRow.innerHTML = '';
        data.table_columns.forEach(col => {
            const th = document.createElement('th');
            th.className = 'px-4 py-2 text-xs font-semibold text-gray-600 bg-gray-100 border-b border-gray-300';
            th.textContent = col;
            headerRow.appendChild(th);
        });

        const tbody = document.getElementById('tableBody');
        tbody.innerHTML = '';

        data.table_rows.forEach(row => {
            const tr = document.createElement('tr');
            tr.className = 'border-b border-gray-200 hover:bg-gray-50';

            row.forEach((val, idx) => {
                const td = document.createElement('td');
                td.className = 'px-4 py-2 text-sm text-gray-700';
                if (val === null || val === undefined) {
                    td.textContent = '-';
                } else if (typeof val === 'number') {
                    td.textContent = this.formatMoney(val, 3);
                    const isSpread = /Spread$/.test(data.table_columns[idx]);
                    if (isSpread && val < 0) td.classList.add('text-red-600');
                } else {
                    td.textContent = val;
                }
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
    },

    copyTable: function() {
        const table = document.querySelector('.daily-prices-pro-container table');
        if(!table || !table.tBodies[0] || !table.tBodies[0].rows.length) {
            alert('No table data to copy.');
            return;
        }

        const lines = [];
        for(const row of table.rows) {
            const cols = [];
            for(const cell of row.cells) {
                cols.push(cell.innerText.trim());
            }
            lines.push(cols.join('\t'));
        }

        this.copyToClipboard(lines.join('\n'))
            .then(() => {
                this.log('Table data copied to clipboard.');
                alert('Copied table data.');
            })
            .catch(err => {
                this.log(`Copy failed: ${err.message}`);
                alert('Unable to copy table data.');
            });
    },

    copyToClipboard: function(text) {
        if(navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }

        return new Promise((resolve, reject) => {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.focus();
            textarea.select();

            try {
                document.execCommand('copy');
                resolve();
            } catch(err) {
                reject(err);
            } finally {
                document.body.removeChild(textarea);
            }
        });
    }
};

// Start
document.addEventListener('DOMContentLoaded', () => App.init());
