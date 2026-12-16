/**
 * Daily High/Low Charts - Publication-ready NGI single-location daily price charts
 * Shows High, Low, and Average lines with legend at top
 * Generates charts at 750x400px, exports as 828x447px WebP
 */

const DailyHighLowCharts = {
    chart: null,
    currentLocationName: '',
    currentEndDate: '',
    lastApiResponse: null, // Cached so option changes can re-render without refetching

    // Color palette for High, Low, Average (shades of blue)
    colorPalette: {
        high: '#37b4ee',    // Light Sky Blue for High
        low: '#6b9dc2',     // Medium Steel Blue for Low
        average: '#1d4063'  // Dark Navy Blue for Average
    },

    // Location data
    locations: {
        'Favorites': [
            { name: 'National Avg.', value: 'USAVG' },
            { name: 'Henry Hub', value: 'SLAHH' },
            { name: 'Waha', value: 'WTXWAHA' },
            { name: 'Houston Ship Channel', value: 'ETXHSHIP' },
            { name: 'Katy', value: 'ETXKATY' },
            { name: 'Chicago Citygate', value: 'MCWCCITY' },
            { name: 'Algonquin Citygate', value: 'NEAALGCG' },
            { name: 'Cheyenne Hub', value: 'RMTCHEY' },
            { name: 'SoCal Citygate', value: 'CALSCG' },
            { name: 'NOVA/AECO C', value: 'CDNNOVA' }
        ],
        'South Texas': [
            { name: 'Agua Dulce', value: 'STXAGUAD' },
            { name: 'Florida Gas Zone 1', value: 'STXFGTZ1' },
            { name: 'NGPL S. TX', value: 'STXNGPL' },
            { name: 'Tennessee Zone 0 South', value: 'STXTENN' },
            { name: 'Texas Eastern S. TX', value: 'STXTETCO' },
            { name: 'Transco Zone 1', value: 'STXST30' },
            { name: 'Tres Palacios', value: 'STX3PAL' },
            { name: 'Tres Palacios - Injection', value: 'STX3PALINJ' },
            { name: 'Tres Palacios - Withdrawal', value: 'STX3PALWD' },
            { name: 'S. TX Regional Avg.', value: 'STXRAVG' }
        ],
        'East Texas': [
            { name: 'Atmos Zone 3', value: 'ETXATMOSZ3' },
            { name: 'Carthage', value: 'ETXCARTH' },
            { name: 'Golden Triangle Storage', value: 'ETXGLDTRI' },
            { name: 'Gulf South Pool 16', value: 'ETXGS16P' },
            { name: 'Houston Ship Channel', value: 'ETXHSHIP' },
            { name: 'Katy', value: 'ETXKATY' },
            { name: 'Moss Bluff', value: 'ETXMBSF' },
            { name: 'NGPL TexOk', value: 'ETXNGPL' },
            { name: 'Tennessee Zone 0 North', value: 'ETXTENN' },
            { name: 'Texas Eastern E. TX', value: 'ETXTETCO' },
            { name: 'Tolar Hub', value: 'OTHTOLAR' },
            { name: 'Transco Zone 2', value: 'ETXST45' },
            { name: 'Transco Zone 2 non-St. 45', value: 'ETXNONST45' },
            { name: 'Transco Zone 2 St. 45', value: 'ETXST45ONLY' },
            { name: 'E. TX Regional Avg.', value: 'ETXRAVG' }
        ],
        'West Texas': [
            { name: 'El Paso - Keystone & Waha Pools', value: 'WTXEPKPWP' },
            { name: 'El Paso Permian', value: 'WTXEPP' },
            { name: 'El Paso - Keystone Pool', value: 'WTXEPKEY' },
            { name: 'El Paso - Plains Pool', value: 'WTXEPPL' },
            { name: 'El Paso - Waha Pool', value: 'WTXEPWAHA' },
            { name: 'Oneok WesTex', value: 'WTXONEOK' },
            { name: 'Transwestern', value: 'WTXTW' },
            { name: 'Transwestern - Central', value: 'WTXTWCENT' },
            { name: 'Transwestern - W. TX', value: 'WTXTWOTH' },
            { name: 'Waha', value: 'WTXWAHA' },
            { name: 'W. TX/SE NM Regional Avg.', value: 'WTXRAVG' }
        ],
        'Midwest': [
            { name: 'Alliance', value: 'MCWALL' },
            { name: 'ANR ML7', value: 'MCWML7' },
            { name: 'Chicago Citygate', value: 'MCWCCITY' },
            { name: 'Chicago - Nicor Gas', value: 'MCWCCNICOR' },
            { name: 'Chicago - NIPSCO', value: 'MCWCCNIPS' },
            { name: 'Chicago - North Shore', value: 'MCWCCNSHOR' },
            { name: 'Chicago - Peoples', value: 'MCWCCPEOP' },
            { name: 'Consumers Energy', value: 'MCWCONS' },
            { name: 'Dawn', value: 'MCWDAWN' },
            { name: 'Defiance', value: 'MCWDEFIANCE' },
            { name: 'Rover-ANR', value: 'MCWROVANR' },
            { name: 'Rover-Panhandle', value: 'MCWROVPEPL' },
            { name: 'Emerson', value: 'MCWEMER' },
            { name: 'Joliet', value: 'MCWJOL' },
            { name: 'Lebanon', value: 'NEALEB' },
            { name: 'Michigan Consolidated', value: 'MCWMCON' },
            { name: 'NGPL Amarillo Mainline', value: 'MCWNGPLAM' },
            { name: 'NGPL Iowa-Illinois', value: 'MCWNGPLIOI' },
            { name: 'NGPL MidAmerican', value: 'MCWNGPLMIDAM' },
            { name: 'Parkway/Union', value: 'MCWPARKWAY' },
            { name: 'REX Zone 3 Delivered', value: 'OTHREXZN3DEL' },
            { name: 'REX into ANR - Shelby', value: 'MCWREXANR' },
            { name: 'REX into MGT - Edgar', value: 'MCWREXMGT' },
            { name: 'REX into NGPL - Moultrie', value: 'MCWREXNGPL' },
            { name: 'Midwest Regional Avg.', value: 'MWERAVG' }
        ],
        'Midcontinent': [
            { name: 'ANR SW', value: 'MCWANR' },
            { name: 'El Paso Anadarko', value: 'MCWEPANDKO' },
            { name: 'Enable East', value: 'MCWNORE' },
            { name: 'NGPL Midcontinent', value: 'MCWNGPL' },
            { name: 'Northern Natural Demarc', value: 'MCWDMARK' },
            { name: 'OGT', value: 'MCWONG' },
            { name: 'Panhandle Eastern', value: 'MCWPEPL' },
            { name: 'Southern Star', value: 'MCWWILL' },
            { name: 'Ventura', value: 'OTHVENTURA' },
            { name: 'Northern Border Ventura', value: 'MCWNBVENT' },
            { name: 'Northern Natural Ventura', value: 'MCWVENT' },
            { name: 'Midcontinent Regional Avg.', value: 'MCTRAVG' }
        ],
        'North Louisiana': [
            { name: 'Enable South', value: 'NLACPTS' },
            { name: 'Perryville', value: 'NLAPERRY' },
            { name: 'Texas Eastern, M1, 24', value: 'ALATETM124' },
            { name: 'Texas Gas Zone 1', value: 'ETXTGT' },
            { name: 'Trunkline Zone 1A', value: 'OTHTRNK1A' },
            { name: 'N. LA Regional Avg.', value: 'NLARAVG' }
        ],
        'South Louisiana': [
            { name: 'ANR SE', value: 'SLAANRSE' },
            { name: 'Bobcat Storage', value: 'STGBOBCAT' },
            { name: 'Columbia Gulf Mainline', value: 'SLACGMAIN' },
            { name: 'Columbia Gulf onshore', value: 'SLACGO' },
            { name: 'Egan Hub', value: 'STGEGAN' },
            { name: 'Florida Gas Zone 2', value: 'SLAFGTZ2' },
            { name: 'Henry Hub', value: 'SLAHH' },
            { name: 'Pine Prairie', value: 'SLAPPSF' },
            { name: 'Southern Natural', value: 'SLASONAT' },
            { name: 'Tennessee Line 500', value: 'SLAT500' },
            { name: 'Tennessee Line 800', value: 'SLAT800' },
            { name: 'Texas Eastern E. LA', value: 'SLATETCOE' },
            { name: 'Texas Eastern W. LA', value: 'SLATETCOW' },
            { name: 'Transco Zone 3', value: 'SLATRANZ3' },
            { name: 'Transco Zone 3 non-St. 65', value: 'SLANONST65' },
            { name: 'Transco Zone 3 St. 65', value: 'SLAST65' },
            { name: 'Trunkline E. LA', value: 'SLATRNKE' },
            { name: 'Trunkline W. LA', value: 'SLATRNKW' },
            { name: 'S. LA Regional Avg.', value: 'SLARAVG' }
        ],
        'Southeast': [
            { name: 'Cove Point', value: 'NEACOVE' },
            { name: 'FGT Citygate', value: 'FLAFGT' },
            { name: 'Florida Gas Zone 3', value: 'SLAFGTZ3' },
            { name: 'Southern Pines', value: 'ALASPSF' },
            { name: 'Tenn Zone 1 100L', value: 'ALATENN1L100' },
            { name: 'Tenn Zone 1 non-St. 87', value: 'SETENN1OTH' },
            { name: 'Tenn Zone 1 St. 87', value: 'SETENN1ST87' },
            { name: 'Texas Eastern M-1, 30', value: 'ALATETM1' },
            { name: 'Transco Zone 4', value: 'ALAST85' },
            { name: 'Transco Zone 5', value: 'NEATRANZ5' },
            { name: 'Transco Zone 5 North', value: 'NEATZ5WGL' },
            { name: 'Transco Zone 5 South', value: 'NEATZ5NWGL' },
            { name: 'Transco Zone 5 St. 165', value: 'SEST165' },
            { name: 'Southeast Regional Avg.', value: 'SEREGAVG' }
        ],
        'Appalachia': [
            { name: 'Columbia Gas', value: 'NEATCO' },
            { name: 'Eastern Gas North', value: 'NEACNGNP' },
            { name: 'Eastern Gas South', value: 'NEACNG' },
            { name: 'Millennium East Pool', value: 'NEAMILL' },
            { name: 'Tenn Zone 4 200L', value: 'NEATENN4L200' },
            { name: 'Tennessee Zn 4 313 Pool', value: 'NEATENN4313P' },
            { name: 'Tennessee Zn 4 Marcellus', value: 'NEATENN4MAR' },
            { name: 'Texas Eastern M-2, 30 Receipt', value: 'NEATETM2REC' },
            { name: 'Texas Eastern M-3, Delivery', value: 'NEATETM3DEL' },
            { name: 'Transco-Leidy Line', value: 'NEALEIDYT' },
            { name: 'Appalachia Regional Avg.', value: 'APPREGAVG' }
        ],
        'Northeast': [
            { name: 'Algonquin Citygate', value: 'NEAALGCG' },
            { name: 'Algonquin Citygate (non-G)', value: 'NEALGNG' },
            { name: 'Algonquin Receipts', value: 'NEAALGIN' },
            { name: 'Dracut', value: 'NEADRACUT' },
            { name: 'Iroquois Zone 1', value: 'NEAIROZ1' },
            { name: 'Iroquois Zone 2', value: 'NEAIRO' },
            { name: 'Iroquois, Waddington', value: 'NEAIROWAD' },
            { name: 'Maritimes & Northeast', value: 'NEAMNP' },
            { name: 'Niagara', value: 'MCWNIAGR' },
            { name: 'PNGTS', value: 'NEAPNGTS' },
            { name: 'E Hereford/Pittsburg', value: 'NEAEHPITT' },
            { name: 'PNGTS Non-Border', value: 'NEAPNGTSNBDR' },
            { name: 'Tenn Zone 5 200L', value: 'NEATENN5L200' },
            { name: 'Tenn Zone 5 200L East', value: 'NEATENNZ5E' },
            { name: 'Tenn Zone 5 200L West', value: 'NEATENNZ5W' },
            { name: 'Tenn Zone 6 200L', value: 'NEATENN6L200' },
            { name: 'Tenn Zone 6 200L North', value: 'NEATENNZ6N' },
            { name: 'Tenn Zone 6 200L South', value: 'NEATENNZ6S' },
            { name: 'Transco Zone 6 non-NY', value: 'NEATZ6NNY' },
            { name: 'Transco Zone 6 NY', value: 'NEATZ6NY' },
            { name: 'Northeast Regional Avg.', value: 'NEARAVG' }
        ],
        'Rockies': [
            { name: 'Cheyenne Hub', value: 'RMTCHEY' },
            { name: 'Cheyenne Hub - Other', value: 'RMTCHEYOTH' },
            { name: 'REX Cheyenne Compression Pool', value: 'RMTREXPL' },
            { name: 'CIG', value: 'RMTCIG' },
            { name: 'CIG DJ Basin', value: 'RMTCIGDJ' },
            { name: 'El Paso Bondad', value: 'RMTEPBON' },
            { name: 'El Paso San Juan', value: 'RMTEPSJ' },
            { name: 'Kingsgate', value: 'RMTKING' },
            { name: 'KRGT Rec Pool', value: 'RMTKR' },
            { name: 'MountainWest', value: 'RMTQUEST' },
            { name: 'Northwest S. of Green River', value: 'RMTNWSGR' },
            { name: 'Northwest Sumas', value: 'RMTSUMAS' },
            { name: 'Northwest Wyoming Pool', value: 'RMTNWW' },
            { name: 'Opal', value: 'RMTOPAL' },
            { name: 'Ruby - Receipts', value: 'RMTRUBYR' },
            { name: 'Stanfield', value: 'RMTSTAN' },
            { name: 'Transwestern San Juan', value: 'RMTTWSJ' },
            { name: 'White River Hub', value: 'RMTWHITERVR' },
            { name: 'Rocky Mtns. Regional Avg.', value: 'RMTRAVG' }
        ],
        'Arizona/Nevada': [
            { name: 'El Paso S. Mainline/N. Baja', value: 'ARNBAJAN' },
            { name: 'KRGT Del Pool', value: 'ARNKERNDEL' }
        ],
        'California': [
            { name: 'Malin', value: 'CALM400' },
            { name: 'PG&E Citygate', value: 'CALPGCG' },
            { name: 'SoCal Citygate', value: 'CALSCG' },
            { name: 'Southern Border, PG&E', value: 'CALSPGE' },
            { name: 'SoCal Border Avg.', value: 'CALSAVG' },
            { name: 'SoCal Border - Blythe', value: 'CALSAVGBLY' },
            { name: 'SoCal Border - Ehrenberg', value: 'CALSAVGEH' },
            { name: 'SoCal Border - Kern River Station', value: 'CALSAVGKRS' },
            { name: 'SoCal Border - Kramer', value: 'CALSAVGKR' },
            { name: 'SoCal Border - Needles', value: 'CALSAVGNE' },
            { name: 'SoCal Border - Topock', value: 'CALSAVGTPK' },
            { name: 'SoCal Border - Wheeler Ridge', value: 'CALSAVGWR' },
            { name: 'California Regional Avg.', value: 'CALRAVG' }
        ],
        'Canada': [
            { name: 'Alliance (APC) - ATP', value: 'CDNCREC' },
            { name: 'Empress', value: 'CDNEMP' },
            { name: 'NOVA/AECO C', value: 'CDNNOVA' },
            { name: 'Westcoast Station 2', value: 'CDNWST2' }
        ]
    },

    init: function() {
        this.setupDropdowns();
        this.bindEvents();
        this.setupLogToggle();
        this.log('Daily High/Low Charts system initialized.');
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

    setupDropdowns: function() {
        const regionSelect = document.getElementById('regionSelect');
        const locationSelect = document.getElementById('locationSelect');

        // Populate regions
        Object.keys(this.locations).forEach(region => {
            const option = document.createElement('option');
            option.value = region;
            option.textContent = region;
            regionSelect.appendChild(option);
        });

        // Set default to Favorites
        regionSelect.value = 'Favorites';
        this.updateLocations();
    },

    updateLocations: function() {
        const regionSelect = document.getElementById('regionSelect');
        const locationSelect = document.getElementById('locationSelect');
        const region = regionSelect.value;

        locationSelect.innerHTML = '';

        const locs = this.locations[region] || [];
        locs.forEach(loc => {
            const option = document.createElement('option');
            option.value = loc.value;
            option.textContent = loc.name;
            locationSelect.appendChild(option);
        });
    },

    bindEvents: function() {
        document.getElementById('regionSelect').addEventListener('change', () => this.updateLocations());
        document.getElementById('generateBtn').addEventListener('click', () => this.handleGenerate(false));
        document.getElementById('downloadBtn').addEventListener('click', () => this.downloadChart());
        DailyChartOptions.bind({
            rerender: () => { if (this.lastApiResponse) this.renderChart(this.lastApiResponse); },
            refetch: () => this.handleGenerate(true)
        });
    },

    handleGenerate: async function(preserveCustomizations = false) {
        try {
            const location = document.getElementById('locationSelect').value;
            this.currentLocationName = document.querySelector('#locationSelect option:checked').textContent;

            const startDate = document.getElementById('startDate').value;
            const endDate = document.getElementById('endDate').value;

            // Validate dates only if both are provided (for updates)
            if (startDate && endDate && startDate > endDate) {
                alert('Start date must be before end date.');
                return;
            }

            // Build URL with optional date params - use daily-highlow type
            let url = `/api/quick-charts?type=daily-highlow&location=${location}`;
            if (startDate && endDate) {
                url += `&start_date=${startDate}&end_date=${endDate}`;
                this.log(`Fetching high/low chart for ${this.currentLocationName} from ${startDate} to ${endDate}...`);
            } else {
                this.log(`Fetching high/low chart for ${this.currentLocationName} (last 12 months)...`);
            }

            const response = await fetch(url);
            const data = await response.json();

            // Check for session expiration
            if (response.status === 401 || data.auth_required) {
                this.log('Session expired. Redirecting to login...', 'error');
                window.location.href = '/auth';
                return;
            }

            if (!response.ok) {
                throw new Error(data.error || `Failed to fetch data: ${response.status}`);
            }

            this.log(`Received ${data.dates.length} data points with high/low/average.`);

            this.lastApiResponse = data;
            // "Generate Chart" starts from the defaults; "Update" keeps the edits
            if (!preserveCustomizations) DailyChartOptions.reset();
            DailyChartOptions.setup({
                title: ChartTitleFit.choose(`NGI's ${data.location_name} Daily Gas Price`, [
                    [`NGI's ${data.location_name}`, 'Daily Gas Price']
                ], 'Arial'),
                source: "NGI's Daily Gas Price Index",
                legendNames: ['High', 'Low', 'Average']
            });
            this.renderChart(data);
            this.log(`Chart rendered: <strong>750x400px</strong> display (aspect ratio 15:8) - Exports as <strong>828x447px WebP</strong>`);

            // Show download button and date range section
            document.getElementById('downloadBtn').classList.remove('hidden');

            // Update date inputs to show actual data range
            if (data.dates && data.dates.length > 0) {
                document.getElementById('startDate').value = data.dates[0];
                document.getElementById('endDate').value = data.dates[data.dates.length - 1];
                this.currentEndDate = data.dates[data.dates.length - 1];
            }
        } catch (error) {
            console.error('Error fetching chart data:', error);
            this.log(`<span class="text-red-400">Error: ${error.message}</span>`);
            alert('Failed to load chart data. Please try again.');
        }
    },

    renderChart: function(data) {
        const chartDom = document.getElementById('chart');

        // Dispose of existing chart instance to prevent conflicts
        if (this.chart) {
            this.chart.dispose();
        }

        // Create fresh chart instance
        this.chart = echarts.init(chartDom);

        // "Trim start for exact intervals" drops leading dates, so it is
        // applied before anything is measured.
        const trimFrom = DailyChartOptions.trimFrom(data.dates);
        const dates = data.dates.slice(trimFrom);
        const highs = data.highs.slice(trimFrom);
        const lows = data.lows.slice(trimFrom);
        const averages = data.averages.slice(trimFrom);

        // Calculate Y-axis bounds from all series
        const allPrices = [...highs, ...lows, ...averages].filter(p => !isNaN(p) && p !== null);
        const minPrice = Math.min(...allPrices);
        const maxPrice = Math.max(...allPrices);

        // Axis range and interval, with any overrides from the options panel
        const yBounds = DailyChartOptions.yBounds(minPrice, maxPrice, (lo, hi) => this.calculateYAxisInterval(lo, hi));
        const interval = yBounds.interval;
        const adjustedMinPrice = yBounds.min;
        const adjustedMaxPrice = yBounds.max;

        // Title, note and x-axis labels come from the options panel.
        // A two-line title pushes the divider and plot down a little.
        const titleText = DailyChartOptions.titleText();
        const isTwoLine = titleText.includes('\n');
        const dividerTop = isTwoLine ? 73 : 63;
        const noteText = DailyChartOptions.noteText();
        const xOpts = DailyChartOptions.xAxis(dates);
        const trimMsg = DailyChartOptions.trimMessage(trimFrom, dates);
        if (trimMsg) this.log(trimMsg);
        // The legend and plot follow the title; the slider is an offset from
        // the default gap, clamped so the plot can't ride up into the legend.
        const legendTop = isTwoLine ? '80' : '70';
        const defaultTop = isTwoLine ? 31 : 28;
        const gridTop = Math.max(defaultTop - 6, defaultTop + DailyChartOptions.legendPadding()) + '%';

        // Reformat dates to DD-Mon-YYYY
        const reformattedDates = dates.map(dateStr => {
            const [year, month, day] = dateStr.split('-');
            const monthMap = {
                '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
                '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec'
            };
            return `${day}-${monthMap[month]}-${year}`;
        });

        // Build the three series
        const series = [
            {
                name: DailyChartOptions.legendLabel('High'),
                type: 'line',
                data: highs.map(value => isNaN(value) || value === null ? null : value),
                color: this.colorPalette.high,
                itemStyle: { color: this.colorPalette.high },
                lineStyle: { color: this.colorPalette.high, width: 2, type: 'dotted' },
                symbol: 'none',
                connectNulls: false
            },
            {
                name: DailyChartOptions.legendLabel('Low'),
                type: 'line',
                data: lows.map(value => isNaN(value) || value === null ? null : value),
                color: this.colorPalette.low,
                itemStyle: { color: this.colorPalette.low },
                lineStyle: { color: this.colorPalette.low, width: 2, type: 'dotted' },
                symbol: 'none',
                connectNulls: false
            },
            {
                name: DailyChartOptions.legendLabel('Average'),
                type: 'line',
                data: averages.map(value => isNaN(value) || value === null ? null : value),
                color: this.colorPalette.average,
                itemStyle: { color: this.colorPalette.average },
                lineStyle: { color: this.colorPalette.average, width: 3 },
                symbol: 'none',
                connectNulls: false
            }
        ];

        const option = {
            color: [this.colorPalette.high, this.colorPalette.low, this.colorPalette.average],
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
                    ...(isTwoLine ? { lineHeight: 24 } : {})
                }
            }],
            legend: {
                top: legendTop,
                left: 'center',
                textStyle: {
                    fontFamily: 'Arial',
                    fontSize: 12,
                    color: '#000'
                },
                itemWidth: 25,
                itemHeight: 3,
                data: [
                    { name: DailyChartOptions.legendLabel('High'), icon: 'path://M0,5L4,5L4,7L0,7Z M8,5L12,5L12,7L8,7Z M16,5L20,5L20,7L16,7Z M24,5L28,5L28,7L24,7Z' },
                    { name: DailyChartOptions.legendLabel('Low'), icon: 'path://M0,5L4,5L4,7L0,7Z M8,5L12,5L12,7L8,7Z M16,5L20,5L20,7L16,7Z M24,5L28,5L28,7L24,7Z' },
                    { name: DailyChartOptions.legendLabel('Average'), icon: 'path://M0,5L25,5L25,7L0,7Z' }
                ]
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
                // Optional note line above the source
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
                        text: `{bold|Source:} ${DailyChartOptions.sourceText()}`,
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
                        text: DailyChartOptions.yLabel(),
                        font: '750 12px Arial',
                        fill: '#000'
                    }
                }
            ],
            tooltip: {
                trigger: 'axis',
                axisPointer: {
                    type: 'cross'
                },
                formatter: function(params) {
                    let result = `<strong>${params[0].axisValue}</strong><br/>`;
                    params.forEach(param => {
                        if (param.value !== null && param.value !== undefined) {
                            result += `<span style="color:${param.color}">\u25CF</span> ${param.seriesName}: $${param.value.toFixed(3)}<br/>`;
                        }
                    });
                    return result;
                }
            },
            grid: {
                // Prices of $10 and up get a little more room between the
                // unit label and the wider tick labels
                left: (Math.max(Math.abs(adjustedMinPrice), Math.abs(adjustedMaxPrice)) >= 10 ? 6.5 : 5.5) + '%',
                right: '4%',
                top: gridTop,
                bottom: DailyChartOptions.gridBottom(8, xOpts.horizontal),
                containLabel: true
            },
            xAxis: {
                type: 'category',
                boundaryGap: false,
                data: reformattedDates,
                axisLabel: {
                    ...xOpts.axisLabel,
                    fontWeight: 510,
                    color: 'black'
                },
                axisLine: {
                    lineStyle: {
                        color: '#D3D3D3'
                    }
                },
                axisTick: xOpts.axisTick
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
                    formatter: function(value) {
                        if (value < 0) {
                            return `{red|$${value.toFixed(3)}}`;
                        } else {
                            return `$${value.toFixed(3)}`;
                        }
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
                            fontSize: 13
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
        return 0.5;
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

                const sanitizedName = this.currentLocationName.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, ' ').trim();
                const dateStr = this.currentEndDate.replace(/-/g, '');
                const filename = `${sanitizedName} Daily Gas Price ${dateStr}.webp`;

                link.download = filename;
                link.href = url;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);

                this.log(`Chart downloaded as <strong>${filename}</strong> (828x447px WebP)`);
            }, 'image/webp');
        };

        img.src = fullChartBase64;
    }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => DailyHighLowCharts.init());
