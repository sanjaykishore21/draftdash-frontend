// DraftDash - Frontend Application Logic

// API Base URL config
const API_BASE_URL = "https://draftdash-backend.onrender.com";

// State management
let state = {
    user: JSON.parse(localStorage.getItem('draftdash_user')) || null,
    token: localStorage.getItem('draftdash_token') || null,
    currentPage: 'dashboard', // dashboard, workspaces, documents, users, review-queue, audit-logs
    selectedWorkspaceFilter: null,
    selectedStatusFilter: null,
    selectedReviewWorkspace: null,
    selectedWsDocFilter: null,
    openWorkspaceId: null,         // workspace currently open in detail view
    wsDetailTab: 'documents',      // active tab in workspace detail: documents | members | activity

    // Loaded entities
    workspaces: [],
    documents: [],
    documentVersions: [],
    reviewCycles: [],
    users: [],
    auditLogs: [],
    
    // Editor state
    currentDocumentId: null,
    currentDocumentTitle: '',
    editorContent: '',
    
    // Modals
    activeModal: null // 'workspace', 'document', 'user', 'version', 'review'
};

// Mock data configuration for Offline Demo mode


// Check backend availability


// Initializing the application
window.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    if (state.user && state.token) {
        loadDataAndRender();
    } else {
        renderAuthScreen();
    }
}

// Toast System — max 1 per message, auto-clear on repeat
let _toastTimers = {};
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    // Clear duplicate toasts with same message
    const existing = container.querySelector(`[data-msg="${btoa(message).substring(0,20)}"]`);
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('data-msg', btoa(message).substring(0,20));
    toast.innerHTML = `<span>${message}</span><button onclick="this.parentElement.remove()" style="background:none;border:none;color:inherit;font-size:1rem;cursor:pointer;margin-left:8px;opacity:0.7;">&times;</button>`;
    container.appendChild(toast);
    setTimeout(() => {
        if (toast.parentNode) {
            toast.style.animation = 'slideIn 0.3s ease reverse';
            toast.addEventListener('animationend', () => toast.remove());
        }
    }, 3000);
}

function clearAllToasts() {
    const container = document.getElementById('toast-container');
    if (container) container.innerHTML = '';
}



// API Fetch Helper wrapping JWT headers and offline simulation
async function apiCall(endpoint, options = {}) {
    const headers = {
        'Content-Type': 'application/json',
        ...(state.token && { 'Authorization': `Bearer ${state.token}` }),
        ...options.headers
    };
    
    try {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers });
        
        if (response.status === 403) {
            showToast("Access Denied: You do not have permissions for this action.", "error");
            throw new Error("Forbidden");
        }
        if (response.status === 401) {
            logout();
            showToast("Session expired. Please log in again.", "error");
            throw new Error("Unauthorized");
        }
        
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
            return await response.json();
        } else {
            return await response.text();
        }
    } catch (err) {
        if (err.message !== "Forbidden" && err.message !== "Unauthorized") {
            showToast(`API Connection Failure: ${err.message}`, "error");
        }
        throw err;
    }
}

// Offline State Simulators


// Authentication Workflows
async function login(email, password) {
    clearAllToasts(); // Clear old error toasts before new attempt
    try {
        const response = await fetch(`${API_BASE_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        if (!response.ok) {
            showToast("Invalid username or password.", "error");
            return;
        }

        const data = await response.json();
        if (!data.token || !data.username) {
            showToast("Invalid username or password.", "error");
            return;
        }

        clearAllToasts();
        state.token = data.token;
        state.user  = { username: data.username, email, role: data.role };
        localStorage.setItem('draftdash_user',  JSON.stringify(state.user));
        localStorage.setItem('draftdash_token', state.token);
        showToast(`Welcome back, ${state.user.username}!`);
        loadDataAndRender();
    } catch (err) {
        showToast("Invalid username or password.", "error");
    }
}

async function register(username, email, password, role) {
    try {
        await apiCall('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username, email, password, role })
        });
        showToast("Registration successful! Proceed to log in.");
        renderAuthScreen(false);
    } catch (err) {
        showToast("Registration failed: " + err.message, "error");
    }
}

function logout() {
    state.user = null;
    state.token = null;
    localStorage.removeItem('draftdash_user');
    localStorage.removeItem('draftdash_token');
    renderAuthScreen();
}

// Data Fetch & Rendering Hub
async function loadDataAndRender() {
    try {
        document.getElementById('app').innerHTML = `
            <div style="display:flex; justify-content:center; align-items:center; flex:1; font-size:1.2rem; color:var(--text-secondary)">
                <div class="logo-icon" style="animation: spin 1s infinite linear; margin-right:15px">D</div>
                Loading DraftDash secure cloud workspace...
            </div>
        `;
        
        // Parallel data loading
        const userPromise = state.user.role === 'PROJECT_DIRECTOR' ? apiCall('/getalluser').catch(() => []) : Promise.resolve([]);
        const wsPromise = apiCall('/getallworkspace').catch(() => []);
        const docPromise = apiCall('/getalldocuments').catch(() => []);
        const verPromise = apiCall('/getalldocumentversion').catch(() => []);
        const cyclePromise = apiCall('/getallreviewcycles').catch(() => []);
        const auditPromise = state.user.role === 'PROJECT_DIRECTOR' ? apiCall('/getallauditlogs').catch(() => []) : Promise.resolve([]);
        
        const [users, workspaces, documents, versions, cycles, audits] = await Promise.all([
            userPromise, wsPromise, docPromise, verPromise, cyclePromise, auditPromise
        ]);
        
        state.users = users;
        state.workspaces = workspaces;
        state.documents = documents;
        state.documentVersions = versions;
        state.reviewCycles = cycles;
        state.auditLogs = audits;
        
        renderAppShell();
        // Wait for DOM to be painted before injecting view content
        requestAnimationFrame(() => requestAnimationFrame(() => navigate('dashboard')));

    } catch (err) {
        console.error("Error setting up application data", err);
    }
}

// DOM Rendering Views
function renderAuthScreen(showRegisterForm = false) {
    const app = document.getElementById('app');
    
    const loginTemplate = `
        <div class="glass-panel auth-container">
            <div class="auth-header">
                <div class="logo-icon" style="margin: 0 auto 15px auto; width: 44px; height: 44px; font-size: 1.4rem;">D</div>
                <h1>DraftDash</h1>
                <p>Secure Document Collaborative Version control</p>
            </div>
            
            <form id="auth-form">
                <div class="form-group">
                    <label>Email Address</label>
                    <input type="email" id="auth-email" class="input-field" placeholder="name@draftdash.com" required>
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input type="password" id="auth-password" class="input-field" placeholder="••••••••" required>
                </div>
                <button type="submit" class="btn btn-primary" style="margin-top: 10px;">
                    Log In <span style="font-size: 1.1rem;">→</span>
                </button>
            </form>
            
            <div style="margin-top: 20px; font-size: 0.9rem; color: var(--text-secondary)">
                New here? <a href="#" id="toggle-register" style="color: var(--color-primary); text-decoration:none; font-weight:600;">Create account</a>
            </div>
        </div>
    `;
    
    const registerTemplate = `
        <div class="glass-panel auth-container">
            <div class="auth-header">
                <div class="logo-icon" style="margin: 0 auto 15px auto; width: 44px; height: 44px; font-size: 1.4rem;">D</div>
                <h1>Create Account</h1>
                <p>Register as content creator</p>
            </div>
            
            <form id="auth-form-register">
                <div class="form-group">
                    <label>Full Username</label>
                    <input type="text" id="reg-name" class="input-field" placeholder="Jane Doe" required>
                </div>
                <div class="form-group">
                    <label>Account Role</label>
                    <select id="reg-role" class="input-field" required style="background: #0d1527; color: #f3f4f6; border: 1px solid #1e293b; padding: 10px; border-radius: 6px;">
                        <option value="CONTENT_CREATOR">Content Creator</option>
                        <option value="QUALITY_REVIEWER">Quality Reviewer</option>
                        <option value="PROJECT_DIRECTOR">Project Director</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Email Address</label>
                    <input type="email" id="reg-email" class="input-field" placeholder="jane@draftdash.com" required>
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input type="password" id="reg-password" class="input-field" placeholder="At least 6 characters" required minlength="6">
                </div>
                <button type="submit" class="btn btn-primary" style="margin-top: 10px;">
                    Register Account
                </button>
            </form>
            
            <div style="margin-top: 20px; font-size: 0.9rem; color: var(--text-secondary)">
                Already have an account? <a href="#" id="toggle-login" style="color: var(--color-primary); text-decoration:none; font-weight:600;">Log in</a>
            </div>
        </div>
    `;
    
    app.innerHTML = `
        <div style="display:flex; flex:1; width:100%;">
            ${showRegisterForm ? registerTemplate : loginTemplate}
        </div>
    `;
    
    // Bind listeners
    if (showRegisterForm) {
        document.getElementById('toggle-login').addEventListener('click', (e) => {
            e.preventDefault();
            renderAuthScreen(false);
        });
        document.getElementById('auth-form-register').addEventListener('submit', (e) => {
            e.preventDefault();
            register(
                document.getElementById('reg-name').value,
                document.getElementById('reg-email').value,
                document.getElementById('reg-password').value,
                document.getElementById('reg-role').value
            );
        });
    } else {
        document.getElementById('toggle-register').addEventListener('click', (e) => {
            e.preventDefault();
            renderAuthScreen(true);
        });
        document.getElementById('auth-form').addEventListener('submit', (e) => {
            e.preventDefault();
            login(
                document.getElementById('auth-email').value,
                document.getElementById('auth-password').value
            );
        });
    }
}



function renderAppShell() {
    const app = document.getElementById('app');
    
    // Generate role-specific links
    let navHtml = `
        <li><a class="nav-link" id="nav-dashboard" onclick="navigate('dashboard')"><span>📊</span> Dashboard</a></li>
        <li><a class="nav-link" id="nav-workspaces" onclick="navigate('workspaces')"><span>📁</span> Workspaces</a></li>
        <li><a class="nav-link" id="nav-documents" onclick="navigate('documents')"><span>📝</span> Documents</a></li>
    `;
    
    if (state.user.role === 'QUALITY_REVIEWER' || state.user.role === 'PROJECT_DIRECTOR') {
        navHtml += `<li><a class="nav-link" id="nav-review-queue" onclick="navigate('review-queue')"><span>🔍</span> Review Queue</a></li>`;
    }
    
    if (state.user.role === 'PROJECT_DIRECTOR') {
        navHtml += `
            <li><a class="nav-link" id="nav-users" onclick="navigate('users')"><span>👥</span> Team Accounts</a></li>
            <li><a class="nav-link" id="nav-audit-logs" onclick="navigate('audit-logs')"><span>📜</span> Compliance Logs</a></li>
        `;
    }
    
    app.innerHTML = `
        <div class="app-shell">
            <!-- Sidebar -->
            <div class="sidebar">
                <div class="logo-container">
                    <div class="logo-icon">D</div>
                    <span class="logo-text">DraftDash</span>
                </div>
                
                <div class="user-profile-badge">
                    <div class="username">${state.user.username}</div>
                    <div class="role-tag">${state.user.role.replace('_', ' ')}</div>
                </div>
                
                <ul class="nav-links">
                    ${navHtml}
                </ul>
                
                <div class="sidebar-footer">
                    <button class="btn btn-outline" onclick="logout()" style="gap:10px;">
                        <span>🚪</span> Log Out
                    </button>
                </div>
            </div>
            
            <!-- Content Panel -->
            <div class="content-wrapper">
                <!-- Top Bar -->
                <div class="top-bar">
                    <div class="top-bar-title">
                        <h2 id="top-bar-title-text">Dashboard</h2>
                    </div>
                    <div class="top-bar-actions">
                        <span id="env-indicator" class="environment-badge">API Connected</span>
                        <div style="font-size:0.85rem; color:var(--text-secondary)">
                            Cloud Active: <strong>v1.2.0</strong>
                        </div>
                    </div>
                </div>
                
                <!-- Main Grid content container -->
                <div class="dashboard-content" id="dashboard-content-area"></div>
            </div>
        </div>
        
        <!-- Modal and Overlay containers -->
        <div id="modal-container" style="display:none"></div>
    `;
    
    updateEnvironmentIndicator();
}

window.navigate = function(page) {
    state.currentPage = page;
    
    // Set active link class
    document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
    const activeLink = document.getElementById(`nav-${page}`);
    if (activeLink) activeLink.classList.add('active');
    
    // Set Header
    const titleMap = {
        'dashboard': 'Dashboard',
        'workspaces': 'Workspaces',
        'workspace-detail': 'Workspace Detail',
        'documents': 'Document Repositories',
        'review-queue': 'Quality Review Queue',
        'users': 'Team Accounts & Roles',
        'audit-logs': 'Audit Compliance & Logs',
        'editor': 'Document Revision Workstation'
    };
    document.getElementById('top-bar-title-text').textContent = titleMap[page] || 'DraftDash';

    const mainArea = document.getElementById('dashboard-content-area');
    if (!mainArea) { console.error('dashboard-content-area not found'); return; }
    try {
        if (page === 'dashboard')        renderDashboardView(mainArea);
        else if (page === 'workspaces')  renderWorkspacesView(mainArea);
        else if (page === 'workspace-detail') renderWorkspaceDetailView(mainArea);
        else if (page === 'documents')   renderDocumentsView(mainArea);
        else if (page === 'review-queue') renderReviewQueueView(mainArea);
        else if (page === 'users')       renderUsersView(mainArea);
        else if (page === 'audit-logs')  renderAuditLogsView(mainArea);
        else if (page === 'editor')      renderEditorView(mainArea);
    } catch(err) {
        console.error('View render error on page:', page, err);
        mainArea.innerHTML = `<div style="padding:40px; color:#ef4444; font-size:0.9rem;"><strong>Render error on page: ${page}</strong><br><pre style="margin-top:10px; font-size:0.75rem; color:#9ca3af; white-space:pre-wrap;">${err.message}</pre></div>`;
    }
};

// --- VIEW RENDERING ENGINE ---

function renderDashboardView(container) {
    if (!container) return;

    const docs     = state.documents     || [];
    const wsList   = state.workspaces    || [];
    const versions = state.documentVersions || [];
    const cycles   = state.reviewCycles  || [];
    const logs     = state.auditLogs     || [];
    const users    = state.users         || [];
    const role     = (state.user && state.user.role) || '';
    const uname    = (state.user && state.user.username) || 'User';

    const totalDocs      = docs.length;
    const draftDocs      = docs.filter(d => d && d.currentStatus === 'DRAFT').length;
    const inReviewDocs   = docs.filter(d => d && d.currentStatus === 'IN_REVIEW').length;
    const approvedDocs   = docs.filter(d => d && d.currentStatus === 'APPROVED').length;
    const rejectedDocs   = docs.filter(d => d && d.currentStatus === 'REJECTED').length;
    const pendingReviews = cycles.filter(r => r && r.decision === 'PENDING').length;
    const activeWS       = wsList.filter(w => w && w.status === 'ACTIVE').length;
    const totalVersions  = versions.length;

    const pct = (n) => totalDocs > 0 ? Math.round(n / totalDocs * 100) : 0;

    const statusBadge = (s) => {
        if (!s) return '';
        const map = { DRAFT:'#9ca3af', IN_REVIEW:'#f59e0b', APPROVED:'#10b981', REJECTED:'#ef4444' };
        const c = map[s] || '#9ca3af';
        return `<span style="font-size:0.7rem;font-weight:700;padding:2px 8px;border-radius:12px;background:${c}20;color:${c};border:1px solid ${c}40;">${s.replace('_',' ')}</span>`;
    };

    const recentActivity = role === 'PROJECT_DIRECTOR' ? logs : [
        { actionType:'LOGIN',  description:`${uname} entered collaboration workspace`, targetEntity:'Session' },
        { actionType:'UPDATE', description:'Workspace checked out successfully',        targetEntity:'Workspace' }
    ];

    container.innerHTML = `
        <!-- Stat Cards -->
        <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); margin-bottom:30px;">
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Active Workspaces</span><span class="stat-icon">&#128193;</span></div>
                <div class="stat-value">${activeWS}</div>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">${wsList.length} total</div>
            </div>
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Total Documents</span><span class="stat-icon">&#128196;</span></div>
                <div class="stat-value">${totalDocs}</div>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">${totalVersions} version commits</div>
            </div>
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Pending Reviews</span><span class="stat-icon">&#128269;</span></div>
                <div class="stat-value" style="color:var(--color-warning)">${pendingReviews}</div>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">${cycles.length} total cycles</div>
            </div>
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Role Access</span><span class="stat-icon">&#128273;</span></div>
                <div class="stat-value" style="font-size:1rem;padding-top:10px;font-weight:700;color:var(--color-primary);">${role.replace(/_/g,' ')}</div>
            </div>
        </div>

        <!-- Document Status Breakdown -->
        <div class="glass-panel" style="padding:24px; margin-bottom:28px;">
            <div class="panel-header" style="margin-bottom:18px;"><h3 style="font-size:1rem;">&#128202; Document Status Breakdown</h3></div>
            <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:16px;">
                <div style="text-align:center;padding:16px;background:rgba(156,163,175,0.08);border-radius:12px;border:1px solid rgba(156,163,175,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#9ca3af;">${draftDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;">Draft</div>
                    <div style="margin-top:8px;background:rgba(156,163,175,0.3);border-radius:4px;height:4px;"><div style="width:${pct(draftDocs)}%;background:#9ca3af;height:4px;border-radius:4px;"></div></div>
                </div>
                <div style="text-align:center;padding:16px;background:rgba(245,158,11,0.08);border-radius:12px;border:1px solid rgba(245,158,11,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#f59e0b;">${inReviewDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;">In Review</div>
                    <div style="margin-top:8px;background:rgba(245,158,11,0.2);border-radius:4px;height:4px;"><div style="width:${pct(inReviewDocs)}%;background:#f59e0b;height:4px;border-radius:4px;"></div></div>
                </div>
                <div style="text-align:center;padding:16px;background:rgba(16,185,129,0.08);border-radius:12px;border:1px solid rgba(16,185,129,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#10b981;">${approvedDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;">Approved</div>
                    <div style="margin-top:8px;background:rgba(16,185,129,0.2);border-radius:4px;height:4px;"><div style="width:${pct(approvedDocs)}%;background:#10b981;height:4px;border-radius:4px;"></div></div>
                </div>
                <div style="text-align:center;padding:16px;background:rgba(239,68,68,0.08);border-radius:12px;border:1px solid rgba(239,68,68,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#ef4444;">${rejectedDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;">Rejected</div>
                    <div style="margin-top:8px;background:rgba(239,68,68,0.2);border-radius:4px;height:4px;"><div style="width:${pct(rejectedDocs)}%;background:#ef4444;height:4px;border-radius:4px;"></div></div>
                </div>
            </div>
        </div>

        <!-- Two column: recent docs + activity -->
        <div class="dashboard-columns">
            <div class="glass-panel" style="padding:25px;">
                <div class="panel-header">
                    <h3>Recent Documents</h3>
                    <button class="btn btn-outline" style="padding:6px 12px;font-size:0.8rem;" onclick="navigate('documents')">View All</button>
                </div>
                <div class="data-table-container">
                    <table class="data-table">
                        <thead><tr><th>Title</th><th>Workspace</th><th>Status</th><th>Action</th></tr></thead>
                        <tbody>
                            ${docs.slice(0,6).map(doc => {
                                const ws = wsList.find(w => w && w.id === doc.workspaceId);
                                const title = doc.title || 'Untitled';
                                const safeTitle = title.replace(/'/g, "\\'");
                                return `<tr>
                                    <td style="font-weight:500;">${title}</td>
                                    <td style="font-size:0.8rem;color:var(--color-primary);">${ws ? ws.name : '—'}</td>
                                    <td>${statusBadge(doc.currentStatus)}</td>
                                    <td><button class="btn btn-secondary" style="padding:5px 10px;font-size:0.72rem;" onclick="openDocEditor(${doc.id},'${safeTitle}')">&#9998; Open</button></td>
                                </tr>`;
                            }).join('') || `<tr><td colspan="4" class="empty-state">No documents yet.</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="glass-panel" style="padding:25px; max-height:450px; overflow-y:auto;">
                <div class="panel-header"><h3>Recent Activity</h3></div>
                <div class="timeline">
                    ${recentActivity.slice(0,8).map(log => `
                        <div class="timeline-item">
                            <div class="timeline-marker"></div>
                            <div class="timeline-content">
                                <div style="font-weight:500;font-size:0.85rem;">${log.description || ''}</div>
                                <div class="timeline-time">${log.actionType || ''} &middot; ${log.targetEntity || log.targetId || 'System'}</div>
                            </div>
                        </div>
                    `).join('') || `<div class="empty-state">No activity tracked yet.</div>`}
                </div>
            </div>
        </div>
    `;
}





    const approvedDocs   = (state.documents || []).filter(d => d.currentStatus === 'APPROVED').length;
    const rejectedDocs   = (state.documents || []).filter(d => d.currentStatus === 'REJECTED').length;
    const pendingReviews = (state.reviewCycles || []).filter(r => r.decision === 'PENDING').length;
    const activeWS       = (state.workspaces || []).filter(w => w.status === 'ACTIVE').length;
    const totalVersions  = (state.documentVersions || []).length;

try {
    container.innerHTML = `
        <!-- Stat Cards -->
        <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); margin-bottom:30px;">
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Active Workspaces</span><span class="stat-icon">📁</span></div>
                <div class="stat-value">${activeWS}</div>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">${state.workspaces.length} total</div>
            </div>
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Total Documents</span><span class="stat-icon">📄</span></div>
                <div class="stat-value">${totalDocs}</div>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">${totalVersions} version commits</div>
            </div>
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Pending Reviews</span><span class="stat-icon">🔍</span></div>
                <div class="stat-value" style="color:var(--color-warning)">${pendingReviews}</div>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">${state.reviewCycles.length} total cycles</div>
            </div>
            <div class="glass-panel stat-card">
                <div class="stat-header"><span>Role Access</span><span class="stat-icon">🔑</span></div>
                <div class="stat-value" style="font-size:1rem;padding-top:10px;font-weight:700;color:var(--color-primary);">${state.user.role.replace(/_/g,' ')}</div>
            </div>
        </div>

        <!-- Document Status Breakdown -->
        <div class="glass-panel" style="padding:24px; margin-bottom:28px;">
            <div class="panel-header" style="margin-bottom:18px;"><h3 style="font-size:1rem;">📊 Document Status Breakdown</h3></div>
            <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:16px;">
                <div style="text-align:center; padding:16px; background:rgba(156,163,175,0.08); border-radius:12px; border:1px solid rgba(156,163,175,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#9ca3af;">${draftDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;letter-spacing:0.05em;">Draft</div>
                    <div style="margin-top:8px;background:rgba(156,163,175,0.3);border-radius:4px;height:4px;"><div style="width:${totalDocs ? Math.round(draftDocs/totalDocs*100) : 0}%;background:#9ca3af;height:4px;border-radius:4px;"></div></div>
                </div>
                <div style="text-align:center; padding:16px; background:rgba(245,158,11,0.08); border-radius:12px; border:1px solid rgba(245,158,11,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#f59e0b;">${inReviewDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;letter-spacing:0.05em;">In Review</div>
                    <div style="margin-top:8px;background:rgba(245,158,11,0.2);border-radius:4px;height:4px;"><div style="width:${totalDocs ? Math.round(inReviewDocs/totalDocs*100) : 0}%;background:#f59e0b;height:4px;border-radius:4px;"></div></div>
                </div>
                <div style="text-align:center; padding:16px; background:rgba(16,185,129,0.08); border-radius:12px; border:1px solid rgba(16,185,129,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#10b981;">${approvedDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;letter-spacing:0.05em;">Approved</div>
                    <div style="margin-top:8px;background:rgba(16,185,129,0.2);border-radius:4px;height:4px;"><div style="width:${totalDocs ? Math.round(approvedDocs/totalDocs*100) : 0}%;background:#10b981;height:4px;border-radius:4px;"></div></div>
                </div>
                <div style="text-align:center; padding:16px; background:rgba(239,68,68,0.08); border-radius:12px; border:1px solid rgba(239,68,68,0.2);">
                    <div style="font-size:1.8rem;font-weight:700;color:#ef4444;">${rejectedDocs}</div>
                    <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;text-transform:uppercase;letter-spacing:0.05em;">Rejected</div>
                    <div style="margin-top:8px;background:rgba(239,68,68,0.2);border-radius:4px;height:4px;"><div style="width:${totalDocs ? Math.round(rejectedDocs/totalDocs*100) : 0}%;background:#ef4444;height:4px;border-radius:4px;"></div></div>
                </div>
            </div>
        </div>

        <div class="dashboard-columns">
            <!-- Recent Documents -->
            <div class="glass-panel" style="padding:25px;">
                <div class="panel-header">
                    <h3>Recent Documents</h3>
                    <button class="btn btn-outline" style="padding:6px 12px; font-size:0.8rem" onclick="navigate('documents')">View All</button>
                </div>
                <div class="data-table-container">
                    <table class="data-table">
                        <thead><tr><th>Title</th><th>Workspace</th><th>Status</th><th>Action</th></tr></thead>
                        <tbody>
                            ${state.documents.slice(0,6).map(doc => {
                                const ws = state.workspaces.find(w => w.id === doc.workspaceId);
                                return `<tr>
                                    <td style="font-weight:500;">${doc.title}</td>
                                    <td style="font-size:0.8rem;color:var(--color-primary);">${ws ? ws.name : '—'}</td>
                                    <td><span class="badge badge-${doc.currentStatus.toLowerCase()}">${doc.currentStatus.replace('_',' ')}</span></td>
                                    <td><button class="btn btn-secondary" style="padding:5px 10px;font-size:0.72rem;" onclick="openDocEditor(${doc.id},'${doc.title.replace(/'/g,"\\'")}')">✏️ Open</button></td>
                                </tr>`;
                            }).join('') || `<tr><td colspan="4" class="empty-state">No documents yet.</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Recent Activity -->
            <div class="glass-panel" style="padding:25px; max-height:450px; overflow-y:auto;">
                <div class="panel-header"><h3>Recent Activity</h3></div>
                <div class="timeline">
                    ${((state.user.role === 'PROJECT_DIRECTOR' ? (state.auditLogs||[]) : getSimulatedAuditLogs())).slice(0,8).map(log => `
                        <div class="timeline-item">
                            <div class="timeline-marker"></div>
                            <div class="timeline-content">
                                <div style="font-weight:500;font-size:0.85rem">${log.description}</div>
                                <div class="timeline-time">${log.actionType} · Entity: ${log.targetEntity || log.targetId}</div>
                            </div>
                        </div>
                    `).join('') || `<div class="empty-state">No activity tracked yet.</div>`}
                </div>
            </div>
        </div>
    `;
    } catch(e) {
        console.error('Dashboard render error:', e);
        // container not in scope — expected
    }
// end orphaned block
// Creators/Reviewers see filtered audits locally
function getSimulatedAuditLogs() {
    return [
        { id: 1, actionType: 'LOGIN', targetId: 2, description: `${state.user.username} entered collaboration workspace` },
        { id: 2, actionType: 'UPDATE', targetId: 1, description: 'Workspace checked out successfully' }
    ];
}

// --- WORKSPACES CONTROLLER UI ---

function renderWorkspacesView(container) {
    const isDirector = state.user.role === 'PROJECT_DIRECTOR';
    // Filter workspaces by which doc statuses they contain
    const activeFilter = state.selectedWsDocFilter || null;

    const wsStatusConfig = [
        { key: 'ACTIVE',   color: '#10b981', bg: 'rgba(16,185,129,0.10)', icon: '📂', label: 'Active'   },
        { key: 'INACTIVE', color: '#f59e0b', bg: 'rgba(245,158,11,0.10)', icon: '⏸️',  label: 'Inactive' },
        { key: 'ARCHIVED', color: '#6b7280', bg: 'rgba(107,114,128,0.10)',icon: '📦', label: 'Archived' }
    ];
    const docFilters = [
        { key: null,        label: 'All Workspaces',  color: '#6366f1' },
        { key: 'DRAFT',     label: 'Has Drafts',      color: '#9ca3af' },
        { key: 'IN_REVIEW', label: 'Has In-Review',   color: '#f59e0b' },
        { key: 'APPROVED',  label: 'Has Approved',    color: '#10b981' },
        { key: 'REJECTED',  label: 'Has Rejected',    color: '#ef4444' }
    ];

    // Apply filter
    const filteredWS = activeFilter
        ? state.workspaces.filter(ws => state.documents.some(d => d.workspaceId === ws.id && d.currentStatus === activeFilter))
        : state.workspaces;

    container.innerHTML = `
        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
            <div>
                <h3 style="font-size:1.15rem; font-weight:700; display:flex; align-items:center; gap:8px;">
                    <span style="background:rgba(245,158,11,0.15); border:1px solid rgba(245,158,11,0.3); border-radius:8px; padding:6px 10px; font-size:1.1rem;">🗂️</span>
                    Project Workspaces
                </h3>
                <p style="font-size:0.8rem; color:var(--text-muted); margin-top:4px;">${state.workspaces.length} workspace folders — each workspace holds related documents</p>
            </div>
            ${isDirector ? `<button class="btn btn-primary" onclick="openWorkspaceModal()" style="padding:9px 18px; font-size:0.9rem; width:auto;">➕ New Workspace</button>` : ''}
        </div>

        <!-- Filter by document status inside workspace -->
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:24px; padding:14px 18px; background:rgba(245,158,11,0.04); border:1px solid rgba(245,158,11,0.15); border-radius:12px;">
            <span style="font-size:0.72rem; color:#f59e0b; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; margin-right:4px;">🔍 Filter by Doc Status</span>
            ${docFilters.map(f => {
                const count = f.key
                    ? state.workspaces.filter(ws => state.documents.some(d => d.workspaceId === ws.id && d.currentStatus === f.key)).length
                    : state.workspaces.length;
                const sel = activeFilter === f.key;
                return `<button onclick="setWsDocFilter(${f.key ? '\'' + f.key + '\'' : 'null'})"
                    style="padding:6px 14px; border-radius:20px; border:1px solid ${sel ? f.color : 'var(--border-color)'}; background:${sel ? f.color + '22' : 'transparent'}; color:${sel ? f.color : 'var(--text-secondary)'}; font-size:0.78rem; font-weight:600; cursor:pointer; transition:all 0.2s;">
                    ${f.label} <span style="background:rgba(255,255,255,0.1); border-radius:20px; padding:1px 6px; font-size:0.7rem;">${count}</span>
                </button>`;
            }).join('')}
        </div>

        <!-- Workspace cards grid -->
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(330px,1fr)); gap:18px;">
            ${filteredWS.map(ws => {
                const sc = wsStatusConfig.find(s => s.key === ws.status) || wsStatusConfig[0];
                const docs = state.documents.filter(d => d.workspaceId === ws.id);
                const byStatus = {
                    DRAFT:     docs.filter(d => d.currentStatus === 'DRAFT').length,
                    IN_REVIEW: docs.filter(d => d.currentStatus === 'IN_REVIEW').length,
                    APPROVED:  docs.filter(d => d.currentStatus === 'APPROVED').length,
                    REJECTED:  docs.filter(d => d.currentStatus === 'REJECTED').length
                };
                const usagePct = ws.capacityLimit > 0 ? Math.min(100, Math.round(docs.length / ws.capacityLimit * 100)) : 0;

                return `
                <div style="background:linear-gradient(135deg, rgba(245,158,11,0.06) 0%, rgba(30,41,59,0.8) 100%); border:1px solid rgba(245,158,11,0.18); border-left:5px solid ${sc.color}; border-radius:14px; overflow:hidden; display:flex; flex-direction:column; transition:all 0.22s ease; cursor:default;"
                    onmouseover="this.style.transform='translateY(-3px)'; this.style.boxShadow='0 14px 40px rgba(0,0,0,0.45)'; this.style.borderColor='rgba(245,158,11,0.45)'"
                    onmouseout="this.style.transform=''; this.style.boxShadow=''; this.style.borderColor='rgba(245,158,11,0.18)'">

                    <div style="padding:18px 18px 14px;">
                        <!-- Folder header -->
                        <div style="display:flex; align-items:flex-start; gap:12px; margin-bottom:12px;">
                            <div style="font-size:2rem; line-height:1;">${sc.icon}</div>
                            <div style="flex:1; min-width:0;">
                                <div style="font-weight:800; color:#fff; font-size:1rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${ws.name || 'Unnamed Workspace'}</div>
                                <div style="display:flex; align-items:center; gap:6px; margin-top:3px;">
                                    <span style="font-size:0.68rem; font-weight:700; color:${sc.color}; text-transform:uppercase; letter-spacing:0.07em;">${sc.label}</span>
                                    <span style="font-size:0.68rem; color:var(--text-muted);">· ${docs.length} docs</span>
                                </div>
                            </div>
                            <div style="text-align:right; flex-shrink:0;">
                                <div style="font-size:1.5rem; font-weight:800; color:${sc.color};">${docs.length}</div>
                                <div style="font-size:0.65rem; color:var(--text-muted);">files</div>
                            </div>
                        </div>

                        <!-- Description -->
                        <div style="font-size:0.8rem; color:var(--text-secondary); line-height:1.5; margin-bottom:12px; min-height:36px;">${ws.description || 'No description.'}</div>

                        <!-- Document status breakdown pills -->
                        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
                            ${byStatus.DRAFT     > 0 ? `<span style="font-size:0.68rem; background:rgba(156,163,175,0.15); border:1px solid rgba(156,163,175,0.25); color:#9ca3af; padding:2px 8px; border-radius:20px; font-weight:600;">${byStatus.DRAFT} Draft</span>` : ''}
                            ${byStatus.IN_REVIEW > 0 ? `<span style="font-size:0.68rem; background:rgba(245,158,11,0.15); border:1px solid rgba(245,158,11,0.25); color:#f59e0b; padding:2px 8px; border-radius:20px; font-weight:600;">${byStatus.IN_REVIEW} In Review</span>` : ''}
                            ${byStatus.APPROVED  > 0 ? `<span style="font-size:0.68rem; background:rgba(16,185,129,0.15); border:1px solid rgba(16,185,129,0.25); color:#10b981; padding:2px 8px; border-radius:20px; font-weight:600;">${byStatus.APPROVED} Approved</span>` : ''}
                            ${byStatus.REJECTED  > 0 ? `<span style="font-size:0.68rem; background:rgba(239,68,68,0.15); border:1px solid rgba(239,68,68,0.25); color:#ef4444; padding:2px 8px; border-radius:20px; font-weight:600;">${byStatus.REJECTED} Rejected</span>` : ''}
                            ${docs.length === 0  ? `<span style="font-size:0.68rem; color:var(--text-muted);">Empty folder</span>` : ''}
                        </div>

                        <!-- Capacity bar -->
                        <div>
                            <div style="display:flex; justify-content:space-between; font-size:0.68rem; color:var(--text-muted); margin-bottom:4px;">
                                <span>Storage used</span><span>${docs.length} / ${ws.capacityLimit} (${usagePct}%)</span>
                            </div>
                            <div style="background:rgba(255,255,255,0.06); border-radius:4px; height:4px;">
                                <div style="width:${usagePct}%; background:${sc.color}; height:4px; border-radius:4px;"></div>
                            </div>
                        </div>
                    </div>

                    <!-- Action footer -->
                    <div style="border-top:1px solid rgba(245,158,11,0.12); display:flex; margin-top:auto;">
                        <button onclick="openWorkspaceDetail(${ws.id})"
                            style="flex:1; padding:11px; background:transparent; border:none; color:#f59e0b; font-size:0.82rem; font-weight:700; cursor:pointer; transition:all 0.2s; display:flex; align-items:center; justify-content:center; gap:6px;"
                            onmouseover="this.style.background='rgba(245,158,11,0.08)'"
                            onmouseout="this.style.background='transparent'">
                            📂 Open Workspace
                        </button>
                        ${isDirector ? `
                        <button onclick="openWorkspaceModal(${ws.id})"
                            style="padding:11px 14px; background:transparent; border:none; border-left:1px solid rgba(245,158,11,0.12); color:var(--text-secondary); font-size:0.82rem; cursor:pointer; transition:all 0.2s;"
                            onmouseover="this.style.background='rgba(255,255,255,0.04)'; this.style.color='#fff'"
                            onmouseout="this.style.background='transparent'; this.style.color='var(--text-secondary)'">✏️</button>
                        <button onclick="deleteWorkspace(${ws.id})"
                            style="padding:11px 14px; background:transparent; border:none; border-left:1px solid rgba(245,158,11,0.12); color:#ef4444; font-size:0.82rem; cursor:pointer; transition:all 0.2s;"
                            onmouseover="this.style.background='rgba(239,68,68,0.08)'"
                            onmouseout="this.style.background='transparent'">🗑️</button>` : ''}
                    </div>
                </div>`;
            }).join('') || `
                <div style="grid-column:1/-1; text-align:center; padding:60px 20px;">
                    <div style="font-size:2.5rem; margin-bottom:12px;">📁</div>
                    <div style="font-size:1rem; color:var(--text-secondary); margin-bottom:6px;">${activeFilter ? 'No workspaces match this filter' : 'No workspaces yet'}</div>
                    <div style="font-size:0.85rem; color:var(--text-muted);">${isDirector ? 'Click ➕ New Workspace to create one.' : 'Ask your Project Director to create a workspace.'}</div>
                </div>`
            }
        </div>
    `;
}

window.setWsDocFilter = function(status) {
    state.selectedWsDocFilter = status;
    navigate('workspaces');
};

window.openWorkspaceDocs = function(workspaceId) {
    state.selectedWorkspaceFilter = workspaceId;
    navigate('documents');
};

// Workspace Dialog Modal logic
window.openWorkspaceModal = function(id = null) {
    const modal = document.getElementById('modal-container');
    const ws = id ? state.workspaces.find(w => w.id === id) : null;
    
    modal.innerHTML = `
        <div class="modal-overlay">
            <div class="glass-panel modal-content">
                <div class="modal-header">
                    <h3>${ws ? 'Edit Workspace' : 'Create New Workspace'}</h3>
                    <button class="close-btn" onclick="closeModal()">×</button>
                </div>
                <form id="workspace-form">
                    <div class="form-group">
                        <label>Workspace Name</label>
                        <input type="text" id="ws-name" class="input-field" value="${ws ? ws.name : ''}" placeholder="e.g. Technical Specifications" required minlength="3">
                    </div>
                    <div class="form-group">
                        <label>Description</label>
                        <textarea id="ws-desc" class="input-field" style="height:80px; resize:none;" placeholder="Purpose of this workspace..." required minlength="10">${ws ? ws.description : ''}</textarea>
                    </div>
                    <div class="form-group">
                        <label>Capacity Limit (Files)</label>
                        <input type="number" id="ws-capacity" class="input-field" value="${ws ? ws.capacityLimit : 100}" min="1" max="10000" required>
                    </div>
                    <div class="form-group">
                        <label>Status</label>
                        <select id="ws-status" class="input-field" style="background:#161f30; color:#fff;">
                            <option value="ACTIVE" ${ws && ws.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
                            <option value="INACTIVE" ${ws && ws.status === 'INACTIVE' ? 'selected' : ''}>INACTIVE</option>
                            <option value="ARCHIVED" ${ws && ws.status === 'ARCHIVED' ? 'selected' : ''}>ARCHIVED</option>
                        </select>
                    </div>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                        <button type="submit" class="btn btn-primary">${ws ? 'Save Changes' : 'Create Space'}</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    modal.style.display = 'block';
    
    document.getElementById('workspace-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            name: document.getElementById('ws-name').value,
            description: document.getElementById('ws-desc').value,
            capacityLimit: parseInt(document.getElementById('ws-capacity').value),
            status: document.getElementById('ws-status').value
        };
        
        try {
            if (ws) {
                await apiCall(`/updateworkspace/${ws.id}`, { method: 'PUT', body: JSON.stringify(payload) });
                showToast("Workspace updated successfully");
            } else {
                await apiCall('/createworkspace', { method: 'POST', body: JSON.stringify(payload) });
                showToast("Workspace created successfully");
            }
            closeModal();
            loadDataAndRender();
        } catch (err) {
            console.error(err);
        }
    });
};

window.deleteWorkspace = async function(id) {
    if (!confirm("Are you sure you want to permanently delete this workspace and clear its metadata?")) return;
    try {
        await apiCall(`/deleteworkspace/${id}`, { method: 'DELETE' });
        showToast("Workspace deleted");
        loadDataAndRender();
    } catch (err) {
        console.error(err);
    }
};

window.closeModal = function() {
    document.getElementById('modal-container').style.display = 'none';
};

// --- DOCUMENTS CONTROLLER UI ---

function renderDocumentsView(container) {
    const isCreator = state.user.role === 'CONTENT_CREATOR' || state.user.role === 'PROJECT_DIRECTOR';

    // Apply both filters
    let filteredDocs = state.selectedStatusFilter
        ? state.documents.filter(d => d.currentStatus === state.selectedStatusFilter)
        : state.documents;

    const statusConfig = [
        { key: 'DRAFT',             label: 'Draft',             color: '#9ca3af', bg: 'rgba(156,163,175,0.15)' },
        { key: 'IN_REVIEW',         label: 'In Review',         color: '#f59e0b', bg: 'rgba(245,158,11,0.15)'  },
        { key: 'APPROVED',          label: 'Approved',          color: '#10b981', bg: 'rgba(16,185,129,0.15)'  },
        { key: 'REJECTED',          label: 'Rejected',          color: '#ef4444', bg: 'rgba(239,68,68,0.15)'   }
    ];

    container.innerHTML = `
        <div class="panel-header" style="margin-bottom:20px;">
            <div>
                <h3 style="font-size:1.15rem; font-weight:700;">📄 Documents</h3>
                <p style="font-size:0.8rem; color:var(--text-muted); margin-top:3px;">${state.documents.length} total document${state.documents.length !== 1 ? 's' : ''} across all workspaces</p>
            </div>
            ${isCreator ? `<button class="btn btn-primary" onclick="openDocumentModal()" style="padding:9px 18px; font-size:0.9rem; width:auto;">➕ New Document</button>` : ''}
        </div>

        <!-- Status Filter Bar -->
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:28px; padding:16px 20px; background:rgba(255,255,255,0.02); border:1px solid var(--border-color); border-radius:12px;">
            <span style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.08em; font-weight:700; margin-right:4px;">Filter by Status</span>
            <button onclick="setStatusFilter(null)" style="padding:7px 16px; border-radius:20px; border:1px solid ${!state.selectedStatusFilter ? 'var(--color-primary)' : 'var(--border-color)'}; background:${!state.selectedStatusFilter ? 'rgba(99,102,241,0.15)' : 'transparent'}; color:${!state.selectedStatusFilter ? 'var(--color-primary)' : 'var(--text-secondary)'}; font-size:0.8rem; font-weight:600; cursor:pointer; transition:all 0.2s;">
                All <span style="background:rgba(255,255,255,0.1); border-radius:20px; padding:1px 7px; font-size:0.72rem; margin-left:4px;">${state.documents.length}</span>
            </button>
            ${statusConfig.map(s => `
                <button onclick="setStatusFilter('${s.key}')" style="padding:7px 16px; border-radius:20px; border:1px solid ${state.selectedStatusFilter === s.key ? s.color : 'var(--border-color)'}; background:${state.selectedStatusFilter === s.key ? s.bg : 'transparent'}; color:${state.selectedStatusFilter === s.key ? s.color : 'var(--text-secondary)'}; font-size:0.8rem; font-weight:600; cursor:pointer; transition:all 0.2s;">
                    ${s.label} <span style="background:rgba(255,255,255,0.1); border-radius:20px; padding:1px 7px; font-size:0.72rem; margin-left:4px;">${state.documents.filter(d => d.currentStatus === s.key).length}</span>
                </button>
            `).join('')}
        </div>

        <!-- Document Cards Grid -->
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(310px, 1fr)); gap:20px;">
            ${filteredDocs.map(doc => {
                const ws = state.workspaces.find(w => w.id === doc.workspaceId);
                const sc = statusConfig.find(s => s.key === doc.currentStatus) || statusConfig[0];
                const versionCount = state.documentVersions.filter(v => v.documentId === doc.id).length;
                return `
                <div class="glass-panel" style="padding:0; border-left:4px solid ${sc.color}; display:flex; flex-direction:column; overflow:hidden; transition:transform 0.2s ease, box-shadow 0.2s ease;"
                    onmouseover="this.style.transform='translateY(-3px)'; this.style.boxShadow='0 16px 40px rgba(0,0,0,0.45)'"
                    onmouseout="this.style.transform=''; this.style.boxShadow=''">

                    <div style="padding:20px 20px 14px 20px;">
                        <!-- Status badge top right -->
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px;">
                            <span style="font-size:0.7rem; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:${sc.color}; background:${sc.bg}; padding:3px 10px; border-radius:20px; border:1px solid ${sc.color}40;">
                                ${sc.label}
                            </span>
                            <span style="font-size:0.72rem; color:var(--text-muted);">v${versionCount} commit${versionCount !== 1 ? 's' : ''}</span>
                        </div>

                        <!-- Document title -->
                        <div style="font-weight:700; color:#fff; font-size:1rem; line-height:1.4; margin-bottom:12px;">${doc.title}</div>

                        <!-- Workspace tag -->
                        <div style="display:inline-flex; align-items:center; gap:6px; background:rgba(99,102,241,0.08); border:1px solid rgba(99,102,241,0.2); border-radius:8px; padding:4px 10px; font-size:0.75rem; color:var(--color-primary); font-weight:600;">
                            📁 ${ws ? ws.name : '— No Workspace —'}
                        </div>
                    </div>

                    <!-- Card footer actions -->
                    <div style="display:flex; gap:0; border-top:1px solid var(--border-color); margin-top:auto;">
                        <button onclick="openDocEditor(${doc.id}, '${doc.title.replace(/'/g, "\\'")}')"
                            style="flex:1; padding:12px; background:transparent; border:none; color:var(--text-secondary); font-size:0.82rem; font-weight:600; cursor:pointer; transition:all 0.2s;"
                            onmouseover="this.style.background='rgba(255,255,255,0.04)'; this.style.color='#fff'"
                            onmouseout="this.style.background='transparent'; this.style.color='var(--text-secondary)'">
                            ✏️ Open Editor
                        </button>
                        ${isCreator ? `
                        <button onclick="deleteDocument(${doc.id})"
                            style="padding:12px 16px; background:transparent; border:none; border-left:1px solid var(--border-color); color:#ef4444; font-size:0.82rem; cursor:pointer; transition:all 0.2s;"
                            onmouseover="this.style.background='rgba(239,68,68,0.08)'"
                            onmouseout="this.style.background='transparent'">
                            🗑️
                        </button>` : ''}
                    </div>
                </div>
            `}).join('') || `
                <div style="grid-column:1/-1; text-align:center; padding:60px 20px;">
                    <div style="font-size:2.5rem; margin-bottom:12px;">📄</div>
                    <div style="font-size:1rem; color:var(--text-secondary); margin-bottom:6px;">
                        No ${state.selectedStatusFilter ? state.selectedStatusFilter.replace('_', ' ').toLowerCase() : ''} documents found
                    </div>
                    <div style="font-size:0.85rem; color:var(--text-muted);">
                        ${isCreator ? 'Click ➕ New Document to create one.' : 'No documents have been created yet.'}
                    </div>
                </div>
            `}
        </div>
    `;
}

window.setStatusFilter = function(status) {
    state.selectedStatusFilter = status;
    renderDocumentsView(document.getElementById('dashboard-content-area'));
};

window.setWorkspaceFilter = function(workspaceId) {
    state.selectedWorkspaceFilter = workspaceId;
    navigate('documents');
};

window.openDocumentModal = function() {
    const modal = document.getElementById('modal-container');
    const activeWorkspaces = state.workspaces.filter(w => w.status === 'ACTIVE');

    if (activeWorkspaces.length === 0) {
        showToast("Please create an ACTIVE Workspace first before adding documents.", "error");
        return;
    }

    modal.innerHTML = `
        <div class="modal-overlay">
            <div class="glass-panel modal-content">
                <div class="modal-header">
                    <h3>Create New Document</h3>
                    <button class="close-btn" onclick="closeModal()">×</button>
                </div>
                <form id="document-form">
                    <div class="form-group">
                        <label>Select Workspace</label>
                        <select id="doc-workspace" class="input-field" style="background:#161f30; color:#fff;" required>
                            <option value="">— Choose a Workspace —</option>
                            ${activeWorkspaces.map(ws => `
                                <option value="${ws.id}" ${state.selectedWorkspaceFilter === ws.id ? 'selected' : ''}>${ws.name}</option>
                            `).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Document Title</label>
                        <input type="text" id="doc-title" class="input-field" placeholder="e.g. API Specification Draft v1" required minlength="10" maxlength="200">
                    </div>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                        <button type="submit" class="btn btn-primary">Create Draft</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    modal.style.display = 'block';
    
    document.getElementById('document-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const workspaceId = parseInt(document.getElementById('doc-workspace').value);
        if (!workspaceId) {
            showToast("Please select a workspace.", "error");
            return;
        }
        const payload = {
            title: document.getElementById('doc-title').value,
            currentStatus: 'DRAFT',
            workspaceId: workspaceId
        };
        
        try {
            const newDoc = await apiCall('/createdocument', { method: 'POST', body: JSON.stringify(payload) });
            showToast("Document created in workspace successfully!");
            closeModal();
            state.selectedWorkspaceFilter = workspaceId;
            loadDataAndRender();
            setTimeout(() => {
                openDocEditor(newDoc.id, newDoc.title);
            }, 500);
        } catch (err) {
            console.error(err);
        }
    });
};

window.deleteDocument = async function(id) {
    if (!confirm("Are you sure you want to permanently delete this document along with its complete version histories?")) return;
    try {
        await apiCall(`/deletedocument/${id}`, { method: 'DELETE' });
        showToast("Document deleted successfully");
        loadDataAndRender();
    } catch (err) {
        console.error(err);
    }
};

// --- DOCUMENT EDITOR & VERSIONING WORKSTATION ---

window.openDocEditor = function(id, title) {
    state.currentDocumentId = id;
    state.currentDocumentTitle = title;
    
    // Load existing versions for this document
    const vers = state.documentVersions.filter(v => v.documentId === id);
    if (vers.length > 0) {
        // Load latest version content
        const latest = vers.reduce((prev, current) => (prev.versionNumber > current.versionNumber) ? prev : current);
        state.editorContent = latest.contentDelta;
    } else {
        state.editorContent = '';
    }
    
    navigate('editor');
};

function renderEditorView(container) {
    const doc = state.documents.find(d => d.id === state.currentDocumentId);
    if (!doc) {
        container.innerHTML = `<div class="empty-state">No document selected. Go back to <a href="#" onclick="navigate('documents')">Documents</a></div>`;
        return;
    }
    
    // Filter versions and review cycles
    const versions = state.documentVersions.filter(v => v.documentId === doc.id)
        .sort((a, b) => b.versionNumber - a.versionNumber);
        
    const latestVersion = versions[0];
    
    // Find active review cycle for latest version
    const activeCycle = latestVersion ? state.reviewCycles.find(c => c.versionId === latestVersion.id) : null;
    
    const isCreator = state.user.role === 'CONTENT_CREATOR' || state.user.role === 'PROJECT_DIRECTOR';
    
    let reviewStatusBar = '';
    if (activeCycle) {
        const cls = activeCycle.decision.toLowerCase();
        reviewStatusBar = `
            <div class="glass-panel review-card ${cls}" style="margin-bottom:15px;">
                <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
                    <strong>QA Review decision: <span class="badge badge-${cls}">${activeCycle.decision}</span></strong>
                    <span style="font-size:0.75rem; color:var(--text-muted);">Assigned Reviewer ID: ${activeCycle.assignedReviewerId}</span>
                </div>
                <div style="font-size:0.85rem; color:var(--text-secondary); line-height:1.4;">
                    "${activeCycle.feedbackNotes}"
                </div>
            </div>
        `;
    }
    
    container.innerHTML = `
        <div style="margin-bottom:20px; display:flex; justify-content:space-between; align-items:center;">
            <div>
                <a href="#" onclick="navigate('documents')" style="color:var(--color-primary); text-decoration:none; font-size:0.85rem; font-weight:600;">← BACK TO REPOSITORY</a>
                <h3 style="font-size:1.4rem; margin-top:5px; color:#fff;">${doc.title}</h3>
            </div>
            <div>
                <span class="badge badge-${doc.currentStatus.toLowerCase()}" style="padding:6px 12px; font-size:0.8rem;">
                    Status: ${doc.currentStatus.replace('_', ' ')}
                </span>
            </div>
        </div>
        
        <div class="editor-layout">
            <!-- Left: Workspace Editor area -->
            <div class="editor-panel">
                ${reviewStatusBar}
                <textarea id="doc-editor-textarea" class="editor-textarea" ${!isCreator ? 'disabled' : ''} placeholder="Write document contents here...">${state.editorContent}</textarea>
                
                ${isCreator ? `
                    <div style="display:flex; gap:15px; background: rgba(255,255,255,0.01); padding: 15px; border-radius: 12px; border: 1px solid var(--border-color)">
                        <input type="text" id="ver-commit-message" class="input-field" placeholder="Commit message (e.g. added API endpoints list)" style="flex:1">
                        <button class="btn btn-primary" onclick="commitVersion()" style="width: auto;">💾 Commit Version</button>
                    </div>
                ` : '<div style="color:var(--text-muted); font-size:0.85rem;">Reviewers have read-only access to write controls.</div>'}
            </div>
            
            <!-- Right: Version History timeline & QA options -->
            <div class="editor-sidebar">
                <!-- Submit review trigger for Creators -->
                ${isCreator && latestVersion && (!activeCycle || activeCycle.decision === 'CHANGES_REQUESTED') ? `
                    <div class="glass-panel" style="padding:20px;">
                        <h4 style="font-weight:600; margin-bottom:12px; font-size:0.95rem;">Initiate Quality Review</h4>
                        <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:15px;">Send the latest committed version (v${latestVersion.versionNumber}) to the Review Queue.</p>
                        
                        <div class="form-group">
                            <label>Assign Quality Reviewer</label>
                            <select id="reviewer-select" class="input-field" style="background:#161f30; color:#fff; padding:8px 12px;">
                                ${state.users.filter(u => u.role === 'QUALITY_REVIEWER').map(u => `
                                    <option value="${u.id}">${u.username} (${u.email})</option>
                                `).join('') || `<option value="3">Reviewer Bob (Default)</option>`}
                            </select>
                        </div>
                        <button class="btn btn-success" onclick="submitForReview(${latestVersion.id})" style="width:100%;">
                            🚀 Submit for Review
                        </button>
                    </div>
                ` : ''}
                
                <!-- Version Timeline History -->
                <div class="glass-panel" style="padding:20px; flex:1; display:flex; flex-direction:column; overflow-y:auto;">
                    <h4 style="font-weight:600; margin-bottom:15px; font-size:0.95rem; border-bottom: 1px solid var(--border-color); padding-bottom:10px;">Commit History</h4>
                    <div class="timeline" style="margin-top:10px;">
                        ${versions.map(v => `
                            <div class="timeline-item">
                                <div class="timeline-marker" style="background: ${v.versionNumber === (latestVersion ? latestVersion.versionNumber : 0) ? 'var(--color-primary)' : 'var(--text-muted)'}"></div>
                                <div class="timeline-content">
                                    <div style="font-weight:600; color:#fff;">v${v.versionNumber}</div>
                                    <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:2px;">"${v.commitMessage}"</div>
                                    <div class="timeline-time" style="display:flex; justify-content:space-between; margin-top:4px;">
                                        <span>Author ID: ${v.authorId}</span>
                                        <a href="#" style="color:var(--color-info); text-decoration:none; font-weight:600;" onclick="loadVersionContent(${v.id})">Load Content</a>
                                    </div>
                                </div>
                            </div>
                        `).join('') || `<div class="empty-state">No version commits submitted yet.</div>`}
                    </div>
                </div>
            </div>
        </div>
    `;
}

window.loadVersionContent = function(verId) {
    const ver = state.documentVersions.find(v => v.id === verId);
    if (ver) {
        state.editorContent = ver.contentDelta;
        document.getElementById('doc-editor-textarea').value = ver.contentDelta;
        showToast(`Loaded version v${ver.versionNumber} into viewport`);
    }
};

window.commitVersion = async function() {
    const text = document.getElementById('doc-editor-textarea').value;
    const msg = document.getElementById('ver-commit-message').value;
    
    if (!text || text.length < 10) {
        showToast("Document delta content is too short (must be at least 10 chars)", "error");
        return;
    }
    if (!msg || msg.length < 5) {
        showToast("Commit message must be descriptive (at least 5 chars)", "error");
        return;
    }
    
    const payload = {
        documentId: state.currentDocumentId,
        contentDelta: text,
        commitMessage: msg,
        authorId: state.user.id || 2
    };
    
    try {
        await apiCall('/createdocumentversion', { method: 'POST', body: JSON.stringify(payload) });
        showToast("Revision committed successfully!");
        
        // Reload details
        const refreshedVersions = await apiCall('/getalldocumentversion').catch(() => []);
        state.documentVersions = refreshedVersions;
        
        // Reload docs to fetch updated status
        const refreshedDocs = await apiCall('/getalldocuments').catch(() => []);
        state.documents = refreshedDocs;
        
        openDocEditor(state.currentDocumentId, state.currentDocumentTitle);
    } catch (err) {
        console.error(err);
    }
};

window.submitForReview = async function(versionId) {
    const revId = document.getElementById('reviewer-select').value;
    const payload = {
        versionId: versionId,
        assignedReviewerId: parseInt(revId),
        feedbackNotes: "Sent to queue. Please evaluate draft specification changes.",
        decision: 'PENDING'
    };
    
    try {
        await apiCall('/createreviewcycle', { method: 'POST', body: JSON.stringify(payload) });
        showToast("Submitted to Reviewer queue successfully!");
        
        // Reload everything
        loadDataAndRender();
    } catch (err) {
        console.error(err);
    }
};

// --- QUALITY REVIEW QUEUE UI ---

function renderReviewQueueView(container) {
    const isDirector = state.user.role === 'PROJECT_DIRECTOR';
    const isReviewer  = state.user.role === 'QUALITY_REVIEWER';

    const allReviews = state.reviewCycles
        .filter(r => isDirector || r.assignedReviewerId === (state.user.id || 3))
        .sort((a, b) => b.id - a.id);

    const pendingCount = allReviews.filter(r => r.decision === 'PENDING').length;
    const decidedCount = allReviews.filter(r => r.decision !== 'PENDING').length;

    // For workspace browse: find IN_REVIEW docs in selected workspace
    const wsBrowseDocs = state.selectedReviewWorkspace
        ? state.documents.filter(d => d.workspaceId === state.selectedReviewWorkspace && d.currentStatus === 'IN_REVIEW')
        : [];

    container.innerHTML = `
        <div class="panel-header" style="margin-bottom:20px;">
            <div>
                <h3 style="font-size:1.15rem; font-weight:700;">🔍 Review Queue</h3>
                <p style="font-size:0.8rem; color:var(--text-muted); margin-top:3px;">${allReviews.length} total · ${pendingCount} awaiting decision · ${decidedCount} decided</p>
            </div>
        </div>

        <!-- How it works banner -->
        ${isReviewer ? `
        <div style="background:rgba(99,102,241,0.07); border:1px solid rgba(99,102,241,0.2); border-radius:12px; padding:16px 20px; margin-bottom:24px; display:flex; gap:16px; align-items:flex-start;">
            <div style="font-size:1.5rem;">ℹ️</div>
            <div style="font-size:0.85rem; color:var(--text-secondary); line-height:1.6;">
                <strong style="color:#fff;">How Review Works:</strong><br>
                1. A <em>Content Creator</em> writes a document, commits a version, and clicks <strong>Submit for Review</strong>.<br>
                2. The review appears in your queue below (assigned to you).<br>
                3. Click <strong>✏️ Evaluate</strong> to read the content diff, write feedback, and choose:<br>
                &nbsp;&nbsp;&nbsp;✅ <strong>APPROVED</strong> — document accepted, marked approved, creator is notified.<br>
                &nbsp;&nbsp;&nbsp;🔄 <strong>CHANGES REQUESTED</strong> — bounced back to creator for revision.<br>
                &nbsp;&nbsp;&nbsp;❌ <strong>REJECTED</strong> — document closed/rejected.<br>
                4. Alternatively, use <strong>📁 Browse by Workspace</strong> below to find IN_REVIEW documents directly.
            </div>
        </div>` : ''}

        <!-- REVIEWER WORKSPACE BROWSE SECTION -->
        ${isReviewer ? `
        <div class="glass-panel" style="padding:22px; margin-bottom:28px; border:1px solid rgba(6,182,212,0.25);">
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px;">
                <span style="font-size:1.1rem;">📁</span>
                <div>
                    <div style="font-weight:700; color:#fff; font-size:0.95rem;">Browse by Workspace</div>
                    <div style="font-size:0.78rem; color:var(--text-muted); margin-top:2px;">Select a workspace to see all documents awaiting your review</div>
                </div>
            </div>

            <!-- Workspace selector tabs -->
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:${state.selectedReviewWorkspace ? '20px' : '0'};">
                ${state.workspaces.map(ws => {
                    const inReviewCount = state.documents.filter(d => d.workspaceId === ws.id && d.currentStatus === 'IN_REVIEW').length;
                    const isSelected = state.selectedReviewWorkspace === ws.id;
                    return `<button onclick="setReviewWorkspace(${ws.id})"
                        style="padding:7px 14px; border-radius:20px; border:1px solid ${isSelected ? '#06b6d4' : 'var(--border-color)'}; background:${isSelected ? 'rgba(6,182,212,0.12)' : 'transparent'}; color:${isSelected ? '#06b6d4' : 'var(--text-secondary)'}; font-size:0.8rem; font-weight:600; cursor:pointer; transition:all 0.2s;">
                        ${ws.name}
                        <span style="background:rgba(255,255,255,0.1); border-radius:20px; padding:1px 7px; font-size:0.72rem; margin-left:4px; color:${inReviewCount > 0 ? '#f59e0b' : 'inherit'}">${inReviewCount} pending</span>
                    </button>`;
                }).join('') || '<span style="font-size:0.82rem; color:var(--text-muted);">No workspaces available.</span>'}
            </div>

            <!-- IN_REVIEW document cards for selected workspace -->
            ${state.selectedReviewWorkspace ? `
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(280px,1fr)); gap:14px;">
                ${wsBrowseDocs.map(doc => {
                    const versions = state.documentVersions.filter(v => v.documentId === doc.id).sort((a,b) => b.versionNumber - a.versionNumber);
                    const latestVer = versions[0];
                    const pendingCycle = latestVer ? state.reviewCycles.find(c => c.versionId === latestVer.id && c.decision === 'PENDING') : null;
                    return `
                    <div class="glass-panel" style="padding:0; border-left:4px solid #f59e0b; overflow:hidden;">
                        <div style="padding:16px;">
                            <div style="font-weight:700; color:#fff; font-size:0.9rem; margin-bottom:6px; line-height:1.4;">${doc.title}</div>
                            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
                                ${latestVer ? `<span style="font-size:0.7rem; background:rgba(255,255,255,0.06); padding:2px 8px; border-radius:20px; color:var(--text-secondary);">v${latestVer.versionNumber}</span>` : ''}
                                ${pendingCycle ? `<span style="font-size:0.7rem; background:rgba(99,102,241,0.12); padding:2px 8px; border-radius:20px; color:var(--color-primary);">Review #${pendingCycle.id}</span>` : ''}
                                <span style="font-size:0.7rem; background:rgba(245,158,11,0.12); padding:2px 8px; border-radius:20px; color:#f59e0b;">⏳ Awaiting Review</span>
                            </div>
                            ${latestVer ? `<div style="font-size:0.78rem; color:var(--text-muted); background:rgba(255,255,255,0.02); padding:8px; border-radius:6px; border:1px solid var(--border-color); max-height:60px; overflow:hidden;">${latestVer.contentDelta ? latestVer.contentDelta.substring(0, 120) + (latestVer.contentDelta.length > 120 ? '...' : '') : 'No content yet.'}</div>` : ''}
                        </div>
                        <div style="border-top:1px solid var(--border-color); display:flex;">
                            ${pendingCycle
                                ? `<button onclick="openEvaluationModal(${pendingCycle.id})"
                                    style="flex:1; padding:11px; background:transparent; border:none; color:var(--color-primary); font-size:0.82rem; font-weight:700; cursor:pointer; transition:all 0.2s;"
                                    onmouseover="this.style.background='rgba(99,102,241,0.08)'"
                                    onmouseout="this.style.background='transparent'">✏️ Write Review & Send</button>`
                                : `<button onclick="openReviewForDocument(${doc.id})"
                                    style="flex:1; padding:11px; background:transparent; border:none; color:#f59e0b; font-size:0.82rem; font-weight:700; cursor:pointer; transition:all 0.2s;"
                                    onmouseover="this.style.background='rgba(245,158,11,0.06)'"
                                    onmouseout="this.style.background='transparent'">📝 Create Review</button>`
                            }
                        </div>
                    </div>`;
                }).join('') || `
                    <div style="grid-column:1/-1; text-align:center; padding:30px 20px;">
                        <div style="font-size:1.8rem; margin-bottom:8px;">✅</div>
                        <div style="font-size:0.9rem; color:var(--text-secondary);">No documents awaiting review in this workspace</div>
                        <div style="font-size:0.8rem; color:var(--text-muted); margin-top:4px;">All documents are approved or still in draft</div>
                    </div>`
                }
            </div>` : ''}
        </div>` : ''}

        <!-- Assigned Review Queue list -->
        <div style="margin-bottom:12px;">
            <div style="font-size:0.8rem; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.08em; font-weight:700; margin-bottom:14px;">Your Assigned Reviews</div>
            <div style="display:flex; flex-direction:column; gap:14px;">
                ${allReviews.map(c => {
                    const ver = state.documentVersions.find(v => v.id === c.versionId);
                    const doc = ver ? state.documents.find(d => d.id === ver.documentId) : null;
                    const ws  = doc  ? state.workspaces.find(w => w.id === doc.workspaceId) : null;
                    const title = doc ? doc.title : `Version ID: ${c.versionId}`;
                    const vNum  = ver ? `v${ver.versionNumber}` : '';

                    const decisionColors = {
                        PENDING:           { color:'#6366f1', bg:'rgba(99,102,241,0.12)',  label:'⏳ Pending' },
                        APPROVED:          { color:'#10b981', bg:'rgba(16,185,129,0.12)',  label:'✅ Approved' },
                        CHANGES_REQUESTED: { color:'#f59e0b', bg:'rgba(245,158,11,0.12)', label:'🔄 Changes Requested' },
                        REJECTED:          { color:'#ef4444', bg:'rgba(239,68,68,0.12)',   label:'❌ Rejected' }
                    };
                    const dc = decisionColors[c.decision] || decisionColors.PENDING;

                    return `
                    <div class="glass-panel" style="padding:20px; border-left:4px solid ${dc.color};">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px; flex-wrap:wrap;">
                            <div style="flex:1; min-width:200px;">
                                <div style="font-weight:700; color:#fff; font-size:0.95rem; margin-bottom:4px;">${title}</div>
                                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                                    ${vNum ? `<span style="font-size:0.72rem;background:rgba(255,255,255,0.06);padding:2px 8px;border-radius:20px;color:var(--text-secondary);">${vNum}</span>` : ''}
                                    ${ws   ? `<span style="font-size:0.72rem;background:rgba(99,102,241,0.1);padding:2px 8px;border-radius:20px;color:var(--color-primary);">📁 ${ws.name}</span>` : ''}
                                    <span style="font-size:0.72rem;color:var(--text-muted);">Review #${c.id}</span>
                                </div>
                                <div style="font-size:0.82rem; color:var(--text-secondary); line-height:1.5; background:rgba(255,255,255,0.02); padding:8px 12px; border-radius:8px; border:1px solid var(--border-color);">
                                    💬 ${c.feedbackNotes || 'No feedback yet.'}
                                </div>
                            </div>
                            <div style="display:flex; flex-direction:column; align-items:flex-end; gap:10px;">
                                <span style="font-size:0.78rem; font-weight:700; padding:5px 12px; border-radius:20px; background:${dc.bg}; color:${dc.color}; border:1px solid ${dc.color}40;">${dc.label}</span>
                                ${(isReviewer || isDirector) ? `
                                <button onclick="openEvaluationModal(${c.id})"
                                    style="padding:8px 16px; background:rgba(99,102,241,0.1); border:1px solid rgba(99,102,241,0.3); border-radius:8px; color:var(--color-primary); font-size:0.82rem; font-weight:600; cursor:pointer; transition:all 0.2s;"
                                    onmouseover="this.style.background='rgba(99,102,241,0.2)'"
                                    onmouseout="this.style.background='rgba(99,102,241,0.1)'">
                                    ✏️ Evaluate
                                </button>` : ''}
                            </div>
                        </div>
                    </div>`;
                }).join('') || `
                    <div style="text-align:center;padding:40px 20px;">
                        <div style="font-size:2.5rem;margin-bottom:12px;">🎉</div>
                        <div style="font-size:1rem;color:var(--text-secondary);">No reviews assigned to you yet</div>
                        <div style="font-size:0.85rem;color:var(--text-muted);margin-top:6px;">Use Browse by Workspace above to find documents to review.</div>
                    </div>`
                }
            </div>
        </div>
    `;
}

window.setReviewWorkspace = function(wsId) {
    state.selectedReviewWorkspace = (state.selectedReviewWorkspace === wsId) ? null : wsId;
    navigate('review-queue');
};

window.openReviewForDocument = function(docId) {
    // Find the latest version of this document
    const versions = state.documentVersions
        .filter(v => v.documentId === docId)
        .sort((a,b) => b.versionNumber - a.versionNumber);
    const latestVer = versions[0];

    if (!latestVer) {
        showToast("This document has no committed versions yet. Cannot review.", "error");
        return;
    }

    // Check if there's already a pending cycle
    const existingCycle = state.reviewCycles.find(c => c.versionId === latestVer.id && c.decision === 'PENDING');
    if (existingCycle) {
        openEvaluationModal(existingCycle.id);
        return;
    }

    // No pending cycle — open a modal to create a direct review
    const doc = state.documents.find(d => d.id === docId);
    const modal = document.getElementById('modal-container');
    const prevVersions = versions.slice(1);
    const prevVer = prevVersions[0] || null;
    const diffHtml = generateDiffMarkup(prevVer ? prevVer.contentDelta : '', latestVer.contentDelta);

    modal.innerHTML = `
        <div class="modal-overlay">
            <div class="glass-panel modal-content" style="max-width:720px; width:95%;">
                <div class="modal-header">
                    <h3>📝 Write Review — ${doc ? doc.title : 'Document'}</h3>
                    <button class="close-btn" onclick="closeModal()">×</button>
                </div>

                <div style="margin-bottom:14px;">
                    <div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:4px;">LATEST VERSION — v${latestVer.versionNumber} · Commit: "${latestVer.commitMessage}"</div>
                    <div class="diff-viewer" style="max-height:200px;">${diffHtml}</div>
                </div>

                <form id="direct-review-form">
                    <div class="form-group">
                        <label>Your Feedback (visible to Content Creator)</label>
                        <textarea id="direct-review-notes" class="input-field" style="height:90px; resize:none;" placeholder="Describe what needs to be changed, what looks good, standards checked..." required minlength="10"></textarea>
                    </div>
                    <div class="form-group">
                        <label>Decision</label>
                        <select id="direct-review-decision" class="input-field" style="background:#161f30; color:#fff;">
                            <option value="APPROVED">✅ APPROVED — Accept and mark document approved</option>
                            <option value="CHANGES_REQUESTED" selected>🔄 CHANGES REQUESTED — Send back to creator</option>
                            <option value="REJECTED">❌ REJECTED — Close and reject document</option>
                        </select>
                    </div>
                    <div class="modal-actions">
                        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                        <button type="submit" class="btn btn-primary">💾 Save & Send to Creator</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    modal.style.display = 'block';

    document.getElementById('direct-review-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const notes    = document.getElementById('direct-review-notes').value;
        const decision = document.getElementById('direct-review-decision').value;

        // Create a new review cycle with the reviewer's decision directly
        const payload = {
            versionId: latestVer.id,
            assignedReviewerId: state.user.id || 3,
            feedbackNotes: notes,
            decision: decision
        };

        try {
            await apiCall('/createreviewcycle', { method: 'POST', body: JSON.stringify(payload) });
            showToast("Review saved and sent to Content Creator! ✅");
            closeModal();
            state.selectedReviewWorkspace = null;
            // Refresh data
            const [docs, cycles] = await Promise.all([
                apiCall('/getalldocuments').catch(() => []),
                apiCall('/getallreviewcycles').catch(() => [])
            ]);
            state.documents = docs;
            state.reviewCycles = cycles;
            navigate('review-queue');
        } catch (err) {
            console.error(err);
        }
    });
};

window.openEvaluationModal = function(id) {
    const cycle = state.reviewCycles.find(c => c.id === id);
    const ver = state.documentVersions.find(v => v.id === cycle.versionId);
    
    // Find previous version to generate delta mockup
    const prevVersions = state.documentVersions.filter(v => v.documentId === ver.documentId && v.versionNumber < ver.versionNumber);
    const prevVer = prevVersions.length > 0 ? prevVersions.reduce((prev, current) => (prev.versionNumber > current.versionNumber) ? prev : current) : null;
    
    const diffHtml = generateDiffMarkup(prevVer ? prevVer.contentDelta : '', ver.contentDelta);
    
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="modal-overlay">
            <div class="glass-panel modal-content" style="max-width:700px; width:95%;">
                <div class="modal-header">
                    <h3>Evaluate Version Diff</h3>
                    <button class="close-btn" onclick="closeModal()">×</button>
                </div>
                
                <div style="margin-bottom:15px;">
                    <div style="font-size:0.8rem; color:var(--text-muted);">COMMIT MESSAGE</div>
                    <div style="font-weight:600; color:#fff; font-size:0.95rem; margin-top:2px;">"${ver.commitMessage}"</div>
                </div>
                
                <div style="margin-bottom:20px;">
                    <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:5px;">CONTENT DELTA DETAILS</div>
                    <div class="diff-viewer">${diffHtml}</div>
                </div>
                
                <form id="evaluation-form">
                    <div class="form-group">
                        <label>Feedback & Audit Notes</label>
                        <textarea id="eval-notes" class="input-field" style="height:90px; resize:none;" placeholder="Enter details regarding changes needed, or code standards checked..." required minlength="10">${cycle.feedbackNotes}</textarea>
                    </div>
                    
                    <div class="form-group">
                        <label>Review Decision</label>
                        <select id="eval-decision" class="input-field" style="background:#161f30; color:#fff;">
                            <option value="APPROVED" ${cycle.decision === 'APPROVED' ? 'selected' : ''}>APPROVED (Verify for release)</option>
                            <option value="CHANGES_REQUESTED" ${cycle.decision === 'CHANGES_REQUESTED' ? 'selected' : ''}>CHANGES REQUESTED (Bounce to author)</option>
                            <option value="REJECTED" ${cycle.decision === 'REJECTED' ? 'selected' : ''}>REJECTED (Hard close)</option>
                        </select>
                    </div>
                    
                    <div class="modal-actions">
                        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                        <button type="submit" class="btn btn-primary">Submit Evaluation</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    modal.style.display = 'block';
    
    document.getElementById('evaluation-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            versionId: cycle.versionId,
            assignedReviewerId: cycle.assignedReviewerId,
            feedbackNotes: document.getElementById('eval-notes').value,
            decision: document.getElementById('eval-decision').value
        };
        
        try {
            await apiCall(`/updatereviewcycle/${cycle.id}`, { method: 'PUT', body: JSON.stringify(payload) });
            showToast("Review decision recorded successfully!");
            closeModal();
            loadDataAndRender();
        } catch (err) {
            console.error(err);
        }
    });
};

// Generates colored line comparison highlighting revisions
function generateDiffMarkup(oldText, newText) {
    if (!oldText) {
        return `<span class="diff-add">${escapeHtml(newText)}</span>`;
    }
    
    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');
    let diff = '';
    
    const maxLines = Math.max(oldLines.length, newLines.length);
    for (let i = 0; i < maxLines; i++) {
        const oL = oldLines[i];
        const nL = newLines[i];
        
        if (oL === nL) {
            diff += escapeHtml(oL) + '\n';
        } else {
            if (oL !== undefined) {
                diff += `<span class="diff-del">- ${escapeHtml(oL)}</span>\n`;
            }
            if (nL !== undefined) {
                diff += `<span class="diff-add">+ ${escapeHtml(nL)}</span>\n`;
            }
        }
    }
    return diff;
}

function escapeHtml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// --- TEAM ACCOUNTS & AUDIT LOGS (DIRECTOR PRIVILEGES) ---

function renderUsersView(container) {
    container.innerHTML = `
        <div class="panel-header">
            <h3>Team Management</h3>
            <button class="btn btn-primary" onclick="openUserModal()" style="padding: 8px 16px; font-size:0.9rem">➕ Invite User</button>
        </div>
        
        <div class="user-grid">
            ${state.users.map(u => `
                <div class="glass-panel user-card">
                    <div class="user-card-header">
                        <div class="user-avatar">${u.username.charAt(0).toUpperCase()}</div>
                        <div>
                            <div style="font-weight:600; color:#fff;">${u.username}</div>
                            <div style="font-size:0.8rem; color:var(--text-secondary);">${u.email}</div>
                        </div>
                    </div>
                    
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.85rem; padding-top:10px;">
                        <span class="role-tag" style="font-weight:600; color:var(--color-primary);">${u.role.replace('_', ' ')}</span>
                        <span class="badge ${u.active || u.isActive ? 'badge-active' : 'badge-inactive'}">
                            ${u.active || u.isActive ? 'Active' : 'Suspended'}
                        </span>
                    </div>
                    
                    <div class="user-card-actions">
                        <button class="btn btn-secondary" style="padding:6px 12px; font-size:0.75rem;" onclick="openUserModal(${u.id})">Edit Profile</button>
                        <button class="btn btn-danger" style="padding:6px 12px; font-size:0.75rem; background:rgba(239, 68, 68, 0.15); color:var(--color-danger);" onclick="deleteUser(${u.id})">Remove</button>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

window.openUserModal = function(id = null) {
    const modal = document.getElementById('modal-container');
    const u = id ? state.users.find(usr => usr.id === id) : null;
    
    modal.innerHTML = `
        <div class="modal-overlay">
            <div class="glass-panel modal-content">
                <div class="modal-header">
                    <h3>${u ? 'Edit User Credentials' : 'Add New Team Member'}</h3>
                    <button class="close-btn" onclick="closeModal()">×</button>
                </div>
                
                <form id="user-form">
                    <div class="form-group">
                        <label>Username</label>
                        <input type="text" id="usr-name" class="input-field" value="${u ? u.username : ''}" placeholder="Jane Doe" required minlength="3">
                    </div>
                    
                    <div class="form-group">
                        <label>Email Address</label>
                        <input type="email" id="usr-email" class="input-field" value="${u ? u.email : ''}" placeholder="name@draftdash.com" required>
                    </div>
                    
                    ${u ? '' : `
                        <div class="form-group">
                            <label>Default Password</label>
                            <input type="password" id="usr-pass" class="input-field" value="123456" placeholder="Password hash seed" required>
                        </div>
                    `}
                    
                    <div class="form-group">
                        <label>System Role Mapping</label>
                        <select id="usr-role" class="input-field" style="background:#161f30; color:#fff;">
                            <option value="PROJECT_DIRECTOR" ${u && u.role === 'PROJECT_DIRECTOR' ? 'selected' : ''}>PROJECT DIRECTOR (Full override admin)</option>
                            <option value="CONTENT_CREATOR" ${u && u.role === 'CONTENT_CREATOR' ? 'selected' : ''}>CONTENT CREATOR (Writes draft revisions)</option>
                            <option value="QUALITY_REVIEWER" ${u && u.role === 'QUALITY_REVIEWER' ? 'selected' : ''}>QUALITY REVIEWER (Validates diffs)</option>
                        </select>
                    </div>
                    
                    <div class="modal-actions">
                        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                        <button type="submit" class="btn btn-primary">${u ? 'Update Member' : 'Invite Member'}</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    modal.style.display = 'block';
    
    document.getElementById('user-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            username: document.getElementById('usr-name').value,
            email: document.getElementById('usr-email').value,
            role: document.getElementById('usr-role').value
        };
        if (!u) {
            payload.password = document.getElementById('usr-pass').value;
        }
        
        try {
            if (u) {
                const fullUserPayload = { ...u, ...payload };
                await apiCall(`/updateuser/${u.id}`, { method: 'PUT', body: JSON.stringify(fullUserPayload) });
                showToast("User record updated");
            } else {
                await apiCall('/createuser', { method: 'POST', body: JSON.stringify(payload) });
                showToast("User invited successfully");
            }
            closeModal();
            // Reload only users, don't navigate away
            const refreshedUsers = await apiCall('/getalluser').catch(() => []);
            state.users = refreshedUsers;
            renderUsersView(document.getElementById('dashboard-content-area'));
        } catch (err) {
            console.error(err);
        }
    });
};

window.deleteUser = async function(id) {
    if (id === state.user.id) {
        showToast("You cannot delete your own active session account!", "error");
        return;
    }
    if (!confirm("Are you sure you want to remove this user from the project?")) return;
    try {
        await apiCall(`/removeuser/${id}`, { method: 'DELETE' });
        showToast("User removed from workspace");
        loadDataAndRender();
    } catch (err) {
        console.error(err);
    }
};

function renderAuditLogsView(container) {
    const actionColors = {
        'CREATE': '#10b981', 'UPDATE': '#6366f1', 'DELETE': '#ef4444',
        'LOGIN':  '#06b6d4', 'LOGOUT': '#9ca3af', 'SUBMIT': '#f59e0b'
    };

    container.innerHTML = `
        <div class="panel-header" style="margin-bottom:20px;">
            <div>
                <h3 style="font-size:1.15rem; font-weight:700;">\uD83D\uDCDC Compliance Audit Log</h3>
                <p style="font-size:0.8rem;color:var(--text-muted);margin-top:3px;">${state.auditLogs.length} events recorded</p>
            </div>
        </div>

        <div class="glass-panel" style="padding:25px;">
            <div class="data-table-container">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Action</th>
                            <th>Actor</th>
                            <th>Entity</th>
                            <th>Target ID</th>
                            <th>Description</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${state.auditLogs.map(log => {
                            const actor = state.users.find(u => u.id === log.actorId);
                            const actionColor = actionColors[log.actionType] || '#9ca3af';
                            return `<tr>
                                <td style="color:var(--text-muted);">#${log.id}</td>
                                <td><span style="font-size:0.72rem;font-weight:700;padding:3px 8px;border-radius:20px;background:${actionColor}20;color:${actionColor};border:1px solid ${actionColor}40;">${log.actionType}</span></td>
                                <td style="font-weight:600;color:#fff;">${actor ? actor.username : `User #${log.actorId}`}</td>
                                <td style="color:var(--text-secondary);">${log.targetEntity}</td>
                                <td style="color:var(--text-muted);">ID: ${log.targetId}</td>
                                <td style="color:#fff;font-weight:500;">${log.description}</td>
                            </tr>`;
                        }).join('') || `<tr><td colspan="6" class="empty-state">No audit events recorded yet.</td></tr>`}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// ============================================================
// WORKSPACE DETAIL VIEW  (reference image design)
// ============================================================

window.openWorkspaceDetail = function(wsId) {
    state.openWorkspaceId = wsId;
    state.wsDetailTab = 'documents';
    navigate('workspace-detail');
};

window.setWsDetailTab = function(tab) {
    state.wsDetailTab = tab;
    navigate('workspace-detail');
};

function renderWorkspaceDetailView(container) {
    const ws = state.workspaces.find(w => w.id === state.openWorkspaceId);
    if (!ws) {
        container.innerHTML = `<div class="empty-state">Workspace not found. <a href="#" onclick="navigate('workspaces')" style="color:var(--color-primary);">Go back</a></div>`;
        return;
    }

    const isDirector = state.user.role === 'PROJECT_DIRECTOR';
    const docs = state.documents.filter(d => d.workspaceId === ws.id);
    const tab  = state.wsDetailTab || 'documents';

    const wsIcons = { ACTIVE: '\uD83D\uDCC2', INACTIVE: '\u23F8\uFE0F', ARCHIVED: '\uD83D\uDCE6' };
    const wsColors = { ACTIVE: '#10b981', INACTIVE: '#f59e0b', ARCHIVED: '#6b7280' };
    const wsIcon  = wsIcons[ws.status]  || '\uD83D\uDCC1';
    const wsColor = wsColors[ws.status] || '#6366f1';

    const statusBadge = (status) => {
        const map = {
            DRAFT:      { label:'Draft',      bg:'rgba(156,163,175,0.15)', color:'#9ca3af', border:'rgba(156,163,175,0.3)' },
            IN_REVIEW:  { label:'In Review',  bg:'rgba(245,158,11,0.15)', color:'#f59e0b', border:'rgba(245,158,11,0.3)' },
            APPROVED:   { label:'Approved',   bg:'rgba(16,185,129,0.15)', color:'#10b981', border:'rgba(16,185,129,0.3)' },
            REJECTED:   { label:'Rejected',   bg:'rgba(239,68,68,0.15)', color:'#ef4444', border:'rgba(239,68,68,0.3)' }
        };
        const s = map[status] || map.DRAFT;
        return `<span style="font-size:0.72rem;font-weight:700;padding:3px 10px;border-radius:20px;background:${s.bg};color:${s.color};border:1px solid ${s.border};">${s.label}</span>`;
    };

    const docTypeIcon = (title) => {
        const t = (title || '').toLowerCase();
        if (t.includes('spec') || t.includes('require')) return { bg:'rgba(99,102,241,0.2)',color:'#6366f1',icon:'\uD83D\uDCCB' };
        if (t.includes('design') || t.includes('ui'))    return { bg:'rgba(16,185,129,0.2)',color:'#10b981',icon:'\uD83C\uDFA8' };
        if (t.includes('api')   || t.includes('doc'))    return { bg:'rgba(239,68,68,0.2)', color:'#ef4444',icon:'\uD83D\uDCDA' };
        if (t.includes('test')  || t.includes('check'))  return { bg:'rgba(245,158,11,0.2)',color:'#f59e0b',icon:'\u2705' };
        if (t.includes('schema')|| t.includes('data'))   return { bg:'rgba(6,182,212,0.2)', color:'#06b6d4',icon:'\uD83D\uDDC4\uFE0F' };
        return { bg:'rgba(156,163,175,0.2)', color:'#9ca3af', icon:'\uD83D\uDCC4' };
    };

    // Tab: Documents
    const docsTab = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
            <div>
                <div style="font-size:1rem; font-weight:700; color:#fff;">Documents</div>
                <div style="font-size:0.78rem; color:var(--text-muted); margin-top:2px;">All documents inside this workspace</div>
            </div>
            ${isDirector ? `<button class="btn btn-primary" style="padding:8px 16px; font-size:0.82rem; width:auto;" onclick="openDocModal(${ws.id})">\u2795 New Document</button>` : ''}
        </div>
        <div style="background:rgba(255,255,255,0.02); border-radius:10px; overflow:hidden; border:1px solid var(--border-color);">
            <table style="width:100%; border-collapse:collapse;">
                <thead>
                    <tr style="border-bottom:1px solid var(--border-color);">
                        <th style="padding:11px 16px; text-align:left; font-size:0.72rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.07em;">Title</th>
                        <th style="padding:11px 16px; text-align:left; font-size:0.72rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.07em;">Owner</th>
                        <th style="padding:11px 16px; text-align:left; font-size:0.72rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.07em;">Last Updated</th>
                        <th style="padding:11px 16px; text-align:left; font-size:0.72rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.07em;">Status</th>
                        <th style="padding:11px 16px; text-align:center; font-size:0.72rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.07em;">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${docs.map((doc, idx) => {
                        const versions = state.documentVersions.filter(v => v.documentId === doc.id).sort((a,b) => b.versionNumber - a.versionNumber);
                        const latestVer = versions[0];
                        const vNum = latestVer ? `v${latestVer.versionNumber}` : 'v1';
                        const dti = docTypeIcon(doc.title);
                        const ownerUser = state.users.find(u => u.id === doc.creatorId || u.id === doc.authorId);
                        const ownerName = ownerUser ? ownerUser.username : state.user.username;
                        const ownerInitial = ownerName.charAt(0).toUpperCase();
                        const updatedAt = latestVer ? (latestVer.createdAt ? new Date(latestVer.createdAt).toLocaleString('en-IN', {day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'}) : 'Recently') : 'No versions';
                        return `
                        <tr style="border-bottom:1px solid rgba(255,255,255,0.04); transition:background 0.15s;" onmouseover="this.style.background='rgba(255,255,255,0.03)'" onmouseout="this.style.background='transparent'">
                            <td style="padding:13px 16px;">
                                <div style="display:flex; align-items:center; gap:12px;">
                                    <div style="width:36px;height:36px;border-radius:8px;background:${dti.bg};display:flex;align-items:center;justify-content:center;font-size:1rem;flex-shrink:0;">${dti.icon}</div>
                                    <div>
                                        <div style="font-weight:600;color:#fff;font-size:0.88rem;">${doc.title}</div>
                                        <div style="font-size:0.7rem;color:var(--text-muted);margin-top:1px;">${vNum}</div>
                                    </div>
                                </div>
                            </td>
                            <td style="padding:13px 16px;">
                                <div style="display:flex;align-items:center;gap:8px;">
                                    <div style="width:26px;height:26px;border-radius:50%;background:var(--color-primary);display:flex;align-items:center;justify-content:center;font-size:0.72rem;font-weight:700;color:#fff;flex-shrink:0;">${ownerInitial}</div>
                                    <span style="font-size:0.82rem;color:var(--text-secondary);">${ownerName}</span>
                                </div>
                            </td>
                            <td style="padding:13px 16px;">
                                <div style="font-size:0.8rem;color:var(--text-secondary);">${updatedAt}</div>
                                ${ownerUser ? `<div style="font-size:0.7rem;color:var(--text-muted);">by ${ownerName}</div>` : ''}
                            </td>
                            <td style="padding:13px 16px;">${statusBadge(doc.currentStatus)}</td>
                            <td style="padding:13px 16px; text-align:center;">
                                <div style="display:flex;align-items:center;justify-content:center;gap:6px;">
                                    <button onclick="openDocEditor(${doc.id},'${doc.title.replace(/'/g,"\\'")}')"
                                        style="padding:5px 12px;background:rgba(99,102,241,0.1);border:1px solid rgba(99,102,241,0.25);border-radius:6px;color:var(--color-primary);font-size:0.75rem;font-weight:600;cursor:pointer;">
                                        \u270F\uFE0F Open
                                    </button>
                                </div>
                            </td>
                        </tr>`;
                    }).join('') || `
                    <tr><td colspan="5" style="padding:40px;text-align:center;color:var(--text-muted);font-size:0.88rem;">No documents in this workspace yet.</td></tr>`}
                </tbody>
            </table>
        </div>`;

    // Tab: Members
    const membersTab = `
        <div style="font-size:1rem; font-weight:700; color:#fff; margin-bottom:16px;">Team Members</div>
        <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:14px;">
            ${state.users.map(u => {
                const roleColors = { PROJECT_DIRECTOR:'#ef4444', CONTENT_CREATOR:'#6366f1', QUALITY_REVIEWER:'#10b981' };
                const roleLabels = { PROJECT_DIRECTOR:'Owner', CONTENT_CREATOR:'Editor', QUALITY_REVIEWER:'Reviewer' };
                const rc = roleColors[u.role] || '#9ca3af';
                const rl = roleLabels[u.role] || u.role;
                return `
                <div style="display:flex;align-items:center;gap:12px;padding:14px;background:rgba(255,255,255,0.03);border:1px solid var(--border-color);border-radius:10px;">
                    <div style="width:40px;height:40px;border-radius:50%;background:${rc}22;border:2px solid ${rc}44;display:flex;align-items:center;justify-content:center;font-size:1rem;font-weight:700;color:${rc};flex-shrink:0;">${u.username.charAt(0).toUpperCase()}</div>
                    <div style="flex:1;min-width:0;">
                        <div style="font-weight:600;color:#fff;font-size:0.88rem;">${u.username}</div>
                        <div style="font-size:0.72rem;color:var(--text-muted);">${u.email}</div>
                    </div>
                    <span style="font-size:0.7rem;font-weight:700;padding:3px 9px;border-radius:20px;background:${rc}18;color:${rc};border:1px solid ${rc}30;white-space:nowrap;">${rl}</span>
                </div>`;
            }).join('') || '<div style="color:var(--text-muted); font-size:0.88rem;">No members found.</div>'}
        </div>`;

    // Tab: Activity
    const activityLogs = state.auditLogs.slice(0, 12);
    const activityTab = `
        <div style="font-size:1rem; font-weight:700; color:#fff; margin-bottom:16px;">Recent Activity</div>
        <div style="display:flex;flex-direction:column;gap:0;">
            ${activityLogs.map(log => {
                const actor = state.users.find(u => u.id === log.actorId);
                const actorName = actor ? actor.username : `User #${log.actorId}`;
                const actionColors2 = { 'CREATE':'#10b981','UPDATE':'#6366f1','DELETE':'#ef4444','LOGIN':'#06b6d4','LOGOUT':'#9ca3af','SUBMIT':'#f59e0b' };
                const ac = actionColors2[log.actionType] || '#9ca3af';
                return `
                <div style="display:flex;gap:12px;padding:14px 0;border-bottom:1px solid rgba(255,255,255,0.04);">
                    <div style="width:32px;height:32px;border-radius:50%;background:${ac}18;border:1px solid ${ac}30;display:flex;align-items:center;justify-content:center;font-size:0.65rem;font-weight:800;color:${ac};flex-shrink:0;">${log.actionType.substring(0,3)}</div>
                    <div style="flex:1;">
                        <div style="font-size:0.84rem;color:#fff;font-weight:500;">${log.description}</div>
                        <div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px;">${actorName} \u00b7 ${log.targetEntity || 'System'}</div>
                    </div>
                </div>`;
            }).join('') || '<div style="color:var(--text-muted);font-size:0.88rem;padding:20px 0;">No activity recorded yet.</div>'}
        </div>`;

    // Right sidebar: Members summary + Recent activity blurb
    const rightSidebar = `
        <!-- Members sidebar card -->
        <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:14px; padding:18px; margin-bottom:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <div style="font-weight:700;color:#fff;font-size:0.9rem;">Members</div>
                <span style="font-size:0.72rem;color:var(--color-primary);font-weight:600;cursor:pointer;" onclick="setWsDetailTab('members')">View all</span>
            </div>
            ${state.users.slice(0,4).map(u => {
                const roleColors = { PROJECT_DIRECTOR:'#ef4444', CONTENT_CREATOR:'#6366f1', QUALITY_REVIEWER:'#10b981' };
                const roleLabels = { PROJECT_DIRECTOR:'Owner', CONTENT_CREATOR:'Editor', QUALITY_REVIEWER:'Reviewer' };
                const rc = roleColors[u.role] || '#9ca3af';
                return `
                <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.04);">
                    <div style="width:30px;height:30px;border-radius:50%;background:${rc}22;display:flex;align-items:center;justify-content:center;font-size:0.8rem;font-weight:700;color:${rc};flex-shrink:0;">${u.username.charAt(0).toUpperCase()}</div>
                    <div style="flex:1;font-size:0.82rem;color:#fff;font-weight:500;">${u.username}</div>
                    <span style="font-size:0.68rem;color:var(--text-muted);">${roleLabels[u.role] || 'Member'}</span>
                </div>`;
            }).join('')}
            ${state.users.length > 4 ? `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:10px;">+${state.users.length - 4} more members</div>` : ''}
        </div>

        <!-- Recent activity sidebar card -->
        <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:14px; padding:18px; margin-bottom:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <div style="font-weight:700;color:#fff;font-size:0.9rem;">Recent Activity</div>
                <span style="font-size:0.72rem;color:var(--color-primary);font-weight:600;cursor:pointer;" onclick="setWsDetailTab('activity')">View all</span>
            </div>
            ${(state.auditLogs.length > 0 ? state.auditLogs : getSimulatedAuditLogs()).slice(0,4).map(log => {
                const actor = state.users.find(u => u.id === log.actorId);
                return `
                <div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.04);">
                    <div style="font-size:0.8rem;color:#fff;font-weight:500;line-height:1.4;">${log.description}</div>
                    <div style="font-size:0.7rem;color:var(--text-muted);margin-top:2px;">${actor ? actor.username : 'System'}</div>
                </div>`;
            }).join('') || '<div style="font-size:0.8rem;color:var(--text-muted);">No recent activity.</div>'}
        </div>

        <!-- Info card -->
        <div style="background:rgba(99,102,241,0.06); border:1px solid rgba(99,102,241,0.18); border-radius:14px; padding:16px;">
            <div style="display:flex;gap:10px;align-items:flex-start;">
                <span style="font-size:1.1rem;">\u2139\uFE0F</span>
                <div>
                    <div style="font-weight:700;color:#fff;font-size:0.82rem;margin-bottom:4px;">What is a Workspace?</div>
                    <div style="font-size:0.76rem;color:var(--text-secondary);line-height:1.6;">A workspace is a collaborative space where your team can create, manage and organize documents.</div>
                </div>
            </div>
        </div>`;

    container.innerHTML = `
        <!-- Breadcrumb -->
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:20px;font-size:0.82rem;">
            <span style="color:var(--color-primary);cursor:pointer;font-weight:600;" onclick="navigate('workspaces')">Workspaces</span>
            <span style="color:var(--text-muted);">›</span>
            <span style="color:#fff;font-weight:600;">${ws.name}</span>
        </div>

        <!-- Workspace header card -->
        <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:16px; padding:24px; margin-bottom:24px;">
            <div style="display:flex; align-items:flex-start; gap:20px; flex-wrap:wrap;">
                <!-- Icon -->
                <div style="width:64px;height:64px;border-radius:14px;background:rgba(245,158,11,0.12);border:2px solid rgba(245,158,11,0.25);display:flex;align-items:center;justify-content:center;font-size:2rem;flex-shrink:0;">${wsIcon}</div>

                <!-- Name & desc -->
                <div style="flex:1; min-width:200px;">
                    <h2 style="font-size:1.35rem;font-weight:800;color:#fff;margin-bottom:6px;">${ws.name}</h2>
                    <p style="font-size:0.85rem;color:var(--text-secondary);line-height:1.6;max-width:520px;">${ws.description || 'No description provided.'}</p>
                </div>

                <!-- Actions -->
                <div style="display:flex;gap:10px;flex-shrink:0;">
                    ${isDirector ? `
                    <button onclick="openWorkspaceModal(${ws.id})" style="padding:8px 16px;background:rgba(255,255,255,0.04);border:1px solid var(--border-color);border-radius:8px;color:var(--text-secondary);font-size:0.82rem;font-weight:600;cursor:pointer;display:flex;align-items:center;gap:6px;">
                        \u2699\uFE0F Workspace Settings
                    </button>` : ''}
                </div>
            </div>

            <!-- Meta row -->
            <div style="display:flex;gap:32px;margin-top:20px;padding-top:18px;border-top:1px solid var(--border-color);flex-wrap:wrap;">
                <div>
                    <div style="font-size:0.68rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.07em;margin-bottom:4px;">Status</div>
                    <div style="font-size:0.85rem;font-weight:700;color:${wsColor}">${ws.status}</div>
                </div>
                <div>
                    <div style="font-size:0.68rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.07em;margin-bottom:4px;">Members</div>
                    <div style="display:flex;align-items:center;gap:6px;font-size:0.85rem;font-weight:700;color:#fff;">\uD83D\uDC65 ${state.users.length}</div>
                </div>
                <div>
                    <div style="font-size:0.68rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.07em;margin-bottom:4px;">Documents</div>
                    <div style="display:flex;align-items:center;gap:6px;font-size:0.85rem;font-weight:700;color:#fff;">\uD83D\uDCC4 ${docs.length}</div>
                </div>
                <div>
                    <div style="font-size:0.68rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.07em;margin-bottom:4px;">Capacity</div>
                    <div style="font-size:0.85rem;font-weight:700;color:#fff;">${docs.length} / ${ws.capacityLimit}</div>
                </div>
            </div>
        </div>

        <!-- Two-column layout -->
        <div style="display:grid; grid-template-columns:1fr 280px; gap:20px; align-items:flex-start;">

            <!-- Left: Tabs + content -->
            <div>
                <!-- Tab bar -->
                <div style="display:flex;gap:0;border-bottom:2px solid var(--border-color);margin-bottom:20px;">
                    ${[['documents',`Documents (${docs.length})`],['members',`Members (${state.users.length})`],['activity','Activity']].map(([t,label]) =>
                        `<button onclick="setWsDetailTab('${t}')"
                            style="padding:10px 20px;background:transparent;border:none;border-bottom:2px solid ${tab===t ? 'var(--color-primary)' : 'transparent'};color:${tab===t ? 'var(--color-primary)' : 'var(--text-muted)'};font-size:0.85rem;font-weight:${tab===t ? '700' : '500'};cursor:pointer;margin-bottom:-2px;transition:all 0.15s;">${label}</button>`
                    ).join('')}
                </div>

                <!-- Tab content -->
                ${tab === 'documents' ? docsTab : tab === 'members' ? membersTab : activityTab}
            </div>

            <!-- Right sidebar -->
            <div>${rightSidebar}</div>
        </div>
    `;
}

