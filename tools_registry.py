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
        {'key': 'prices', 'heading': 'Spot & Forward Prices'},
        {'key': 'lng', 'heading': 'LNG'},
    ]},
    {'key': 'charts', 'label': 'Chart Generators', 'sections': [
        {'key': 'auto_spot', 'heading': 'Automated Charts: Spot Prices'},
        {'key': 'auto_forward', 'heading': 'Automated Charts: Forward Prices'},
        {'key': 'auto_combined', 'heading': 'Automated Charts: Spot with Forwards or Futures'},
        {'key': 'custom', 'heading': 'Custom Charts: Bring Your Own Data'},
    ]},
]


def get_tools():
    """
    All dashboard tools, in display order. Requires a request context (url_for).

    'requires' lists the data connections a tool needs, by key in PROVIDERS:
    ['ngi'] for NGI data, ['entropic'] for Entropic data, both for a tool that
    combines them, [] for a tool that only works on data the user supplies.

    'hidden': True keeps a tool out of the dashboard and the navbar. Its page
    still works at its URL. Used for retired experiments.
    """
    return [
        {
            'name': 'Spot Prices',
            'description': 'Chart daily spot prices, compare locations, and view spreads and seasonal patterns',
            'url': url_for('daily_prices.daily_prices_page'),
            'icon': 'chart-line',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'spot-prices.png'
        },
        {
            'name': 'Spot Spreads Dashboard',
            'description': 'Monitor multiple price spreads simultaneously with customizable timeframes and quick comparison tools',
            'url': url_for('spread_dashboard.spread_dashboard_page'),
            'icon': 'dashboard',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'spot-spreads-dashboard.png',
            'hidden': True
        },
        {
            'name': 'Forward Prices',
            'description': 'Chart FL curves, compare locations, and track contracts over time',
            'url': url_for('forward_prices.forward_prices_page'),
            'icon': 'layer-group',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'forward-prices.png'
        },
        {
            'name': 'Forward Spreads',
            'description': 'FL spread between two locations, across the curve or by contract month',
            'url': url_for('forward_spreads.forward_spreads_page'),
            'icon': 'chart-line',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'forward-spreads.png'
        },
        {
            'name': 'Fixed Forward Spreads Dashboard',
            'description': 'Track fixed forward price spreads (prompt month) over time with customizable timeframes and location comparisons',
            'url': url_for('forward_spread_dashboard.forward_spread_dashboard_page'),
            'icon': 'dashboard',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'fixed-forward-spreads-dashboard.png',
            'hidden': True
        },
        {
            'name': 'Forward Curve Spreads Dashboard',
            'description': 'View forward curve spreads across contract months with adjustable forward horizon (6M, 12M, 24M, 36M)',
            'url': url_for('forward_curve_spread_dashboard.forward_curve_spread_dashboard_page'),
            'icon': 'dashboard',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'forward-curve-spreads-dashboard.png',
            'hidden': True
        },
        {
            'name': 'Forward Heatmap',
            'description': 'Heatmap of FL price changes between two trade dates',
            'url': url_for('forward_heatmap.forward_heatmap_page'),
            'icon': 'th',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'forward-heatmap.png'
        },
        {
            'name': 'Strip Calculator',
            'description': 'Winter and summer strip prices from FL curves',
            'url': url_for('strip_calculator.strip_calculator_page'),
            'icon': 'calculator',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'strip-calculator.png'
        },
        {
            'name': 'Forward Table',
            'description': 'FL curves for all locations on one trade date, in a table you can copy',
            'url': url_for('forward_table.forward_table_page'),
            'icon': 'table',
            'category': 'prices',
            'requires': ['ngi'],
            'image': 'forward-table.png'
        },
        {
            'name': 'LNG Flows',
            'description': 'LNG import and export flows',
            'url': url_for('lng_flows.lng_flows_page'),
            'icon': 'ship',
            'category': 'lng',
            'requires': ['ngi'],
            'image': 'lng-flows.png'
        },
        {
            'name': 'LNG Netbacks',
            'description': 'TTF and JPN/KOR netbacks vs. Henry Hub',
            'url': url_for('netbacks.netbacks_page'),
            'icon': 'calculator',
            'category': 'lng',
            'requires': ['ngi'],
            'image': 'lng-netbacks.png'
        },
        {
            'name': 'LNG Nominations Tracker',
            'description': 'Feedgas nominations at US LNG terminals, by cycle',
            'url': url_for('lng_nominations.lng_nominations_page'),
            'icon': 'ship',
            'category': 'lng',
            'requires': ['entropic'],
            'image': 'lng-nominations.png'
        },
        {
            'name': 'Midday: One Location',
            'description': 'Midday prices for one location',
            'url': url_for('quick_charts.midday_charts_page'),
            'icon': 'chart-line',
            'category': 'auto_spot',
            'requires': ['ngi'],
            'image': 'midday-charts.png'
        },
        {
            'name': 'Midday: Multiple Locations',
            'description': 'Midday prices for several locations',
            'url': url_for('quick_charts.midday_charts_multi_page'),
            'icon': 'chart-line',
            'category': 'auto_spot',
            'requires': ['ngi'],
            'image': 'midday-charts-multi.png'
        },
        {
            'name': 'Daily Spot: One Location',
            'description': 'Daily spot prices for one location',
            'url': url_for('quick_charts.daily_spot_charts_page'),
            'icon': 'chart-bar',
            'category': 'auto_spot',
            'requires': ['ngi'],
            'image': 'daily-spot-charts.png'
        },
        {
            'name': 'Daily Spot: Multiple Locations',
            'description': 'Daily spot prices for several locations',
            'url': url_for('quick_charts.daily_spot_charts_multi_page'),
            'icon': 'chart-bar',
            'category': 'auto_spot',
            'requires': ['ngi'],
            'image': 'daily-spot-charts-multi.png'
        },
        {
            'name': 'Daily Spot: High/Low Range',
            'description': 'Daily high, low and average for one location',
            'url': url_for('quick_charts.daily_highlow_charts_page'),
            'icon': 'chart-bar',
            'category': 'auto_spot',
            'requires': ['ngi'],
            'image': 'daily-highlow-charts.png'
        },
        {
            'name': 'Daily Spot: Spread Between Two Locations',
            'description': 'Daily spot spread between two locations',
            'url': url_for('quick_charts.daily_spot_spread_chart_page'),
            'icon': 'chart-bar',
            'category': 'auto_spot',
            'requires': ['ngi'],
            'image': 'daily-spot-spread-chart.png'
        },
        {
            'name': 'Forward Curve: One Location',
            'description': 'FL curve for one location, by trade date',
            'url': url_for('quick_charts.forward_curve_charts_page'),
            'icon': 'chart-line',
            'category': 'auto_forward',
            'requires': ['ngi'],
            'image': 'forward-curve-multi-date-charts.png'
        },
        {
            'name': 'Forward Curve: Multiple Locations',
            'description': 'FL curves for several locations on one trade date',
            'url': url_for('quick_charts.forward_charts_multi_page'),
            'icon': 'chart-line',
            'category': 'auto_forward',
            'requires': ['ngi'],
            'image': 'forward-charts-multi.png'
        },
        {
            'name': 'Forward Curve: Spread Between Two Locations',
            'description': 'FL spread between two locations across the curve',
            'url': url_for('quick_charts.forward_curve_spread_chart_page'),
            'icon': 'chart-line',
            'category': 'auto_forward',
            'requires': ['ngi'],
            'image': 'forward-curve-spread-chart.png'
        },
        {
            'name': 'Forward Contract: Spread Over Time',
            'description': 'FL spread between two locations by contract month, tracked over trade dates',
            'url': url_for('quick_charts.forward_spread_chart_page'),
            'icon': 'chart-line',
            'category': 'auto_forward',
            'requires': ['ngi'],
            'image': 'forward-spread-chart.png'
        },
        {
            'name': 'Spot + Forward Curve',
            'description': 'Daily spot history and the forward curve for one location',
            'url': url_for('quick_charts.spot_forward_charts_page'),
            'icon': 'chart-line',
            'category': 'auto_combined',
            'requires': ['ngi'],
            'image': 'spot-forward-charts.png'
        },
        {
            'name': 'Nymex Futures Candlestick',
            'description': 'Nymex prompt-month futures candlesticks with the Henry Hub daily spot range',
            'url': url_for('quick_charts.candlestick_chart_page'),
            'icon': 'chart-bar',
            'category': 'auto_combined',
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
            'description': 'Stacked bars and lines, each on the left or right axis, from pasted data or a CSV',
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
            'description': 'Stacked bars and lines, each on the left or right axis, from pasted data or a CSV',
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
    tools = [t for t in get_tools() if not t.get('hidden')]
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
