/**
 * Forward Spread Chart - Publication-ready NGI forward price spread chart
 * Line chart of (Location 1 - Location 2) for one contract month over trade
 * dates, at 750x400px, exports as 828x447px WebP. More contract months can be
 * added; the chart then has one line per contract and a legend.
 * Cloned from daily_spot_spread_chart.js; the data comes from
 * /api/forward-spreads (mode=by_contract), which does the fetching and math.
 */

const ForwardSpreadChart = {
    chart: null,
    currentLocation1Name: '',
    currentLocation2Name: '',
    lastApiResponse: null,
    customTitle: null,         // { line1, line2 } or null for auto
    customSourceText: null,    // source line text, or null for default (there is always a source line)
    customNoteText: '',        // optional note line above the source; blank = no note

    DEFAULT_SOURCE_TEXT: "NGI's Forward Look",
    currentContractLabel: '',
    TITLE_FONT: 'sans-serif',  // what the chart title is drawn in (ECharts default)
    extraContracts: [],        // [{value, label, color, style}] added to the main contract month
    customLegendLabels: {},    // contract value -> legend text typed by the user
    MAX_EXTRA_CONTRACTS: 5,
    EXTRA_COLORS: ['#37b4ee', '#fabc28', '#dc3545', '#28a745', '#6f42c1'],
    // Legend marks drawn as the line itself (same shapes as the forward curve charts)
    legendIcons: {
        solid:  'path://M0,5L40,5L40,7L0,7Z',
        dashed: 'path://M0,5L10,5L10,7L0,7Z M15,5L25,5L25,7L15,7Z M30,5L40,5L40,7L30,7Z',
        dotted: 'path://M0,5L4,5L4,7L0,7Z M8,5L12,5L12,7L8,7Z M16,5L20,5L20,7L16,7Z M24,5L28,5L28,7L24,7Z M32,5L36,5L36,7L32,7Z'
    },
    regions: [],            // [{region, locations: [{code, name}]}] from the server
    contracts: [],          // [{value, label}] contract months currently quoted
    latestTradeDate: null,

    init: async function() {
        this.bindEvents();
        this.setupLogToggle();
        await this.loadSetup();
        this.setupDropdowns();
        this.setupContractMonths();
        this.log('Forward Spread Chart system initialized.');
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

    setupContractMonths: function() {
        const select = document.getElementById('contractMonthSelect');
        select.innerHTML = '';
        this.contracts.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.value;
            opt.textContent = c.label;
            select.appendChild(opt);
        });
        // First contract quoted is the prompt month
        if (select.options.length) select.selectedIndex = 0;

        // The picker for extra contract months starts on the next one out
        const extra = document.getElementById('extraContractSelect');
        extra.innerHTML = select.innerHTML;
        if (extra.options.length > 1) extra.selectedIndex = 1;
    },

    addContract: function() {
        const select = document.getElementById('extraContractSelect');
        const value = select.value;
        if (!value) return;
        if (value === document.getElementById('contractMonthSelect').value
            || this.extraContracts.some(c => c.value === value)) {
            alert('That contract month is already on the chart.');
            return;
        }
        if (this.extraContracts.length >= this.MAX_EXTRA_CONTRACTS) {
            alert(`You can add up to ${this.MAX_EXTRA_CONTRACTS} more contract months.`);
            return;
        }
        const used = this.extraContracts.map(c => c.color);
        const color = this.EXTRA_COLORS.find(c => !used.includes(c)) || this.EXTRA_COLORS[0];
        this.extraContracts.push({ value, label: select.selectedOptions[0].textContent, color, style: 'solid' });
        // Step the picker on, ready for the next one
        if (select.selectedIndex < select.options.length - 1) select.selectedIndex += 1;
        this.renderExtraContracts();
    },

    renderExtraContracts: function() {
        const container = document.getElementById('extraContractsList');
        Array.from(container.querySelectorAll('.contract-item')).forEach(el => el.remove());
        document.getElementById('noExtraContractsMsg').classList.toggle('hidden', this.extraContracts.length > 0);
        const redraw = () => { if (this.lastApiResponse) this.renderChart(this.lastApiResponse); };

        this.extraContracts.forEach(c => {
            const row = document.createElement('div');
            row.className = 'contract-item flex items-center gap-1.5 bg-white p-1.5 border border-gray-300 text-sm mb-1';

            const color = document.createElement('input');
            color.type = 'color';
            color.value = c.color;
            color.title = 'Line color';
            color.className = 'w-6 h-6 p-0 border border-gray-300 bg-white cursor-pointer';
            color.addEventListener('input', (e) => { c.color = e.target.value; redraw(); });

            const label = document.createElement('span');
            label.className = 'flex-1 text-xs';
            label.textContent = c.label;

            const style = document.createElement('select');
            style.className = 'px-1 py-0.5 border border-gray-300 text-xs bg-white';
            [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']].forEach(([v, t]) => {
                const opt = document.createElement('option');
                opt.value = v;
                opt.textContent = t;
                style.appendChild(opt);
            });
            style.value = c.style;
            style.addEventListener('change', (e) => { c.style = e.target.value; redraw(); });

            const remove = document.createElement('button');
            remove.className = 'px-1.5 text-gray-500 hover:text-red-600 font-bold';
            remove.textContent = '\u00d7';
            remove.title = 'Remove (press Generate Chart to redraw)';
            remove.addEventListener('click', () => {
                this.extraContracts = this.extraContracts.filter(x => x !== c);
                this.renderExtraContracts();
            });

            row.append(color, label, style, remove);
            container.appendChild(row);
        });
    },

    // Color and line style for a charted contract month
    seriesStyle: function(contractValue, idx) {
        if (idx === 0) return { color: document.getElementById('primaryContractColor').value, style: 'solid' };
        const extra = this.extraContracts.find(c => c.value === contractValue);
        return extra
            ? { color: extra.color, style: extra.style }
            : { color: this.EXTRA_COLORS[(idx - 1) % this.EXTRA_COLORS.length], style: 'solid' };
    },

    legendLabel: function(s) {
        const custom = this.customLegendLabels[s.contract];
        return custom ? custom : s.label;
    },

    setupLegendEditor: function() {
        const series = this.lastApiResponse ? this.lastApiResponse.series : [];
        const container = document.getElementById('legendEditorContainer');
        container.innerHTML = '';
        document.getElementById('legendEditorSection').classList.toggle('hidden', series.length < 2);
        series.forEach(s => {
            const input = document.createElement('input');
            input.type = 'text';
            input.value = this.legendLabel(s);
            input.dataset.contract = s.contract;
            input.dataset.defaultLabel = s.label;
            input.className = 'px-1.5 py-0.5 border border-gray-300 text-xs bg-white w-48';
            input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.applyLegendLabels(); });
            container.appendChild(input);
        });
    },

    applyLegendLabels: function() {
        this.customLegendLabels = {};
        document.querySelectorAll('#legendEditorContainer input').forEach(input => {
            const text = input.value.trim();
            // A blank box goes back to the contract month
            if (!text) input.value = input.dataset.defaultLabel;
            else if (text !== input.dataset.defaultLabel) this.customLegendLabels[input.dataset.contract] = text;
        });
        if (this.lastApiResponse) this.renderChart(this.lastApiResponse);
        this.log('Legend updated.');
    },

    formatLocalDate: function(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    },



    bindEvents: function() {
        document.getElementById('regionSelect1').addEventListener('change', () => this.updateLocations(1));
        document.getElementById('regionSelect2').addEventListener('change', () => this.updateLocations(2));
        document.getElementById('generateBtn').addEventListener('click', () => this.handleGenerate());
        document.getElementById('downloadBtn').addEventListener('click', () => this.downloadChart());
        document.getElementById('updateChartBtn').addEventListener('click', () => this.handleGenerate());
        // X-axis label options and the x-axis padding slider (chart_x_axis.js)
        ChartXAxis.bind(() => { if (this.lastApiResponse) this.renderChart(this.lastApiResponse); });

        // Legend padding: live "N%" readout; double-click snaps back to 0
        const legendSlider = document.getElementById('legendPadding');
        const legendReadout = document.getElementById('legendPaddingValue');
        const legendChanged = () => {
            legendReadout.textContent = `${legendSlider.value}%`;
            if (this.lastApiResponse) this.renderChart(this.lastApiResponse);
        };
        legendSlider.addEventListener('input', legendChanged);
        legendSlider.addEventListener('dblclick', () => { legendSlider.value = '0'; legendChanged(); });
        document.getElementById('twoLineTitleCheckbox').addEventListener('change', (e) => {
            const line2 = document.getElementById('titleLine2');
            line2.classList.toggle('hidden', !e.target.checked);
            if (e.target.checked && !line2.value) {
                line2.focus();
            }
        });
        document.getElementById('applyTitleBtn').addEventListener('click', () => this.applyTitle());
        document.getElementById('addContractBtn').addEventListener('click', () => this.addContract());
        document.getElementById('applyLegendBtn').addEventListener('click', () => this.applyLegendLabels());
        document.getElementById('primaryContractColor').addEventListener('input', () => {
            if (this.lastApiResponse) this.renderChart(this.lastApiResponse);
        });
        document.getElementById('applySourceBtn').addEventListener('click', () => this.applySource());
        ['noteInput', 'sourceInput'].forEach(id => {
            document.getElementById(id).addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.applySource();
            });
        });
    },

    // One line when it clears the logo, otherwise the best two-line split
    // that does (measured in the title font, see chart_title_fit.js).
    getDefaultTitleParts: function() {
        const a = this.currentLocation1Name, b = this.currentLocation2Name;
        // With several contract months the legend names them, not the title
        if (this.lastApiResponse && this.lastApiResponse.series.length > 1) {
            return ChartTitleFit.choose(`NGI's ${a} to ${b} Forward Spread`, [
                [`NGI's ${a} to ${b}`, 'Forward Price Spread'],
                [`NGI's ${a} to`, `${b} Forward Spread`]
            ], this.TITLE_FONT);
        }
        const c = this.currentContractLabel;
        return ChartTitleFit.choose(`NGI's ${a} to ${b} ${c} Forward Spread`, [
            [`NGI's ${a} to ${b} Forward Spread`, `${c} Contract`],
            [`NGI's ${a} to ${b}`, `${c} Forward Spread`],
            [`NGI's ${a} to`, `${b} ${c} Forward Spread`]
        ], this.TITLE_FONT);
    },

    getDefaultTitle: function() {
        const t = this.getDefaultTitleParts();
        return t.line2 ? t.line1 + '\n' + t.line2 : t.line1;
    },

    getTitleText: function() {
        if (this.customTitle) {
            if (this.customTitle.line2) return this.customTitle.line1 + '\n' + this.customTitle.line2;
            return this.customTitle.line1;
        }
        return this.getDefaultTitle();
    },

    // The chart always carries a source line; a blank box means the default
    getSourceText: function() {
        return this.customSourceText || this.DEFAULT_SOURCE_TEXT;
    },

    // The note is optional and sits above the source line
    getNoteText: function() {
        return this.customNoteText || '';
    },

    setupTitleEditor: function() {
        const twoLineEl = document.getElementById('twoLineTitleCheckbox');
        const line1El = document.getElementById('titleLine1');
        const line2El = document.getElementById('titleLine2');
        if (this.customTitle) {
            line1El.value = this.customTitle.line1 || '';
            line2El.value = this.customTitle.line2 || '';
            twoLineEl.checked = !!this.customTitle.line2;
        } else {
            const t = this.getDefaultTitleParts();
            line1El.value = t.line1;
            line2El.value = t.line2;
            twoLineEl.checked = !!t.line2;
        }
        line2El.classList.toggle('hidden', !twoLineEl.checked);
    },

    setupSourceEditor: function() {
        document.getElementById('noteInput').value = this.getNoteText();
        document.getElementById('sourceInput').value = this.getSourceText();
    },

    applyTitle: function() {
        const twoLine = document.getElementById('twoLineTitleCheckbox').checked;
        const line1 = document.getElementById('titleLine1').value.trim();
        const line2 = twoLine ? document.getElementById('titleLine2').value.trim() : '';
        this.customTitle = { line1, line2 };
        if (this.lastApiResponse) this.renderChart(this.lastApiResponse);
        this.log('Title updated.');
    },

    applySource: function() {
        this.customNoteText = document.getElementById('noteInput').value.trim();
        this.customSourceText = document.getElementById('sourceInput').value.trim() || null;
        // A blank source goes back to the default rather than disappearing
        document.getElementById('sourceInput').value = this.getSourceText();
        if (this.lastApiResponse) this.renderChart(this.lastApiResponse);
        this.log('Note/Source updated.');
    },

    handleGenerate: async function() {
        try {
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

            this.currentLocation1Name = document.querySelector('#locationSelect1 option:checked').textContent;
            this.currentLocation2Name = document.querySelector('#locationSelect2 option:checked').textContent;

            const contractSelect = document.getElementById('contractMonthSelect');
            const contract = contractSelect.value;
            if (!contract) {
                alert('Please select a contract month.');
                return;
            }

            let startDate = document.getElementById('startDate').value;
            let endDate = document.getElementById('endDate').value;

            if (startDate && endDate && startDate > endDate) {
                alert('Start date must be before end date.');
                return;
            }

            // A new location pair or contract starts from the default range
            // (the 12 months up to the latest trade date); the Date range
            // boxes below the chart then narrow it.
            // Extra contract months, skipping one that matches the main pick
            const extras = this.extraContracts.filter(c => c.value !== contract);
            const contractValues = [contract, ...extras.map(c => c.value)];
            const selectionKey = [location1, location2, ...contractValues].join('|');
            if (selectionKey !== this.lastSelectionKey || !startDate || !endDate) {
                const end = this.latestTradeDate ? new Date(this.latestTradeDate + 'T00:00:00') : new Date();
                const start = new Date(end);
                start.setFullYear(start.getFullYear() - 1);
                startDate = this.formatLocalDate(start);
                endDate = this.formatLocalDate(end);
            }

            const params = new URLSearchParams({
                mode: 'by_contract', location1, location2,
                start_date: startDate, end_date: endDate
            });
            contractValues.forEach(c => params.append('contracts[]', c));
            const contractLabel = contractSelect.selectedOptions[0].textContent;
            const what = contractValues.length > 1 ? `${contractValues.length} contract months` : contractLabel;
            this.log(`Fetching ${this.currentLocation1Name} to ${this.currentLocation2Name} ${what} forward spread from ${startDate} to ${endDate}...`);

            const response = await fetch(`/api/forward-spreads?${params.toString()}`);
            const payload = await response.json();
            // The server sends one spread series per contract month; this
            // chart wants ISO trade dates plus the values per contract.
            const meta = payload.metadata || {};
            const data = {
                auth_required: payload.auth_required,
                error: payload.error,
                dates: payload.iso_dates || [],
                series: (payload.series || []).map((srs, i) => ({
                    contract: (meta.contracts || [])[i] || contractValues[i],
                    label: (meta.contract_months || [])[i] || srs.name,
                    values: srs.data
                })),
                location1_name: meta.location1_name,
                location2_name: meta.location2_name
            };

            if (response.status === 401 || data.auth_required) {
                this.log('Session expired. Redirecting to login...');
                window.location.href = '/auth';
                return;
            }

            if (!response.ok) {
                throw new Error(data.error || `Failed to fetch data: ${response.status}`);
            }

            if (!data.dates || data.dates.length === 0) {
                this.log(`<span class="text-red-400">No overlapping data between the two locations.</span>`);
                alert('No overlapping data found between the two locations for this date range.');
                return;
            }

            this.currentContractLabel = data.series[0].label || contractLabel;
            if (meta.warning) this.log(`<span class="text-yellow-300">${meta.warning}</span>`);
            const newSelection = selectionKey !== this.lastSelectionKey;
            this.lastSelectionKey = selectionKey;

            // Use API-resolved names if available; fall back to UI labels.
            if (data.location1_name) this.currentLocation1Name = data.location1_name;
            if (data.location2_name) this.currentLocation2Name = data.location2_name;

            this.log(`Received ${data.dates.length} spread data points.`);

            this.lastApiResponse = data;
            // A new location pair or contract starts over with the default
            // title, source and no note. Changing only the trade date range
            // keeps what was typed.
            if (newSelection) {
                this.customTitle = null;
                this.customSourceText = null;
                this.customNoteText = '';
                this.customLegendLabels = {};
            }
            this.renderChart(data);
            this.log(`Chart rendered: <strong>750×400px</strong> display (aspect ratio 15:8) • Exports as <strong>828×447px WebP</strong>`);

            document.getElementById('downloadBtn').classList.remove('hidden');
            document.getElementById('dateRangeSection').classList.remove('hidden');

            this.setupTitleEditor();
            this.setupSourceEditor();
            this.setupLegendEditor();

            if (data.dates && data.dates.length > 0) {
                document.getElementById('startDate').value = data.dates[0];
                document.getElementById('endDate').value = data.dates[data.dates.length - 1];
            }
        } catch (error) {
            console.error('Error fetching chart data:', error);
            this.log(`<span class="text-red-400">Error: ${error.message}</span>`);
            alert(error.message || 'Failed to load chart data. Please try again.');
        }
    },

    renderChart: function(data) {
        const chartDom = document.getElementById('chart');

        if (this.chart) {
            this.chart.dispose();
        }

        this.chart = echarts.init(chartDom);

        // X-axis label options. "Trim start for exact intervals" drops leading
        // trade dates, so it is applied before anything is measured.
        const toParts = (iso) => {
            const [y, m, d] = iso.split('-').map(Number);
            return { year: y, month: m, day: d };
        };
        const trimFrom = ChartXAxis.trimFrom(data.dates.map(toParts), 'daily');
        const seriesList = data.series.map(srs => ({ ...srs, values: srs.values.slice(trimFrom) }));
        const hasLegend = seriesList.length > 1;
        const limitedAverages = seriesList.flatMap(srs => srs.values);
        const limitedDates = data.dates.slice(trimFrom);
        const xAxisParts = ChartXAxis.build(limitedDates.map(toParts), 'daily', '-');

        const validPrices = limitedAverages.filter(price => !isNaN(price) && price !== null);
        const minPrice = Math.min(...validPrices);
        const maxPrice = Math.max(...validPrices);

        const yAxisInput = document.getElementById('yAxisInterval');
        const customInterval = yAxisInput && yAxisInput.value ? parseFloat(yAxisInput.value) : null;
        const interval = (customInterval && customInterval > 0) ? customInterval : this.calculateYAxisInterval(minPrice, maxPrice);
        const adjustedMinPrice = Math.floor(minPrice / interval) * interval;
        const adjustedMaxPrice = Math.ceil(maxPrice / interval) * interval;

        const reformattedDates = limitedDates.map(dateStr => {
            const [year, month, day] = dateStr.split('-');
            const monthMap = {
                '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
                '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec'
            };
            return `${day}-${monthMap[month]}-${year}`;
        });

        const trimMsg = ChartXAxis.trimMessage(trimFrom, reformattedDates[0]);
        if (trimMsg) this.log(trimMsg);

        const noteText = this.getNoteText();
        const titleText = this.getTitleText();
        const isTwoLine = titleText.includes('\n');
        const dividerTop = isTwoLine ? 73 : 63;
        // The legend (several contract months) takes a row under the divider
        // The slider is an offset from the default gap between legend and
        // plot (0 = default), clamped so the plot can't ride up into the legend.
        const legendPadding = parseFloat(document.getElementById('legendPadding').value) || 0;
        const legendTopPct = isTwoLine ? 31 : 28;
        const gridTop = hasLegend
            ? Math.max(legendTopPct - 5, legendTopPct + legendPadding) + '%'
            : (isTwoLine ? '26%' : '22%');

        const option = {
            toolbox: {
                show: false
            },
            textStyle: {
                fontFamily: 'Arial'
            },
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
                // Optional note line, above the source
                ...(noteText ? [{
                    type: 'text',
                    left: '3.5%',
                    bottom: '7%',
                    style: {
                        text: `{bold|Note:} ${noteText}`,
                        font: '12px Arial',
                        rich: {
                            bold: {
                                fontWeight: 'bold',
                                fontSize: 12,
                                fontFamily: 'Arial'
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
                        font: '14px Arial',
                        rich: {
                            bold: {
                                fontWeight: 'bold',
                                fontSize: 14,
                                fontFamily: 'Arial'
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
                        text: (document.getElementById('yAxisLabel') && document.getElementById('yAxisLabel').value.trim()) || '$US/MMBtu',
                        font: '750 12px Arial',
                        fill: '#000'
                    }
                }
            ],
            tooltip: {
                trigger: 'axis',
                axisPointer: {
                    type: 'cross'
                }
            },
            grid: {
                left: '5.5%',
                right: '4%',
                top: gridTop,
                // Level labels need less room than slanted ones
                // and a note line takes a row above the source
                bottom: Math.max(0, (xAxisParts.horizontal ? 6 : 8) + (noteText ? 4 : 0) + ChartXAxis.padding()) + '%',
                containLabel: true
            },
            xAxis: {
                type: 'category',
                boundaryGap: false,
                data: reformattedDates,
                axisLabel: { ...xAxisParts.axisLabel, fontWeight: 510, color: 'black' },
                axisLine: {
                    lineStyle: {
                        color: '#D3D3D3'
                    }
                },
                axisTick: xAxisParts.axisTick
            },
            yAxis: {
                type: 'value',
                min: adjustedMinPrice,
                max: adjustedMaxPrice,
                interval: interval,
                axisLine: {
                    show: false
                },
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
                        fontFamily: 'Arial',
                        fontSize: 14,
                        color: 'black'
                    },
                    rich: {
                        red: {
                            color: 'red',
                            fontFamily: 'Arial',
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
            legend: {
                show: hasLegend,
                top: isTwoLine ? 82 : 72,
                left: 'center',
                textStyle: {
                    fontFamily: 'Arial',
                    fontSize: 13,
                    fontWeight: 520,
                    color: '#000'
                },
                itemWidth: 28,
                itemHeight: 12,
                itemGap: 16,
                data: seriesList.map((srs, idx) => {
                    const look = this.seriesStyle(srs.contract, idx);
                    return {
                        name: this.legendLabel(srs),
                        icon: this.legendIcons[look.style] || this.legendIcons.solid,
                        itemStyle: { color: look.color }
                    };
                })
            },
            series: seriesList.map((srs, idx) => {
                const look = this.seriesStyle(srs.contract, idx);
                return {
                    name: hasLegend ? this.legendLabel(srs) : `${this.currentLocation1Name} - ${this.currentLocation2Name}`,
                    type: 'line',
                    data: srs.values.map(value => (value === null || value === undefined || isNaN(value)) ? null : value),
                    color: look.color,
                    itemStyle: { color: look.color },
                    lineStyle: {
                        color: look.color,
                        width: 3,
                        type: look.style
                    },
                    symbol: 'none',
                    // With several contracts the trade dates are pooled, so a
                    // date one contract lacks is bridged rather than broken
                    connectNulls: hasLegend
                };
            })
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

        const fullChartBase64 = this.chart.getDataURL({
            type: 'png',
            pixelRatio: 2,
            backgroundColor: '#fff'
        });

        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            const cropLeft = 20;
            const cropTop = 11;
            const cropWidth = 1500 - 20 - 19;
            const cropHeight = 800 - 11;

            const targetWidth = 828;
            const targetHeight = 447;
            const scaleX = targetWidth / cropWidth;
            const scaleY = targetHeight / cropHeight;
            const scale = Math.min(scaleX, scaleY);

            const scaledWidth = Math.round(cropWidth * scale);
            const scaledHeight = Math.round(cropHeight * scale);

            canvas.width = targetWidth;
            canvas.height = targetHeight;

            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, targetWidth, targetHeight);

            const offsetX = (targetWidth - scaledWidth) / 2;
            const offsetY = (targetHeight - scaledHeight) / 2;

            ctx.drawImage(
                img,
                cropLeft, cropTop, cropWidth, cropHeight,
                offsetX, offsetY, scaledWidth, scaledHeight
            );

            canvas.toBlob((blob) => {
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');

                const sanitize = (s) => s.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, ' ').trim();
                const contractPart = this.lastApiResponse.series.length > 1 ? '' : ` ${sanitize(this.currentContractLabel)}`;
                const filename = `${sanitize(this.currentLocation1Name)} to ${sanitize(this.currentLocation2Name)}${contractPart} Forward Spread.webp`;

                link.download = filename;
                link.href = url;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);

                this.log(`Chart downloaded as <strong>${filename}</strong> (828×447px WebP)`);
            }, 'image/webp');
        };

        img.src = fullChartBase64;
    }
};

document.addEventListener('DOMContentLoaded', () => ForwardSpreadChart.init());
