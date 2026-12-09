"""
Tool registry: the single source of truth for which tools exist, how they are
grouped, and which data connections each one needs. The navbar dropdowns and
the dashboard sections both render from build_nav_groups().

To add a tool, add an entry to get_tools(). To add a section, add it to
TOOL_GROUPS (and, for now, a matching filter button in templates/dashboard.html).
"""

from flask import url_for

# Data connections a tool can require. 'label' is what the user sees on badges.
PROVIDERS = {
    'ngi': {'label': 'NGI'},
    'entropic': {'label': 'Entropic'},
}

# NGI is the login, so every signed-in user has it. A tool is only badged for
# the connections beyond this one.
BASE_PROVIDER = 'ngi'

TOOL_GROUPS = [
    {'key': 'tools', 'label': 'Tools', 'sections': [
        {'key': 'spot', 'heading': 'Spot Prices'},
        {'key': 'forwards', 'heading': 'Forward Look'},
        {'key': 'lng', 'heading': 'LNG'},
    ]},
    {'key': 'charts', 'label': 'Chart Generators', 'sections': [
        {'key': 'auto', 'heading': 'Automated Charts'},
        {'key': 'custom', 'heading': 'Custom Charts'},
    ]},
]


def get_tools():
    """
    All dashboard tools, in display order. Requires a request context (url_for).

    'requires' lists the data connections a tool needs, by key in PROVIDERS:
    ['ngi'] for NGI data, ['entropic'] for Entropic data, both for a tool that
    combines them, [] for a tool that only works on data the user supplies.
    """
    return [
        {
            'name': 'Spot Prices',
            'description': 'View and chart daily natural gas prices, compare locations, analyze spreads, and explore seasonal patterns',
            'url': url_for('daily_prices.daily_prices_page'),
            'icon': 'chart-line',
            'category': 'spot',
            'requires': ['ngi'],
            'image': 'spot-prices.png'
        },
        {
            'name': 'Spot Spreads Dashboard',
            'description': 'Monitor multiple price spreads simultaneously with customizable timeframes and quick comparison tools',
            'url': url_for('spread_dashboard.spread_dashboard_page'),
            'icon': 'dashboard',
            'category': 'spot',
            'requires': ['ngi'],
            'image': 'spot-spreads-dashboard.png'
        },
        {
            'name': 'Forward Prices',
            'description': 'View and analyze forward price curves, compare locations, and track contract evolution',
            'url': url_for('forward_prices.forward_prices_page'),
            'icon': 'layer-group',
            'category': 'forwards',
            'requires': ['ngi'],
            'image': 'forward-prices.png'
        },
        {
            'name': 'Fixed Forward Spreads Dashboard',
            'description': 'Track fixed forward price spreads (prompt month) over time with customizable timeframes and location comparisons',
            'url': url_for('forward_spread_dashboard.forward_spread_dashboard_page'),
            'icon': 'dashboard',
            'category': 'forwards',
            'requires': ['ngi'],
            'image': 'fixed-forward-spreads-dashboard.png'
        },
        {
            'name': 'Forward Curve Spreads Dashboard',
            'description': 'View forward curve spreads across contract months with adjustable forward horizon (6M, 12M, 24M, 36M)',
            'url': url_for('forward_curve_spread_dashboard.forward_curve_spread_dashboard_page'),
            'icon': 'dashboard',
            'category': 'forwards',
            'requires': ['ngi'],
            'image': 'forward-curve-spreads-dashboard.png'
        },
        {
            'name': 'Forward Heatmap',
            'description': 'Compare forward curves between two dates with heatmap visualization of price changes',
            'url': url_for('forward_heatmap.forward_heatmap_page'),
            'icon': 'th',
            'category': 'forwards',
            'requires': ['ngi'],
            'image': 'forward-heatmap.png'
        },
        {
            'name': 'Strip Calculator',
            'description': 'Calculate seasonal strip prices (Winter/Summer averages) from forward curves over a date range',
            'url': url_for('strip_calculator.strip_calculator_page'),
            'icon': 'calculator',
            'category': 'forwards',
            'requires': ['ngi'],
            'image': 'strip-calculator.png'
        },
        {
            'name': 'Forward Table',
            'description': 'View all locations forward curves in a table format for a single trade date with copy functionality',
            'url': url_for('forward_table.forward_table_page'),
            'icon': 'table',
            'category': 'forwards',
            'requires': ['ngi'],
            'image': 'forward-table.png'
        },
        {
            'name': 'LNG Flows',
            'description': 'Track LNG import and export flows',
            'url': url_for('lng_flows.lng_flows_page'),
            'icon': 'ship',
            'category': 'lng',
            'requires': ['ngi'],
            'image': 'lng-flows.png'
        },
        {
            'name': 'LNG Netbacks',
            'description': 'Compare TTF and JPN/KOR netback prices vs Henry Hub with forward curves and time series analysis',
            'url': url_for('netbacks.netbacks_page'),
            'icon': 'calculator',
            'category': 'lng',
            'requires': ['ngi'],
            'image': 'lng-netbacks.png'
        },
        {
            'name': 'LNG Nominations Tracker',
            'description': 'First-cycle and latest-cycle feedgas nominations at US LNG export terminals, with every intraday revision',
            'url': url_for('lng_nominations.lng_nominations_page'),
            'icon': 'ship',
            'category': 'lng',
            'requires': ['entropic'],
            'image': 'lng-nominations.png'
        },
        {
            'name': 'Midday Charts',
            'description': 'Generate publication-ready midday alert charts for a single location',
            'url': url_for('quick_charts.midday_charts_page'),
            'icon': 'chart-line',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'midday-charts.png'
        },
        {
            'name': 'Midday Charts - Multi',
            'description': 'Compare multiple locations on publication-ready midday alert charts',
            'url': url_for('quick_charts.midday_charts_multi_page'),
            'icon': 'chart-line',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'midday-charts-multi.png'
        },
        {
            'name': 'Daily Spot Charts',
            'description': 'Generate publication-ready daily price charts for a single location',
            'url': url_for('quick_charts.daily_spot_charts_page'),
            'icon': 'chart-bar',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'daily-spot-charts.png'
        },
        {
            'name': 'Daily High/Low Charts',
            'description': 'Generate daily price range charts showing high, low, and average with legend',
            'url': url_for('quick_charts.daily_highlow_charts_page'),
            'icon': 'chart-bar',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'daily-highlow-charts.png'
        },
        {
            'name': 'Daily Spot Charts - Multi',
            'description': 'Compare multiple locations on publication-ready daily price charts',
            'url': url_for('quick_charts.daily_spot_charts_multi_page'),
            'icon': 'chart-bar',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'daily-spot-charts-multi.png'
        },
        {
            'name': 'Daily Spot Spread Chart',
            'description': 'Generate a publication-ready chart of the daily price spread between two locations',
            'url': url_for('quick_charts.daily_spot_spread_chart_page'),
            'icon': 'chart-bar',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'daily-spot-spread-chart.png'
        },
        {
            'name': 'Forward Curve - Multi Date Charts',
            'description': 'Generate publication-ready forward curve charts showing price evolution across trade dates',
            'url': url_for('quick_charts.forward_curve_charts_page'),
            'icon': 'chart-line',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'forward-curve-multi-date-charts.png'
        },
        {
            'name': 'Spot + Forward Charts',
            'description': 'Combine daily spot prices with forward curve on a single chart showing historical and future prices',
            'url': url_for('quick_charts.spot_forward_charts_page'),
            'icon': 'chart-line',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'spot-forward-charts.png'
        },
        {
            'name': 'Forward Curves - Multi Location',
            'description': 'Compare forward curves for multiple locations on a single trade date with publication-ready styling',
            'url': url_for('quick_charts.forward_charts_multi_page'),
            'icon': 'chart-line',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'forward-charts-multi.png'
        },
        {
            'name': 'Candlestick Chart',
            'description': 'Publication-ready candlestick chart of Nymex prompt-month futures overlaid with Henry Hub (and optional Chicago Citygate) daily spot range',
            'url': url_for('quick_charts.candlestick_chart_page'),
            'icon': 'chart-bar',
            'category': 'auto',
            'requires': ['ngi'],
            'image': 'candlestick-chart.png'
        },
        {
            'name': 'NGI Line Chart',
            'description': "Paste tabular data or upload a CSV (like from NGI's Daily Historical Data page)",
            'url': url_for('quick_charts.custom_data_chart_page'),
            'icon': 'chart-line',
            'category': 'custom',
            'requires': [],
            'image': 'custom-data-chart.png'
        },
        {
            'name': 'NGI Bar/Line Chart',
            'description': 'Stacked bars plus a line on a second axis, from pasted data or a CSV',
            'url': url_for('quick_charts.ngi_bar_line_chart_page'),
            'icon': 'chart-bar',
            'category': 'custom',
            'requires': [],
            'image': 'ngi-bar-line-chart.png'
        },
        {
            'name': 'Entropic Line Chart',
            'description': 'Paste tabular data or upload a CSV',
            'url': url_for('quick_charts.entropic_line_chart_page'),
            'icon': 'chart-line',
            'category': 'custom',
            'requires': [],
            'image': 'entropic-line-chart.png'
        },
        {
            'name': 'Entropic Bar/Line Chart',
            'description': 'Stacked bars plus a line on a second axis, from pasted data or a CSV',
            'url': url_for('quick_charts.entropic_bar_line_chart_page'),
            'icon': 'chart-bar',
            'category': 'custom',
            'requires': [],
            'image': 'entropic-bar-line-chart.png'
        }
    ]


def build_nav_groups(connected):
    """
    Group the tools for display and work out what each one needs.

    Args:
        connected: dict of provider key -> bool, the connections this session has

    Each tool gains:
        badges  - labels of the connections it needs beyond the NGI login
        missing - labels of needed connections this session lacks
        locked  - True if anything is missing
        href    - where its links should go: the tool itself, or the Connections
                  page (which sends the user on to the tool once connected)
    """
    tools = get_tools()
    for tool in tools:
        requires = tool.get('requires', [])
        tool['badges'] = [PROVIDERS[p]['label'] for p in requires if p != BASE_PROVIDER]
        tool['missing'] = [PROVIDERS[p]['label'] for p in requires if not connected.get(p)]
        tool['locked'] = bool(tool['missing'])
        tool['href'] = url_for('auth.connections', next=tool['url']) if tool['locked'] else tool['url']

    groups = []
    for group in TOOL_GROUPS:
        sections = [{
            'key': s['key'],
            'heading': s['heading'],
            'tools': [t for t in tools if t['category'] == s['key']],
        } for s in group['sections']]
        groups.append({'key': group['key'], 'label': group['label'], 'sections': sections})
    return groups
