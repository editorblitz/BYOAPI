"""
BYO API Dashboard - Main Flask Application
A secure charting app for NGI data using "Bring Your Own API" authentication.
"""

import mimetypes
import os
from datetime import timedelta

# Browsers require a JavaScript MIME type for ES module scripts; not every
# OS mime database maps .mjs (static/lib/datagrid.mjs), so register it here.
mimetypes.add_type('text/javascript', '.mjs')

from flask import Flask, redirect, url_for, render_template, session
from flask_session import Session
from flask_wtf.csrf import CSRFProtect
from dotenv import load_dotenv

from extensions import limiter

# Load environment variables from .env file (for local development)
load_dotenv()

# Import auth module
from auth import auth_bp, init_encryption, register_before_request, require_api_creds, has_entropic
from tools_registry import build_nav_groups

# Create Flask app
app = Flask(__name__)

# ============= CONFIGURATION =============

# Secret key for session signing
app.config['SECRET_KEY'] = os.environ.get('FLASK_SECRET_KEY', os.urandom(32).hex())

# Session configuration - server-side filesystem storage
app.config['SESSION_TYPE'] = 'filesystem'
app.config['SESSION_FILE_DIR'] = './.flask_session'
app.config['SESSION_PERMANENT'] = True
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=7)  # Max lifetime
app.config['SESSION_COOKIE_SECURE'] = os.environ.get('FLASK_ENV') == 'production'  # HTTPS only in production
app.config['SESSION_COOKIE_HTTPONLY'] = True  # No JavaScript access
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'  # CSRF protection

# Re-read templates from disk when they change (Jinja otherwise caches them until restart
# when debug is off, so an edited template can lag behind freshly served static JS)
app.config['TEMPLATES_AUTO_RELOAD'] = True

# Initialize extensions
Session(app)
csrf = CSRFProtect(app)
limiter.init_app(app)

# Initialize encryption
init_encryption(app)

# Register before_request handler
register_before_request(app)

# Register auth blueprint
app.register_blueprint(auth_bp)

# ============= DATA ROUTE BLUEPRINTS =============

# Import and register data route blueprints
from data_routes.lng_flows import lng_flows_bp
from data_routes.daily_prices import daily_prices_bp
# from data_routes.spreads import spreads_bp  # DEPRECATED - Spreads now integrated into Daily Prices
from data_routes.forward_prices import forward_prices_bp
from data_routes.forward_spreads import forward_spreads_bp
from data_routes.netbacks import netbacks_bp
from data_routes.quick_charts import quick_charts_bp
from data_routes.spread_dashboard import spread_dashboard_bp
from data_routes.forward_spread_dashboard import forward_spread_dashboard_bp
from data_routes.forward_curve_spread_dashboard import forward_curve_spread_dashboard_bp
from data_routes.forward_table import forward_table_bp
from data_routes.forward_heatmap import forward_heatmap_bp
from data_routes.strip_calculator import strip_calculator_bp
from data_routes.lng_nominations import lng_nominations_bp

app.register_blueprint(lng_flows_bp)
app.register_blueprint(daily_prices_bp)
# app.register_blueprint(spreads_bp)  # DEPRECATED - Spreads now integrated into Daily Prices
app.register_blueprint(forward_prices_bp)
app.register_blueprint(forward_spreads_bp)
app.register_blueprint(netbacks_bp)
app.register_blueprint(quick_charts_bp)
app.register_blueprint(spread_dashboard_bp)
app.register_blueprint(forward_spread_dashboard_bp)
app.register_blueprint(forward_curve_spread_dashboard_bp)
app.register_blueprint(forward_table_bp)
app.register_blueprint(forward_heatmap_bp)
app.register_blueprint(strip_calculator_bp)
app.register_blueprint(lng_nominations_bp)

# ============= MAIN ROUTES =============

@app.route('/')
def index():
    """Landing page - redirect based on auth status."""
    if session.get('ngi_email_enc'):
        return redirect(url_for('dashboard'))
    return redirect(url_for('auth.login'))


# ============= TOOL REGISTRY =============

# The tool list, its grouping and each tool's required connections live in
# tools_registry.py; navbar dropdowns and dashboard sections render from it.

@app.context_processor
def inject_nav_groups():
    """Expose the grouped tool registry to all templates (navbar + dashboard)."""
    if not session.get('user_email'):
        return {'nav_groups': []}
    return {'nav_groups': build_nav_groups({
        'ngi': bool(session.get('ngi_email_enc')),
        'entropic': has_entropic(),
    })}


@app.route('/dashboard')
@require_api_creds
def dashboard():
    """Main dashboard hub with links to all tools."""
    return render_template('dashboard.html')


# ============= ERROR HANDLERS =============

@app.errorhandler(429)
def ratelimit_handler(e):
    """Handle rate limit exceeded errors."""
    return render_template('error.html',
                           error_code=429,
                           error_message="Too many requests. Please wait a moment and try again."), 429


@app.errorhandler(500)
def internal_error(e):
    """Handle internal server errors."""
    return render_template('error.html',
                           error_code=500,
                           error_message="An internal error occurred. Please try again later."), 500


# ============= MAIN =============

if __name__ == '__main__':
    # SECURITY: Default to debug=False. Only enable with explicit FLASK_DEBUG=1
    debug_mode = os.environ.get('FLASK_DEBUG', '0') == '1'
    app.run(host='0.0.0.0', port=5000, debug=debug_mode)
