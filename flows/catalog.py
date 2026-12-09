"""
Named groups of meters.

A meter here is an Entropic location-direction: one point on one pipeline in
one direction. `ld` is its id, the value flow rows carry in
`location_direction` and the flow routes accept as a filter.
"""

# The 15 feedgas delivery meters behind nine US LNG export terminals.
#
# cycle_type says how the pipeline posts nominations for the meter:
#   'standard' - the NAESB cycles (Timely, Evening, Intraday 1-3), possibly with
#                extra pipeline-specific reposts
#   'hourly'   - only pipeline-specific hourly reposts, no Timely cycle
LNG_FEEDGAS_METERS = [
    {'ld': 5899,  'pipe': 'CTPL',    'meter': 'CT200111-CREOLE TRAIL-SPLIQ-D',                 'terminal': 'Sabine Pass',    'cycle_type': 'standard'},
    {'ld': 302,   'pipe': 'KMLP',    'meter': 'SPLIQ/KMLP SP LIQUEFACTION CAMERON',            'terminal': 'Sabine Pass',    'cycle_type': 'standard'},
    {'ld': 44083, 'pipe': 'TRANSCO', 'meter': 'LIGHTHOUSE ROAD M4662',                         'terminal': 'Sabine Pass',    'cycle_type': 'standard'},
    {'ld': 3367,  'pipe': 'NGPL',    'meter': 'SPLIQ/NGPL SABINE PASS LIQUEFACTION',           'terminal': 'Sabine Pass',    'cycle_type': 'standard'},
    {'ld': 30174, 'pipe': 'GE',      'meter': 'VENTURE GLOBAL PLAQUEMINES LNG DELIVERY',       'terminal': 'Plaquemines',    'cycle_type': 'standard'},
    {'ld': 49048, 'pipe': 'BHCPL',   'meter': 'COVE POINT PLANT',                              'terminal': 'Cove Point',     'cycle_type': 'standard'},
    {'ld': 5110,  'pipe': 'CIP',     'meter': 'Cameron LNG (Del)',                             'terminal': 'Cameron',        'cycle_type': 'standard'},
    {'ld': 17032, 'pipe': 'CGT',     'meter': 'Cameron LNG',                                   'terminal': 'Cameron',        'cycle_type': 'standard'},
    {'ld': 30177, 'pipe': 'TRCA',    'meter': 'VENTURE GLOBAL CALCASIEU PASS DELIVERY',        'terminal': 'Calcasieu Pass', 'cycle_type': 'standard'},
    {'ld': 26850, 'pipe': 'GSP',     'meter': 'Stratton Ridge (To Freeport Lng)',              'terminal': 'Freeport',       'cycle_type': 'standard'},
    {'ld': 42794, 'pipe': 'TETC',    'meter': 'BIG PIPELINE-TETCO DELIVERY, BRAZORIA CO., TX', 'terminal': 'Freeport',       'cycle_type': 'hourly'},
    {'ld': 42405, 'pipe': 'TETC',    'meter': 'FLNG - STRATTON RIDGE',                         'terminal': 'Freeport',       'cycle_type': 'hourly'},
    {'ld': 5879,  'pipe': 'CCPL',    'meter': 'CC200221-CORPUS CHRISTI-CCLIQ-D',               'terminal': 'Corpus Christi', 'cycle_type': 'standard'},
    {'ld': 1703,  'pipe': 'EEC',     'meter': 'ELC/EEC EEC TO ELC CHATHAM',                    'terminal': 'Elba Island',    'cycle_type': 'standard'},
    {'ld': 5104,  'pipe': 'GPP',     'meter': 'Terminal',                                      'terminal': 'Golden Pass',    'cycle_type': 'standard'},
]

# Display order for the terminals above.
LNG_TERMINALS = [
    'Sabine Pass', 'Plaquemines', 'Cove Point', 'Cameron', 'Calcasieu Pass',
    'Freeport', 'Corpus Christi', 'Elba Island', 'Golden Pass',
]
