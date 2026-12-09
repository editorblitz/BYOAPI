"""
Authentication module for BYO API Dashboard.
Handles login/logout, session management, credential encryption, NGI API requests,
and the optional Entropic Analytics connection.
"""

import hashlib
import json
import os
from datetime import datetime, timedelta
from functools import wraps

from flask import Blueprint, render_template, request, redirect, url_for, flash, session, g
from cryptography.fernet import Fernet, InvalidToken
import requests

from extensions import limiter
from providers import entropic

# Blueprint for auth routes
auth_bp = Blueprint('auth', __name__)

# NGI API configuration
NGI_API_BASE = os.environ.get('NGI_API_BASE', 'https://api.ngidata.com')

# Encryption cipher (initialized in init_encryption)
_cipher = None

# How long a normal session lasts before credentials must be re-established
SESSION_HOURS = 8

# "Remember me on this device" cookie. It holds the user's credentials encrypted
# with the same Fernet key as the session, so the browser only ever sees
# ciphertext. It lets a login survive session expiry and server restarts
# (the deployed instance loses its session files whenever it idles).
REMEMBER_COOKIE = 'ngi_remember'
REMEMBER_DAYS = 30
REMEMBER_MAX_AGE = REMEMBER_DAYS * 24 * 60 * 60


def init_encryption(app):
    """Initialize the Fernet cipher with the encryption key from environment."""
    global _cipher
    encryption_key = os.environ.get('ENCRYPTION_KEY')
    if not encryption_key:
        raise ValueError("ENCRYPTION_KEY environment variable is required")
    _cipher = Fernet(encryption_key.encode())


def get_cipher():
    """Get the initialized cipher."""
    if _cipher is None:
        raise RuntimeError("Encryption not initialized. Call init_encryption() first.")
    return _cipher


def encrypt_value(value: str) -> str:
    """Encrypt a string value and return base64-encoded ciphertext."""
    return get_cipher().encrypt(value.encode()).decode()


def decrypt_value(encrypted_value: str) -> str:
    """Decrypt a base64-encoded ciphertext and return the original string."""
    try:
        return get_cipher().decrypt(encrypted_value.encode()).decode()
    except InvalidToken:
        return None


def check_session_expiry():
    """
    Check if the current session has expired.
    Returns True if session is valid, False if expired or invalid.
    """
    expires_at = session.get('expires_at')
    if not expires_at:
        return False

    try:
        expiry_time = datetime.fromisoformat(expires_at)
        return datetime.utcnow() < expiry_time
    except (ValueError, TypeError):
        return False


def require_api_creds(f):
    """
    Decorator that ensures the user has valid encrypted NGI credentials in session.
    Redirects to /auth if credentials are missing or session is expired.
    """
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get('ngi_email_enc') or not session.get('ngi_key_enc'):
            flash('Please log in to access this page.', 'warning')
            return redirect(url_for('auth.login'))

        if not check_session_expiry():
            session.clear()
            flash('Your session has expired. Please log in again.', 'warning')
            return redirect(url_for('auth.login'))

        return f(*args, **kwargs)
    return decorated_function


def require_api_creds_json(f):
    """
    Decorator for API endpoints that return JSON.
    Returns JSON error response instead of HTML redirect if credentials are missing or expired.
    """
    from flask import jsonify

    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get('ngi_email_enc') or not session.get('ngi_key_enc'):
            return jsonify({'success': False, 'error': 'Not authenticated. Please log in.', 'auth_required': True}), 401

        if not check_session_expiry():
            session.clear()
            return jsonify({'success': False, 'error': 'Session expired. Please log in again.', 'auth_required': True}), 401

        return f(*args, **kwargs)
    return decorated_function


def require_entropic_json(f):
    """
    Decorator for JSON API endpoints that read Entropic data.
    Requires a logged-in session (as require_api_creds_json does) and a connected
    Entropic token; without one it answers 401 with entropic_required set, so the
    page can point the user at the Connections page.
    """
    from flask import jsonify

    @wraps(f)
    @require_api_creds_json
    def decorated_function(*args, **kwargs):
        if not session.get('entropic_token_enc'):
            return jsonify({
                'success': False,
                'error': 'Connect your Entropic Analytics token to use this tool.',
                'entropic_required': True,
            }), 401
        return f(*args, **kwargs)
    return decorated_function


def require_entropic_page(f):
    """
    Decorator for tool pages that need Entropic data. Requires a logged-in
    session; without a connected Entropic token it sends the user to the
    Connections page, which returns them here once the token is added.
    """
    @wraps(f)
    @require_api_creds
    def decorated_function(*args, **kwargs):
        if not session.get('entropic_token_enc'):
            flash('Connect your Entropic Analytics token to use that tool.', 'info')
            return redirect(url_for('auth.connections', next=request.path))
        return f(*args, **kwargs)
    return decorated_function


def get_decrypted_credentials():
    """
    Get decrypted NGI credentials from the session.
    Returns (email, api_key) tuple or (None, None) if unavailable or decryption fails.
    """
    email_enc = session.get('ngi_email_enc')
    key_enc = session.get('ngi_key_enc')

    if not email_enc or not key_enc:
        return None, None

    try:
        email = decrypt_value(email_enc)
        api_key = decrypt_value(key_enc)

        if not email or not api_key:
            # Decryption succeeded but returned empty - clear corrupted session
            session.clear()
            return None, None

        return email, api_key
    except Exception:
        # Decryption failed (key changed, corrupted data, etc.) - clear session
        session.clear()
        return None, None


def ngi_request(path: str, method: str = 'GET', params: dict = None, json_data: dict = None):
    """
    Make an authenticated request to the NGI API.

    Args:
        path: API endpoint path (without base URL)
        method: HTTP method (GET, POST, etc.)
        params: Query parameters
        json_data: JSON body for POST requests

    Returns:
        Parsed JSON response

    Raises:
        Exception on API errors
    """
    email, api_key = get_decrypted_credentials()
    if not email or not api_key:
        raise Exception("No valid credentials in session")

    # Get access token from session or refresh it
    access_token = session.get('ngi_access_token')
    token_expires = session.get('ngi_token_expires')

    # Check if we need to get a new token
    if not access_token or not token_expires or datetime.utcnow() >= datetime.fromisoformat(token_expires):
        access_token = _get_ngi_token(email, api_key)
        if not access_token:
            raise Exception("Failed to authenticate with NGI API")

    # Make the actual API request (with one retry on auth failure)
    url = f"{NGI_API_BASE}/{path.lstrip('/')}"

    for attempt in range(2):
        headers = {
            'Authorization': f'Bearer {access_token}',
            'Accept': 'application/json'
        }

        try:
            if method.upper() == 'GET':
                response = requests.get(url, headers=headers, params=params, timeout=30)
            elif method.upper() == 'POST':
                response = requests.post(url, headers=headers, params=params, json=json_data, timeout=30)
            else:
                raise ValueError(f"Unsupported HTTP method: {method}")

            # If we get an auth-related error, refresh the token and retry once
            if response.status_code in (401, 403, 493) and attempt == 0:
                session.pop('ngi_access_token', None)
                session.pop('ngi_token_expires', None)
                access_token = _get_ngi_token(email, api_key)
                if not access_token:
                    raise Exception("Failed to re-authenticate with NGI API")
                continue

            response.raise_for_status()

            # Check content type and handle non-JSON responses
            content_type = response.headers.get('Content-Type', '')
            if not response.content:
                raise Exception("NGI API returned empty response")

            if 'application/json' not in content_type:
                # Try to parse anyway, but provide better error if it fails
                try:
                    return response.json()
                except ValueError:
                    # Truncate response for error message
                    preview = response.text[:200] if response.text else '(empty)'
                    raise Exception(f"NGI API returned non-JSON response: {preview}")

            return response.json()

        except requests.RequestException as e:
            raise Exception(f"NGI API request failed: {str(e)}")


# ============= ENTROPIC CONNECTION =============

def has_entropic() -> bool:
    """True if this session has an Entropic token connected."""
    return bool(session.get('entropic_token_enc'))


def _get_entropic_token():
    """Decrypt the session's Entropic token. Returns None if absent or undecryptable."""
    token_enc = session.get('entropic_token_enc')
    if not token_enc:
        return None
    token = decrypt_value(token_enc)
    if not token:
        session.pop('entropic_token_enc', None)
    return token


def entropic_request(path: str, params: dict = None, all_pages: bool = False):
    """
    Make an authenticated GET request to the Entropic Analytics API.

    Args:
        path: route under the API base, e.g. 'flows-by-gas-day/'
        params: query parameters
        all_pages: follow cursor paging and return the combined list of rows;
                   otherwise return the parsed JSON of the single response

    Raises:
        providers.entropic.EntropicError (or a subclass) on any failure,
        including when no token is connected. Never returns the token.
    """
    token = _get_entropic_token()
    if not token:
        raise entropic.EntropicAuthError("No Entropic token connected")
    if all_pages:
        return entropic.get_all(token, path, params)
    return entropic.get(token, path, params)


def entropic_fetcher():
    """
    A fetch function bound to this session's Entropic token, for code that
    cannot use entropic_request() directly: the flows layer, which fetches from
    worker threads where the session is not available.

    Returns fetch(path, params=None, all_pages=False), which behaves like
    entropic_request(). fetch.cache_key identifies the user for per-user
    caching without revealing the token.

    Raises EntropicAuthError if no token is connected.
    """
    token = _get_entropic_token()
    if not token:
        raise entropic.EntropicAuthError("No Entropic token connected")

    def fetch(path, params=None, all_pages=False):
        if all_pages:
            return entropic.get_all(token, path, params)
        return entropic.get(token, path, params)

    fetch.cache_key = hashlib.sha256(token.encode()).hexdigest()
    return fetch


def _request_ngi_token(email: str, api_key: str):
    """
    Ask the NGI API for an access token.

    Returns (status, token) where status is:
        'ok'          - credentials accepted, token is the access token
        'rejected'    - NGI answered and refused the credentials
        'unreachable' - no usable answer (network error, timeout, server error)
    The distinction matters for remembered logins: a refusal means the saved
    credentials are dead, an outage does not.
    """
    try:
        response = requests.post(
            f"{NGI_API_BASE}/auth",
            json={
                'email': email,
                'password': api_key
            },
            headers={'Content-Type': 'application/json'},
            timeout=10
        )
    except requests.RequestException:
        return 'unreachable', None

    if response.status_code == 200:
        try:
            access_token = response.json().get('access_token')
        except ValueError:
            return 'unreachable', None
        if access_token:
            return 'ok', access_token
        return 'rejected', None

    if 400 <= response.status_code < 500 and response.status_code != 429:
        return 'rejected', None

    return 'unreachable', None


def _store_ngi_token(access_token: str):
    """Keep the NGI access token in the server-side session for reuse."""
    # Assume 24 hours, adjust based on actual API behavior
    session['ngi_access_token'] = access_token
    session['ngi_token_expires'] = (datetime.utcnow() + timedelta(hours=23)).isoformat()


def _get_ngi_token(email: str, api_key: str) -> str:
    """
    Get an access token from the NGI API using email and API key.
    Stores the token in session for reuse.
    Returns the access token or None on failure.
    """
    status, access_token = _request_ngi_token(email, api_key)
    if status != 'ok':
        return None
    _store_ngi_token(access_token)
    return access_token


def verify_ngi_credentials(email: str, api_key: str) -> bool:
    """
    Verify NGI credentials by attempting to get an access token.
    Returns True if credentials are valid, False otherwise.
    """
    token = _get_ngi_token(email, api_key)
    return token is not None


# ============= SESSION SETUP =============

def establish_session(email: str, api_key: str, access_token: str = None, entropic_token: str = None):
    """
    Start a fresh session holding the given (already verified) NGI credentials,
    plus an Entropic token if one is being carried over.
    Used by the login form and by remembered-login restore.
    """
    session.clear()
    session['ngi_email_enc'] = encrypt_value(email)
    session['ngi_key_enc'] = encrypt_value(api_key)
    session['expires_at'] = (datetime.utcnow() + timedelta(hours=SESSION_HOURS)).isoformat()
    session['user_email'] = email  # Stored unencrypted for display purposes only
    if access_token:
        _store_ngi_token(access_token)
    if entropic_token:
        session['entropic_token_enc'] = encrypt_value(entropic_token)


# ============= REMEMBER-ME COOKIE =============

def _build_remember_value(email: str, api_key: str, entropic_token: str = None) -> str:
    """Encrypt the credentials into the value stored in the remember-me cookie."""
    payload = {'v': 1, 'email': email, 'key': api_key}
    if entropic_token:
        payload['entropic'] = entropic_token
    return encrypt_value(json.dumps(payload))


def _read_remember_cookie():
    """
    Decrypt the remember-me cookie on the current request.
    Returns the payload dict, or None if the cookie is absent, tampered with,
    encrypted under a different key, or older than REMEMBER_DAYS (Fernet tokens
    carry their own timestamp, so the age limit does not rely on the browser).
    """
    raw = request.cookies.get(REMEMBER_COOKIE)
    if not raw:
        return None
    try:
        data = json.loads(get_cipher().decrypt(raw.encode(), ttl=REMEMBER_MAX_AGE).decode())
    except (InvalidToken, ValueError, UnicodeError):
        return None
    if not isinstance(data, dict) or not data.get('email') or not data.get('key'):
        return None
    return data


def _queue_remember_cookie(email: str, api_key: str, entropic_token: str = None):
    """Ask for the remember-me cookie to be (re)issued on this request's response."""
    g.remember_cookie_action = ('set', _build_remember_value(email, api_key, entropic_token))


def _refresh_remember_cookie():
    """
    If this device is remembered, reissue its cookie from the current session,
    so a change to the Entropic connection is remembered too. Does nothing on a
    device that did not ask to be remembered.
    """
    if _read_remember_cookie() is None:
        return
    email, api_key = get_decrypted_credentials()
    if email and api_key:
        _queue_remember_cookie(email, api_key, _get_entropic_token())


def _queue_forget_cookie():
    """Ask for the remember-me cookie to be deleted on this request's response."""
    g.remember_cookie_action = ('delete', None)


def _apply_remember_cookie(response):
    """after_request hook: carry out a queued set/delete of the remember-me cookie."""
    action = g.pop('remember_cookie_action', None)
    if not action:
        return response
    kind, value = action
    if kind == 'set':
        response.set_cookie(
            REMEMBER_COOKIE, value,
            max_age=REMEMBER_MAX_AGE,
            httponly=True,
            secure=os.environ.get('FLASK_ENV') == 'production',
            samesite='Lax',
        )
    else:
        response.delete_cookie(REMEMBER_COOKIE)
    return response


def _restore_remembered_login() -> bool:
    """
    Rebuild the session from the remember-me cookie, if there is a usable one.
    The saved credentials are re-checked with NGI first, so a revoked key ends
    the remembered login instead of leaving a session that fails on every call.
    Returns True if a session was established.
    """
    if not request.cookies.get(REMEMBER_COOKIE):
        return False

    data = _read_remember_cookie()
    if data is None:
        _queue_forget_cookie()
        return False

    status, access_token = _request_ngi_token(data['email'], data['key'])
    if status == 'rejected':
        _queue_forget_cookie()
        flash('Your saved login is no longer valid. Please log in again.', 'warning')
        return False
    if status != 'ok':
        # NGI could not be reached: keep the cookie so the next visit can retry
        flash('Could not reach NGI to restore your saved login. Please try again shortly.', 'warning')
        return False

    # The Entropic token is carried over as saved, without a check of its own:
    # if it has stopped working, the Entropic tools say so when they are used.
    entropic_token = data.get('entropic') or None
    establish_session(data['email'], data['key'], access_token, entropic_token)
    # Reissue so the 30 days run from the last restore, not the original login
    _queue_remember_cookie(data['email'], data['key'], entropic_token)
    return True


# ============= AUTH ROUTES =============

@auth_bp.app_context_processor
def inject_auth_context():
    """Template values: how long a remembered login lasts, and which data sources are connected."""
    return {
        'remember_days': REMEMBER_DAYS,
        'connections': {
            'ngi': bool(session.get('ngi_email_enc')),
            'entropic': has_entropic(),
        },
    }


@auth_bp.route('/auth', methods=['GET', 'POST'])
@limiter.limit("5 per minute", methods=["POST"])
def login():
    """Handle login page display and form submission."""
    # If already logged in with valid session, redirect to dashboard
    if session.get('ngi_email_enc') and check_session_expiry():
        return redirect(url_for('dashboard'))

    if request.method == 'POST':
        email = request.form.get('email', '').strip()
        api_key = request.form.get('api_key', '').strip()
        remember = request.form.get('remember') == 'on'
        # Validate inputs
        if not email or not api_key:
            flash('Please provide both email and API key.', 'error')
            return render_template('auth.html')

        # Verify credentials with NGI API
        if not verify_ngi_credentials(email, api_key):
            flash('Invalid credentials. Please check your email and API key.', 'error')
            return render_template('auth.html')

        # Credentials valid - set up session, keeping the token verification just fetched
        access_token = session.get('ngi_access_token')
        establish_session(email, api_key, access_token)

        # Remember this device only if asked; otherwise drop any earlier cookie
        if remember:
            _queue_remember_cookie(email, api_key)
        else:
            _queue_forget_cookie()

        flash('Successfully logged in!', 'success')
        return redirect(url_for('dashboard'))

    return render_template('auth.html')


@auth_bp.route('/logout')
def logout():
    """Clear session, forget this device, and redirect to login."""
    session.clear()
    _queue_forget_cookie()
    flash('You have been logged out.', 'info')
    return redirect(url_for('auth.login'))


# ============= CONNECTIONS =============

def _safe_next(target: str):
    """Accept only a local path as a post-connect destination (no open redirects)."""
    if target and target.startswith('/') and not target.startswith('//') and '\\' not in target:
        return target
    return None


@auth_bp.route('/connections')
@require_api_creds
def connections():
    """Show which data sources are connected and let the user manage the Entropic token."""
    return render_template(
        'connections.html',
        next_url=_safe_next(request.args.get('next', '')),
        remembered=_read_remember_cookie() is not None,
    )


@auth_bp.route('/connections/entropic', methods=['POST'])
@limiter.limit("10 per minute")
@require_api_creds
def connect_entropic():
    """Check an Entropic token and, if it works, attach it to the session."""
    token = request.form.get('entropic_token', '').strip()
    next_url = _safe_next(request.form.get('next', ''))
    back_to_form = redirect(url_for('auth.connections', next=next_url) if next_url else url_for('auth.connections'))

    if not token:
        flash('Paste your Entropic API token first.', 'error')
        return back_to_form

    status = entropic.check_token(token)
    if status == 'rejected':
        flash('Entropic did not accept that token. Check it and try again.', 'error')
        return back_to_form
    if status != 'ok':
        flash('Could not reach Entropic to check the token. Please try again shortly.', 'error')
        return back_to_form

    session['entropic_token_enc'] = encrypt_value(token)
    _refresh_remember_cookie()
    flash('Entropic Analytics connected.', 'success')
    return redirect(next_url or url_for('auth.connections'))


@auth_bp.route('/connections/entropic/disconnect', methods=['POST'])
@require_api_creds
def disconnect_entropic():
    """Remove the Entropic token from the session and from the remembered login."""
    session.pop('entropic_token_enc', None)
    _refresh_remember_cookie()
    flash('Entropic Analytics disconnected.', 'info')
    return redirect(url_for('auth.connections'))


# ============= BEFORE REQUEST HANDLER =============

def register_before_request(app):
    """Register the before_request handler with the Flask app."""

    @app.before_request
    def check_session_validity():
        """Check session expiry on each request, restoring a remembered login if needed."""
        # Skip for static files and logout
        if request.endpoint and (
            request.endpoint.startswith('static') or
            request.endpoint == 'auth.logout'
        ):
            return

        has_session = bool(session.get('ngi_email_enc'))
        expired = has_session and not check_session_expiry()
        submitting_login = request.endpoint == 'auth.login' and request.method == 'POST'

        # No live session: try the remember-me cookie before anything else.
        # (Not while the login form is being submitted - that is an explicit login.)
        if (not has_session or expired) and not submitting_login:
            if _restore_remembered_login():
                return

        # The login page and landing redirect handle a missing session themselves
        if request.endpoint in ('auth.login', 'index'):
            return

        # If session has credentials but is expired, clear it
        if expired:
            session.clear()
            flash('Your session has expired. Please log in again.', 'warning')
            return redirect(url_for('auth.login'))

    app.after_request(_apply_remember_cookie)
