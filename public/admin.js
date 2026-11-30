/* ==========================================================================
   DIMPLE MAKEOVER — ADMIN DASHBOARD CONTROLLER
   In-memory Bearer token auth, client-side Canvas image optimization,
   full CRUD for Services, Prices, Gallery, Academy, Training, Bookings,
   Testimonials, Website Content, and Owner Settings.
   ========================================================================== */

(() => {
  let authToken = null;
  let currentAdminEmail = '';
  let configuredByEnv = false;
  let activeSection = 'overview';

  // Cached dashboard state
  const state = {
    overview: null,
    services: [],
    courses: [],
    gallery: [],
    bookings: [],
    testimonials: [],
    settings: {},
  };

  const SERVICE_CATEGORIES = [
    'Bridal Makeup',
    'Party Makeup',
    'Engagement Makeup',
    'Hair Styling',
    'Skin Care',
    'Facial',
    'Nail Art',
    'Other Beauty Services',
  ];

  const GALLERY_CATEGORIES = [
    'Bridal Makeup',
    'Party Makeup',
    'Hair Styling',
    'Facial and Skincare',
    'Engagement Makeup',
    'Beauty Services',
    'Before and After Gallery',
    'Portfolio',
  ];

  const TRAINING_CATEGORIES = ['Academy Training', 'Student Work'];
  const COURSE_CATEGORIES = ['Makeup', 'Hair & Nails', 'Diploma & Pro', 'Short Courses'];

  const SECTION_TITLES = {
    overview: 'Dashboard',
    services: 'Manage Services',
    prices: 'Manage Service Prices',
    gallery: 'Manage Gallery',
    academy: 'Manage Academy Courses',
    'training-images': 'Manage Training Images',
    bookings: 'Manage Bookings',
    testimonials: 'Manage Testimonials',
    content: 'Website Content',
    settings: 'Settings',
  };

  /* ========================================================================
     UTILITIES
     ======================================================================== */
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatINR(num) {
    if (num === null || num === undefined || num === '' || Number.isNaN(Number(num))) {
      return null;
    }
    return '₹' + Number(num).toLocaleString('en-IN');
  }

  function formatServicePricePreview(svc) {
    const active = svc.discount_price !== null && svc.discount_price !== undefined && svc.discount_price !== ''
      ? Number(svc.discount_price)
      : svc.price !== null && svc.price !== undefined && svc.price !== ''
        ? Number(svc.price)
        : null;
    if (active === null || Number.isNaN(active)) return 'Contact for Price';
    const prefix = svc.is_starting_price ? 'Starting ' : '';
    const formatted = formatINR(active);
    if (svc.discount_price && svc.price && Number(svc.discount_price) < Number(svc.price)) {
      return `${prefix}${formatted} (was ${formatINR(svc.price)})`;
    }
    return `${prefix}${formatted}`;
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast is-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(path, { ...options, headers });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401 && authToken) {
      authToken = null;
      showAuthScreen('Session expired. Please sign in again.', true);
      throw new Error(data.error || 'Session expired');
    }

    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  /* Client-Side Image Optimization & Preview */
  async function optimizeImageFile(file, maxDim = 1600, quality = 0.84) {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      throw new Error(`"${file.name}" is not a supported JPG, PNG, or WebP image.`);
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error(`"${file.name}" could not be decoded as an image.`));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ file, previewUrl: String(reader.result), originalSize: file.size, optimizedSize: file.size });
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);

          const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          canvas.toBlob(
            (blob) => {
              if (!blob || (blob.size >= file.size && width === img.width && height === img.height)) {
                resolve({
                  file,
                  previewUrl: String(reader.result),
                  originalSize: file.size,
                  optimizedSize: file.size,
                });
                return;
              }
              const ext = targetMime === 'image/png' ? 'png' : 'jpg';
              const baseName = file.name.replace(/\.[^.]+$/, '');
              const optimizedFile = new File([blob], `${baseName}.${ext}`, { type: targetMime });
              resolve({
                file: optimizedFile,
                previewUrl: canvas.toDataURL(targetMime, quality),
                originalSize: file.size,
                optimizedSize: optimizedFile.size,
              });
            },
            targetMime,
            quality
          );
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadOptimizedFiles(files) {
    const formData = new FormData();
    for (const f of files) {
      formData.append('files', f);
    }
    const res = await apiFetch('/api/admin/upload', {
      method: 'POST',
      body: formData,
    });
    return res.files || [];
  }

  /* ========================================================================
     MODAL HELPERS
     ======================================================================== */
  const modalBackdrop = document.getElementById('adminModal');
  const modalTitleEl = document.getElementById('modalTitle');
  const modalBodyEl = document.getElementById('modalBody');
  const modalCloseBtn = document.getElementById('modalCloseBtn');

  function openModal(title, html) {
    if (!modalBackdrop || !modalTitleEl || !modalBodyEl) return;
    modalTitleEl.textContent = title;
    modalBodyEl.innerHTML = html;
    modalBackdrop.classList.add('is-open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    if (!modalBackdrop) return;
    modalBackdrop.classList.remove('is-open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    if (modalBodyEl) modalBodyEl.innerHTML = '';
  }

  modalCloseBtn?.addEventListener('click', closeModal);
  modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  function openConfirmDelete(label, onConfirm) {
    openModal(
      'Confirm Deletion',
      `
      <p style="margin-bottom:20px;color:var(--adm-body);">
        Are you sure you want to permanently delete <strong>${escapeHtml(label)}</strong>? This action cannot be undone.
      </p>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn btn-secondary" id="confirmCancelBtn">Cancel</button>
        <button type="button" class="btn btn-danger" id="confirmDeleteBtn">Delete Permanently</button>
      </div>
      `
    );
    document.getElementById('confirmCancelBtn')?.addEventListener('click', closeModal);
    document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
      try {
        await onConfirm();
        closeModal();
      } catch (err) {
        showToast(err.message || 'Delete failed', 'error');
      }
    });
  }

  /* ========================================================================
     AUTH FLOW (FIRST-RUN SETUP OR SIGN IN)
     ======================================================================== */
  const authScreen = document.getElementById('authScreen');
  const adminShell = document.getElementById('adminShell');
  const setupForm = document.getElementById('setupForm');
  const loginForm = document.getElementById('loginForm');
  const authAlert = document.getElementById('authAlert');
  const authKicker = document.getElementById('authKicker');
  const authSubtitle = document.getElementById('authSubtitle');

  function showAuthAlert(msg) {
    if (!authAlert) return;
    if (!msg) {
      authAlert.hidden = true;
      authAlert.textContent = '';
    } else {
      authAlert.hidden = false;
      authAlert.textContent = msg;
    }
  }

  async function initAuthScreen(notice = '', isError = false) {
    if (authScreen) authScreen.hidden = false;
    if (adminShell) adminShell.hidden = true;
    showAuthAlert(notice);
    if (authAlert && notice) {
      authAlert.className = `alert-box ${isError ? 'is-error' : 'is-info'}`;
    }

    try {
      const status = await apiFetch('/api/admin/auth/status');
      configuredByEnv = Boolean(status.configuredByEnv);

      if (status.setupRequired) {
        if (authKicker) authKicker.textContent = 'First-Time Owner Setup';
        if (authSubtitle) {
          authSubtitle.textContent =
            'Claim ownership of your Dimple Makeover Admin Dashboard by creating your login credentials.';
        }
        setupForm.hidden = false;
        loginForm.hidden = true;
        const setupEmail = document.getElementById('setupEmail');
        if (setupEmail && !setupEmail.value) setupEmail.value = status.adminEmailHint || '';
      } else {
        if (authKicker) authKicker.textContent = 'Owner Studio Sign In';
        if (authSubtitle) {
          authSubtitle.textContent =
            'Sign in to manage services, prices, gallery photos, academy courses, and bookings.';
        }
        setupForm.hidden = true;
        loginForm.hidden = false;
        const loginEmail = document.getElementById('loginEmail');
        if (loginEmail && !loginEmail.value) loginEmail.value = status.adminEmailHint || '';
      }
    } catch (err) {
      showAuthAlert(err.message || 'Unable to reach server.', true);
    }
  }

  function showAuthScreen(notice = '', isError = false) {
    initAuthScreen(notice, isError);
  }

  setupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthAlert('');
    const email = document.getElementById('setupEmail').value.trim();
    const password = document.getElementById('setupPassword').value;
    const confirm = document.getElementById('setupPasswordConfirm').value;

    if (password !== confirm) {
      showAuthAlert('Passwords do not match.');
      return;
    }

    try {
      const data = await apiFetch('/api/admin/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      authToken = data.token;
      currentAdminEmail = data.email;
      enterDashboard();
      showToast('Owner account configured successfully.');
    } catch (err) {
      showAuthAlert(err.message || 'Setup failed.');
    }
  });

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthAlert('');
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    try {
      const data = await apiFetch('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      authToken = data.token;
      currentAdminEmail = data.email;
      loginForm.reset();
      enterDashboard();
    } catch (err) {
      showAuthAlert(err.message || 'Invalid credentials.');
    }
  });

  async function enterDashboard() {
    if (authScreen) authScreen.hidden = true;
    if (adminShell) adminShell.hidden = false;
    const topEmailEl = document.getElementById('topbarAdminEmail');
    if (topEmailEl) topEmailEl.textContent = currentAdminEmail;
    await switchSection('overview');
  }

  /* ========================================================================
     NAVIGATION & DATA LOADING
     ======================================================================== */
  const sidebar = document.getElementById('adminSidebar');
  const mobileSidebarToggle = document.getElementById('mobileSidebarToggle');
  const topbarTitle = document.getElementById('topbarSectionTitle');
  const viewRoot = document.getElementById('adminViewRoot');

  mobileSidebarToggle?.addEventListener('click', () => {
    sidebar?.classList.toggle('is-open');
  });

  document.querySelectorAll('.sidebar-item[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-section');
      if (target) {
        sidebar?.classList.remove('is-open');
        switchSection(target);
      }
    });
  });

  document.getElementById('logoutNavBtn')?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/admin/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    authToken = null;
    currentAdminEmail = '';
    sidebar?.classList.remove('is-open');
    showAuthScreen('You have signed out cleanly.', false);
  });

  async function switchSection(section) {
    activeSection = section;
    document.querySelectorAll('.sidebar-item[data-section]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-section') === section);
    });
    if (topbarTitle) {
      topbarTitle.textContent = SECTION_TITLES[section] || 'Dashboard';
    }
    if (viewRoot) {
      viewRoot.innerHTML = '<div class="panel"><p style="color:var(--adm-muted);">Loading workspace...</p></div>';
    }

    try {
      await loadAndRenderSection(section);
    } catch (err) {
      if (viewRoot) {
        viewRoot.innerHTML = `<div class="panel"><div class="alert-box is-error">${escapeHtml(err.message)}</div></div>`;
      }
    }
  }

  async function loadAndRenderSection(section) {
    switch (section) {
      case 'overview': {
        state.overview = await apiFetch('/api/admin/overview');
        renderOverview();
        break;
      }
      case 'services': {
        const res = await apiFetch('/api/admin/services');
        state.services = res.services || [];
        renderServicesSection();
        break;
      }
      case 'prices': {
        const [svcRes, crsRes] = await Promise.all([
          apiFetch('/api/admin/services'),
          apiFetch('/api/admin/courses'),
        ]);
        state.services = svcRes.services || [];
        state.courses = crsRes.courses || [];
        renderPricesSection();
        break;
      }
      case 'gallery': {
        const res = await apiFetch('/api/admin/gallery?section=gallery');
        state.gallery = res.items || [];
        renderMediaSection('gallery');
        break;
      }
      case 'training-images': {
        const res = await apiFetch('/api/admin/gallery?section=training');
        state.gallery = res.items || [];
        renderMediaSection('training');
        break;
      }
      case 'academy': {
        const res = await apiFetch('/api/admin/courses');
        state.courses = res.courses || [];
        renderAcademySection();
        break;
      }
      case 'bookings': {
        const res = await apiFetch('/api/admin/bookings');
        state.bookings = res.bookings || [];
        renderBookingsSection();
        break;
      }
      case 'testimonials': {
        const res = await apiFetch('/api/admin/testimonials');
        state.testimonials = res.testimonials || [];
        renderTestimonialsSection();
        break;
      }
      case 'content': {
        const res = await apiFetch('/api/admin/settings');
        state.settings = res.settings || {};
        renderContentSection();
        break;
      }
      case 'settings': {
        const [meRes, overRes] = await Promise.all([
          apiFetch('/api/admin/auth/me'),
          apiFetch('/api/admin/overview'),
        ]);
        configuredByEnv = Boolean(meRes.configuredByEnv);
        state.overview = overRes;
        renderSettingsSection(meRes);
        break;
      }
      default:
        break;
    }
  }

  /* ========================================================================
     1. DASHBOARD OVERVIEW
     ======================================================================== */
  function renderOverview() {
    const { stats, recentBookings, storageProvider } = state.overview;
    viewRoot.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Active Services</div>
          <div class="kpi-value">${stats.visibleServices} <span style="font-size:1rem;color:var(--adm-muted);">/ ${stats.totalServices}</span></div>
          <div class="kpi-sub">Visible on public services page</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Published Courses</div>
          <div class="kpi-value">${stats.publishedCourses} <span style="font-size:1rem;color:var(--adm-muted);">/ ${stats.totalCourses}</span></div>
          <div class="kpi-sub">Live in Beauty Academy</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Gallery &amp; Training Media</div>
          <div class="kpi-value">${stats.galleryCount + stats.trainingCount}</div>
          <div class="kpi-sub">${stats.galleryCount} portfolio · ${stats.trainingCount} training</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pending Bookings</div>
          <div class="kpi-value">${stats.bookingsPending}</div>
          <div class="kpi-sub">${stats.bookingsConfirmed} confirmed · ${stats.bookingsCompleted} completed</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Quick Actions</h2>
            <p>Jump straight to common updates across your Dimple Makeover website.</p>
          </div>
          <span class="kpi-sub">Media storage: <strong>${storageProvider === 'cloudinary' ? 'Cloudinary Cloud' : 'Persistent Server Vault'}</strong></span>
        </div>
        <div class="quick-action-row">
          <button type="button" class="btn btn-primary" data-jump="services">
            <i class="fas fa-plus" aria-hidden="true"></i> Add / Manage Services
          </button>
          <button type="button" class="btn btn-secondary" data-jump="prices">
            <i class="fas fa-tags" aria-hidden="true"></i> Update Prices
          </button>
          <button type="button" class="btn btn-secondary" data-jump="gallery">
            <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i> Upload Gallery Photos
          </button>
          <button type="button" class="btn btn-secondary" data-jump="academy">
            <i class="fas fa-graduation-cap" aria-hidden="true"></i> Manage Courses
          </button>
          <button type="button" class="btn btn-secondary" data-jump="bookings">
            <i class="fas fa-calendar-check" aria-hidden="true"></i> Review Bookings
          </button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Recent Appointment Requests</h2>
            <p>Bookings submitted through the website appointment form alongside EmailJS notifications.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-jump="bookings">View All Bookings</button>
        </div>
        ${
          recentBookings.length === 0
            ? '<div class="empty-state">No online booking requests received yet. When a client submits the booking form on the website, it will appear here immediately.</div>'
            : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Phone</th>
                  <th>Service</th>
                  <th>Date &amp; Time</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${recentBookings
                  .map(
                    (b) => `
                  <tr>
                    <td><strong>${escapeHtml(b.customer_name)}</strong><br><span style="font-size:0.78rem;color:var(--adm-muted);">${escapeHtml(b.customer_email)}</span></td>
                    <td class="tabular">${escapeHtml(b.customer_phone)}</td>
                    <td>${escapeHtml(b.service_type)}</td>
                    <td class="tabular">${escapeHtml(b.appointment_date)} · ${escapeHtml(b.appointment_time)}</td>
                    <td>
                      <span class="status-text is-${escapeHtml(b.status.toLowerCase())}">
                        ${escapeHtml(b.status)}
                      </span>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        }
      </div>
    `;

    viewRoot.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => switchSection(btn.getAttribute('data-jump')));
    });
  }

  /* ========================================================================
     2. MANAGE SERVICES
     ======================================================================== */
  let serviceFilterCategory = 'all';
  let serviceSearchQuery = '';

  function renderServicesSection() {
    const filtered = state.services.filter((s) => {
      const catOk = serviceFilterCategory === 'all' || s.category === serviceFilterCategory;
      const q = serviceSearchQuery.toLowerCase();
      const qOk =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q);
      return catOk && qOk;
    });

    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Services Directory</h2>
            <p>Add, edit, categorize, feature, or hide services. Visible services sync immediately to the public site.</p>
          </div>
          <button type="button" id="addServiceBtn" class="btn btn-primary">
            <i class="fas fa-plus" aria-hidden="true"></i> Add New Service
          </button>
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <input
              type="search"
              id="serviceSearchInput"
              class="inline-input"
              style="width:240px;"
              placeholder="Search services..."
              value="${escapeHtml(serviceSearchQuery)}"
            />
            <select id="serviceCatFilter" class="inline-select" style="width:210px;">
              <option value="all">All Categories (${state.services.length})</option>
              ${SERVICE_CATEGORIES.map(
                (c) => `<option value="${escapeHtml(c)}" ${serviceFilterCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
              ).join('')}
            </select>
          </div>
          <span class="kpi-sub tabular">Showing ${filtered.length} of ${state.services.length} services</span>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Image</th>
                <th>Service Name</th>
                <th>Category</th>
                <th>Price</th>
                <th>Visibility</th>
                <th>Featured</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${
                filtered.length === 0
                  ? '<tr><td colspan="7" class="empty-state">No services match your filter.</td></tr>'
                  : filtered
                      .map(
                        (s) => `
                  <tr>
                    <td>
                      <div class="thumb-cell">
                        ${s.image_url ? `<img src="${escapeHtml(s.image_url)}" alt="${escapeHtml(s.name)}">` : '<i class="fas fa-spa"></i>'}
                      </div>
                    </td>
                    <td>
                      <strong>${escapeHtml(s.name)}</strong>
                      ${s.description ? `<br><span style="font-size:0.78rem;color:var(--adm-muted);">${escapeHtml(s.description.slice(0, 72))}${s.description.length > 72 ? '…' : ''}</span>` : ''}
                    </td>
                    <td>${escapeHtml(s.category)}</td>
                    <td class="tabular"><strong>${escapeHtml(formatServicePricePreview(s))}</strong></td>
                    <td>
                      <span class="status-text ${s.is_visible ? 'is-visible' : 'is-hidden'}">
                        ${s.is_visible ? 'Visible' : 'Hidden'}
                      </span>
                    </td>
                    <td>${s.is_featured ? '<strong style="color:var(--adm-rose);">Featured</strong>' : 'Standard'}</td>
                    <td>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-svc="${s.id}">Edit</button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-svc="${s.id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('addServiceBtn')?.addEventListener('click', () => openServiceModal(null));
    document.getElementById('serviceSearchInput')?.addEventListener('input', (e) => {
      serviceSearchQuery = e.target.value;
      renderServicesSection();
    });
    document.getElementById('serviceCatFilter')?.addEventListener('change', (e) => {
      serviceFilterCategory = e.target.value;
      renderServicesSection();
    });

    viewRoot.querySelectorAll('[data-edit-svc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-svc'));
        const svc = state.services.find((x) => x.id === id);
        if (svc) openServiceModal(svc);
      });
    });

    viewRoot.querySelectorAll('[data-del-svc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-del-svc'));
        const svc = state.services.find((x) => x.id === id);
        if (!svc) return;
        openConfirmDelete(svc.name, async () => {
          await apiFetch(`/api/admin/services/${id}`, { method: 'DELETE' });
          state.services = state.services.filter((x) => x.id !== id);
          renderServicesSection();
          showToast('Service deleted.');
        });
      });
    });
  }

  function openServiceModal(svc) {
    const isEdit = Boolean(svc);
    let pendingFile = null;
    let currentImageUrl = svc?.image_url || '';

    openModal(
      isEdit ? `Edit Service — ${svc.name}` : 'Add New Service',
      `
      <form id="serviceEditorForm">
        <div class="form-grid-2">
          <div class="field">
            <label for="svcName">Service Name *</label>
            <input id="svcName" type="text" required value="${escapeHtml(svc?.name || '')}" placeholder="e.g. HD Engagement Makeup" />
          </div>
          <div class="field">
            <label for="svcCategory">Category *</label>
            <select id="svcCategory" required>
              ${SERVICE_CATEGORIES.map(
                (c) => `<option value="${escapeHtml(c)}" ${svc?.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="svcDesc">Description</label>
          <textarea id="svcDesc" placeholder="Describe what is included in this service">${escapeHtml(svc?.description || '')}</textarea>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="svcPrice">Price (₹) — leave blank for "Contact for Price"</label>
            <input id="svcPrice" type="number" min="0" step="1" value="${svc?.price ?? ''}" placeholder="e.g. 2500" />
          </div>
          <div class="field">
            <label for="svcDiscountPrice">Discounted Price (₹, Optional)</label>
            <input id="svcDiscountPrice" type="number" min="0" step="1" value="${svc?.discount_price ?? ''}" placeholder="Optional" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="svcPriceNote">Price Note (Optional)</label>
            <input id="svcPriceNote" type="text" value="${escapeHtml(svc?.price_note || '')}" placeholder="e.g. By Senior Makeup Artists" />
          </div>
          <div class="field" style="justify-content:flex-end;gap:10px;padding-bottom:6px;">
            <label class="checkbox-row">
              <input id="svcStarting" type="checkbox" ${svc?.is_starting_price ? 'checked' : ''} />
              <span>Display as "Starting From" price</span>
            </label>
            <label class="checkbox-row">
              <input id="svcVisible" type="checkbox" ${svc ? (svc.is_visible ? 'checked' : '') : 'checked'} />
              <span>Visible on public website</span>
            </label>
            <label class="checkbox-row">
              <input id="svcFeatured" type="checkbox" ${svc?.is_featured ? 'checked' : ''} />
              <span>Featured on Home Page</span>
            </label>
          </div>
        </div>

        <div class="upload-box">
          <strong>Service Photograph</strong>
          <p style="font-size:0.82rem;color:var(--adm-muted);">Upload a JPG, PNG, or WebP photo. Automatically resized &amp; optimized before saving.</p>
          <input id="svcImageInput" type="file" accept="image/jpeg,image/png,image/webp" />
          <div id="svcImagePreviewWrap" class="preview-strip">
            ${
              currentImageUrl
                ? `<div class="preview-chip"><img src="${escapeHtml(currentImageUrl)}" alt="Current image"><span>Current photo</span></div>`
                : ''
            }
          </div>
          ${
            currentImageUrl
              ? '<button type="button" id="svcRemoveImgBtn" class="btn btn-secondary btn-sm" style="margin-top:10px;">Remove Current Image</button>'
              : ''
          }
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="svcCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary" id="svcSaveBtn">${isEdit ? 'Save Changes' : 'Create Service'}</button>
        </div>
      </form>
      `
    );

    document.getElementById('svcCancelBtn')?.addEventListener('click', closeModal);

    document.getElementById('svcRemoveImgBtn')?.addEventListener('click', () => {
      currentImageUrl = '';
      pendingFile = null;
      const wrap = document.getElementById('svcImagePreviewWrap');
      if (wrap) wrap.innerHTML = '';
    });

    document.getElementById('svcImageInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const opt = await optimizeImageFile(file);
        pendingFile = opt.file;
        const wrap = document.getElementById('svcImagePreviewWrap');
        if (wrap) {
          wrap.innerHTML = `<div class="preview-chip"><img src="${opt.previewUrl}" alt="Preview"><span>${formatBytes(opt.optimizedSize)} optimized</span></div>`;
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('serviceEditorForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('svcSaveBtn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        let finalImageUrl = currentImageUrl;
        if (pendingFile) {
          const uploaded = await uploadOptimizedFiles([pendingFile]);
          if (uploaded[0]?.url) finalImageUrl = uploaded[0].url;
        }

        const payload = {
          name: document.getElementById('svcName').value.trim(),
          category: document.getElementById('svcCategory').value,
          description: document.getElementById('svcDesc').value.trim(),
          price: document.getElementById('svcPrice').value === '' ? null : Number(document.getElementById('svcPrice').value),
          discount_price:
            document.getElementById('svcDiscountPrice').value === ''
              ? null
              : Number(document.getElementById('svcDiscountPrice').value),
          price_note: document.getElementById('svcPriceNote').value.trim(),
          is_starting_price: document.getElementById('svcStarting').checked,
          is_visible: document.getElementById('svcVisible').checked,
          is_featured: document.getElementById('svcFeatured').checked,
          image_url: finalImageUrl,
        };

        if (isEdit) {
          const res = await apiFetch(`/api/admin/services/${svc.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          state.services = state.services.map((x) => (x.id === svc.id ? res.service : x));
          showToast('Service updated & published.');
        } else {
          const res = await apiFetch('/api/admin/services', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          state.services.push(res.service);
          showToast('New service created & published.');
        }

        closeModal();
        renderServicesSection();
      } catch (err) {
        showToast(err.message || 'Failed to save service.', 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? 'Save Changes' : 'Create Service';
      }
    });
  }

  /* ========================================================================
     3. DEDICATED PRICE MANAGEMENT (SERVICES + ACADEMY FEES + PREVIEW)
     ======================================================================== */
  function renderPricesSection() {
    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Service Price Manager</h2>
            <p>Update service prices, discounts, starting-from labels, and notes. Blank prices show "Contact for Price".</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" id="previewPricesBtn" class="btn btn-secondary">
              <i class="fas fa-eye" aria-hidden="true"></i> Preview Before Publishing
            </button>
            <button type="button" id="saveAllPricesBtn" class="btn btn-primary">
              <i class="fas fa-save" aria-hidden="true"></i> Save &amp; Publish All Prices
            </button>
          </div>
        </div>

        <div class="table-wrap" style="margin-bottom:28px;">
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>Category</th>
                <th style="width:120px;">Price (₹)</th>
                <th style="width:120px;">Discount (₹)</th>
                <th style="width:110px;">Starting?</th>
                <th style="width:220px;">Custom Price Note</th>
              </tr>
            </thead>
            <tbody>
              ${state.services
                .map(
                  (s) => `
                <tr data-price-svc-row="${s.id}">
                  <td><strong>${escapeHtml(s.name)}</strong></td>
                  <td>${escapeHtml(s.category)}</td>
                  <td><input type="number" min="0" step="1" class="inline-input tabular" data-field="price" value="${s.price ?? ''}" placeholder="Contact" /></td>
                  <td><input type="number" min="0" step="1" class="inline-input tabular" data-field="discount_price" value="${s.discount_price ?? ''}" placeholder="None" /></td>
                  <td>
                    <label class="checkbox-row">
                      <input type="checkbox" data-field="is_starting_price" ${s.is_starting_price ? 'checked' : ''} />
                      <span>Starting</span>
                    </label>
                  </td>
                  <td><input type="text" class="inline-input" data-field="price_note" value="${escapeHtml(s.price_note || '')}" placeholder="Optional note" /></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>

        <div class="panel-head" style="margin-top:12px;">
          <div>
            <h2>Academy Course Fees</h2>
            <p>Manage tuition fees and strikethrough original fees for Beauty Academy courses.</p>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Course Title</th>
                <th>Duration</th>
                <th style="width:150px;">Course Fee (₹)</th>
                <th style="width:150px;">Original Fee (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${state.courses
                .map(
                  (c) => `
                <tr data-price-course-row="${c.id}">
                  <td><strong>${escapeHtml(c.title)}</strong></td>
                  <td>${escapeHtml(c.duration || '—')}</td>
                  <td><input type="number" min="0" step="1" class="inline-input tabular" data-field="fee" value="${c.fee ?? ''}" placeholder="Contact" /></td>
                  <td><input type="number" min="0" step="1" class="inline-input tabular" data-field="original_fee" value="${c.original_fee ?? ''}" placeholder="Optional" /></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const collectPricePayload = () => {
      const services = [];
      viewRoot.querySelectorAll('[data-price-svc-row]').forEach((row) => {
        const id = Number(row.getAttribute('data-price-svc-row'));
        const priceRaw = row.querySelector('[data-field="price"]').value;
        const discountRaw = row.querySelector('[data-field="discount_price"]').value;
        const isStarting = row.querySelector('[data-field="is_starting_price"]').checked;
        const note = row.querySelector('[data-field="price_note"]').value.trim();
        const orig = state.services.find((s) => s.id === id);
        services.push({
          id,
          name: orig?.name || '',
          price: priceRaw === '' ? null : Number(priceRaw),
          discount_price: discountRaw === '' ? null : Number(discountRaw),
          is_starting_price: isStarting,
          price_note: note,
        });
      });

      const courses = [];
      viewRoot.querySelectorAll('[data-price-course-row]').forEach((row) => {
        const id = Number(row.getAttribute('data-price-course-row'));
        const feeRaw = row.querySelector('[data-field="fee"]').value;
        const origFeeRaw = row.querySelector('[data-field="original_fee"]').value;
        const orig = state.courses.find((c) => c.id === id);
        courses.push({
          id,
          title: orig?.title || '',
          fee: feeRaw === '' ? null : Number(feeRaw),
          original_fee: origFeeRaw === '' ? null : Number(origFeeRaw),
        });
      });

      return { services, courses };
    };

    document.getElementById('previewPricesBtn')?.addEventListener('click', () => {
      const payload = collectPricePayload();
      openModal(
        'Public Price Preview',
        `
        <p style="margin-bottom:16px;color:var(--adm-muted);">Review how your prices will appear on the live website before publishing:</p>
        <div class="table-wrap" style="max-height:360px;overflow-y:auto;margin-bottom:18px;">
          <table>
            <thead>
              <tr><th>Item</th><th>Public Display</th><th>Note</th></tr>
            </thead>
            <tbody>
              ${payload.services
                .map(
                  (s) => `
                <tr>
                  <td>${escapeHtml(s.name)}</td>
                  <td class="tabular"><strong>${escapeHtml(formatServicePricePreview(s))}</strong></td>
                  <td>${escapeHtml(s.price_note || '—')}</td>
                </tr>
              `
                )
                .join('')}
              ${payload.courses
                .map(
                  (c) => `
                <tr>
                  <td>${escapeHtml(c.title)} <em>(Course)</em></td>
                  <td class="tabular"><strong>${c.fee ? formatINR(c.fee) : 'Contact for Price'}</strong>${c.original_fee ? ` <span style="text-decoration:line-through;color:var(--adm-muted);">${formatINR(c.original_fee)}</span>` : ''}</td>
                  <td>Academy</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="previewCloseBtn">Close Preview</button>
          <button type="button" class="btn btn-primary" id="previewPublishBtn">Publish Prices Now</button>
        </div>
        `
      );
      document.getElementById('previewCloseBtn')?.addEventListener('click', closeModal);
      document.getElementById('previewPublishBtn')?.addEventListener('click', async () => {
        await savePricesBulk(payload);
        closeModal();
      });
    });

    document.getElementById('saveAllPricesBtn')?.addEventListener('click', async () => {
      await savePricesBulk(collectPricePayload());
    });
  }

  async function savePricesBulk(payload) {
    try {
      await apiFetch('/api/admin/prices/bulk', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      await loadAndRenderSection('prices');
      showToast('All service prices & course fees published.');
    } catch (err) {
      showToast(err.message || 'Failed to publish prices.', 'error');
    }
  }

  /* ========================================================================
     4 & 6. GALLERY & TRAINING IMAGES MANAGER (MULTI-UPLOAD + PREVIEW + EDIT)
     ======================================================================== */
  let mediaCategoryFilter = 'all';

  function renderMediaSection(sectionMode) {
    const isTraining = sectionMode === 'training';
    const categories = isTraining ? TRAINING_CATEGORIES : GALLERY_CATEGORIES;
    const filtered = state.gallery.filter(
      (item) => mediaCategoryFilter === 'all' || item.category === mediaCategoryFilter
    );

    let queuedFiles = [];

    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>${isTraining ? 'Upload Academy Training & Student Work Photos' : 'Upload Portfolio & Gallery Photos'}</h2>
            <p>Select one or multiple images from your computer. Images are previewed and automatically optimized before cloud/vault upload.</p>
          </div>
        </div>

        <form id="mediaBatchUploadForm">
          <div class="form-grid-2">
            <div class="field">
              <label for="batchTitle">Title / Series Label *</label>
              <input id="batchTitle" type="text" required placeholder="${isTraining ? 'e.g. Bridal Practical Session Batch' : 'e.g. Reception Bridal Glam'}" />
            </div>
            <div class="field">
              <label for="batchCategory">Category *</label>
              <select id="batchCategory" required>
                ${categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="batchDesc">Description (Optional)</label>
            <input id="batchDesc" type="text" placeholder="Short caption shown in the website lightbox" />
          </div>

          <div class="upload-box">
            <strong>Select Photos (Multiple Supported — JPG, PNG, WebP)</strong>
            <p style="font-size:0.82rem;color:var(--adm-muted);">Preview &amp; automatic size optimization run immediately when selected.</p>
            <input id="batchFileInput" type="file" multiple accept="image/jpeg,image/png,image/webp" required />
            <div id="batchPreviewStrip" class="preview-strip"></div>
          </div>

          <button type="submit" id="batchUploadBtn" class="btn btn-primary">
            <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i> Upload &amp; Publish Photos
          </button>
        </form>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>${isTraining ? 'Published Training & Student Work Gallery' : 'Published Portfolio Gallery'}</h2>
            <p>Click Edit to replace an image, update captions, or toggle visibility.</p>
          </div>
          <select id="mediaFilterSelect" class="inline-select" style="width:220px;">
            <option value="all">All Categories (${state.gallery.length})</option>
            ${categories
              .map(
                (c) =>
                  `<option value="${escapeHtml(c)}" ${mediaCategoryFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
              )
              .join('')}
          </select>
        </div>

        ${
          filtered.length === 0
            ? '<div class="empty-state">No images in this category yet. Upload your first photo above.</div>'
            : `
          <div class="media-admin-grid">
            ${filtered
              .map(
                (item) => `
              <article class="media-admin-card">
                <div class="media-admin-thumb">
                  <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.title)}" />
                </div>
                <div class="media-admin-body">
                  <h4>${escapeHtml(item.title)}</h4>
                  <div class="media-admin-meta">
                    ${escapeHtml(item.category)} · ${item.is_published ? 'Published' : 'Hidden'}
                  </div>
                  ${item.description ? `<p style="font-size:0.82rem;color:var(--adm-muted);">${escapeHtml(item.description)}</p>` : ''}
                  <div class="media-admin-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-media="${item.id}">Edit / Replace</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-media="${item.id}">Delete</button>
                  </div>
                </div>
              </article>
            `
              )
              .join('')}
          </div>
        `
        }
      </div>
    `;

    document.getElementById('mediaFilterSelect')?.addEventListener('change', (e) => {
      mediaCategoryFilter = e.target.value;
      renderMediaSection(sectionMode);
    });

    document.getElementById('batchFileInput')?.addEventListener('change', async (e) => {
      const rawFiles = Array.from(e.target.files || []);
      const strip = document.getElementById('batchPreviewStrip');
      if (!rawFiles.length) {
        queuedFiles = [];
        if (strip) strip.innerHTML = '';
        return;
      }

      if (strip) strip.innerHTML = '<p style="font-size:0.84rem;color:var(--adm-muted);">Optimizing images...</p>';
      queuedFiles = [];
      const chips = [];

      for (const file of rawFiles) {
        try {
          const opt = await optimizeImageFile(file);
          queuedFiles.push(opt.file);
          chips.push(
            `<div class="preview-chip"><img src="${opt.previewUrl}" alt="${escapeHtml(file.name)}"><span>${formatBytes(opt.originalSize)} → ${formatBytes(opt.optimizedSize)}</span></div>`
          );
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
      if (strip) strip.innerHTML = chips.join('');
    });

    document.getElementById('mediaBatchUploadForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!queuedFiles.length) {
        showToast('Please select at least one valid image.', 'error');
        return;
      }

      const btn = document.getElementById('batchUploadBtn');
      btn.disabled = true;
      btn.textContent = 'Uploading...';

      try {
        const uploaded = await uploadOptimizedFiles(queuedFiles);
        const baseTitle = document.getElementById('batchTitle').value.trim();
        const category = document.getElementById('batchCategory').value;
        const description = document.getElementById('batchDesc').value.trim();

        for (let i = 0; i < uploaded.length; i++) {
          const title = uploaded.length > 1 ? `${baseTitle} (${i + 1})` : baseTitle;
          await apiFetch('/api/admin/gallery', {
            method: 'POST',
            body: JSON.stringify({
              title,
              description,
              category,
              section: sectionMode,
              image_url: uploaded[i].url,
              is_published: true,
            }),
          });
        }

        showToast(`${uploaded.length} photo(s) uploaded & published.`);
        await loadAndRenderSection(isTraining ? 'training-images' : 'gallery');
      } catch (err) {
        showToast(err.message || 'Upload failed.', 'error');
        btn.disabled = false;
        btn.textContent = 'Upload & Publish Photos';
      }
    });

    viewRoot.querySelectorAll('[data-edit-media]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-media'));
        const item = state.gallery.find((x) => x.id === id);
        if (item) openEditMediaModal(item, sectionMode, categories);
      });
    });

    viewRoot.querySelectorAll('[data-del-media]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-del-media'));
        const item = state.gallery.find((x) => x.id === id);
        if (!item) return;
        openConfirmDelete(item.title, async () => {
          await apiFetch(`/api/admin/gallery/${id}`, { method: 'DELETE' });
          state.gallery = state.gallery.filter((x) => x.id !== id);
          renderMediaSection(sectionMode);
          showToast('Image deleted.');
        });
      });
    });
  }

  function openEditMediaModal(item, sectionMode, categories) {
    let pendingFile = null;
    openModal(
      `Edit Image — ${item.title}`,
      `
      <form id="editMediaForm">
        <div class="field">
          <label for="editMediaTitle">Title *</label>
          <input id="editMediaTitle" type="text" required value="${escapeHtml(item.title)}" />
        </div>
        <div class="field">
          <label for="editMediaCategory">Category *</label>
          <select id="editMediaCategory" required>
            ${categories.map((c) => `<option value="${escapeHtml(c)}" ${item.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="editMediaDesc">Description</label>
          <textarea id="editMediaDesc">${escapeHtml(item.description || '')}</textarea>
        </div>
        <div class="field">
          <label class="checkbox-row">
            <input id="editMediaPublished" type="checkbox" ${item.is_published ? 'checked' : ''} />
            <span>Published on public website</span>
          </label>
        </div>

        <div class="upload-box">
          <strong>Replace Image (Optional)</strong>
          <input id="editMediaFile" type="file" accept="image/jpeg,image/png,image/webp" />
          <div id="editMediaPreview" class="preview-strip">
            <div class="preview-chip"><img src="${escapeHtml(item.image_url)}" alt="Current"><span>Current photo</span></div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="editMediaCancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="editMediaSave">Save Changes</button>
        </div>
      </form>
      `
    );

    document.getElementById('editMediaCancel')?.addEventListener('click', closeModal);
    document.getElementById('editMediaFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const opt = await optimizeImageFile(file);
        pendingFile = opt.file;
        document.getElementById('editMediaPreview').innerHTML =
          `<div class="preview-chip"><img src="${opt.previewUrl}" alt="Replacement"><span>${formatBytes(opt.optimizedSize)} ready</span></div>`;
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('editMediaForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('editMediaSave');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        let nextUrl = item.image_url;
        if (pendingFile) {
          const uploaded = await uploadOptimizedFiles([pendingFile]);
          if (uploaded[0]?.url) nextUrl = uploaded[0].url;
        }
        const res = await apiFetch(`/api/admin/gallery/${item.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: document.getElementById('editMediaTitle').value.trim(),
            category: document.getElementById('editMediaCategory').value,
            description: document.getElementById('editMediaDesc').value.trim(),
            is_published: document.getElementById('editMediaPublished').checked,
            section: sectionMode,
            image_url: nextUrl,
          }),
        });
        state.gallery = state.gallery.map((x) => (x.id === item.id ? res.item : x));
        closeModal();
        renderMediaSection(sectionMode);
        showToast('Gallery item updated.');
      } catch (err) {
        showToast(err.message, 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Changes';
      }
    });
  }

  /* ========================================================================
     5. MANAGE ACADEMY COURSES
     ======================================================================== */
  function renderAcademySection() {
    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Beauty Academy Courses</h2>
            <p>Manage training courses, fees, durations, course cover images, and published status.</p>
          </div>
          <button type="button" id="addCourseBtn" class="btn btn-primary">
            <i class="fas fa-plus" aria-hidden="true"></i> Add New Course
          </button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cover</th>
                <th>Course Title</th>
                <th>Category</th>
                <th>Duration</th>
                <th>Fee</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.courses
                .map(
                  (c) => `
                <tr>
                  <td>
                    <div class="thumb-cell">
                      ${c.image_url ? `<img src="${escapeHtml(c.image_url)}" alt="${escapeHtml(c.title)}">` : '<i class="fas fa-graduation-cap"></i>'}
                    </div>
                  </td>
                  <td>
                    <strong>${escapeHtml(c.title)}</strong>
                    ${c.is_featured ? '<span style="font-size:0.76rem;color:var(--adm-rose);margin-left:6px;">Featured</span>' : ''}
                  </td>
                  <td>${escapeHtml(c.category)}</td>
                  <td>${escapeHtml(c.duration || '—')}</td>
                  <td class="tabular">
                    <strong>${c.fee ? formatINR(c.fee) : 'Contact for Price'}</strong>
                    ${c.original_fee ? `<br><span style="font-size:0.76rem;text-decoration:line-through;color:var(--adm-muted);">${formatINR(c.original_fee)}</span>` : ''}
                  </td>
                  <td>
                    <span class="status-text ${c.is_published ? 'is-visible' : 'is-hidden'}">
                      ${c.is_published ? 'Published' : 'Unpublished'}
                    </span>
                  </td>
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-secondary btn-sm" data-edit-course="${c.id}">Edit</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-course="${c.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('addCourseBtn')?.addEventListener('click', () => openCourseModal(null));

    viewRoot.querySelectorAll('[data-edit-course]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-course'));
        const course = state.courses.find((x) => x.id === id);
        if (course) openCourseModal(course);
      });
    });

    viewRoot.querySelectorAll('[data-del-course]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-del-course'));
        const course = state.courses.find((x) => x.id === id);
        if (!course) return;
        openConfirmDelete(course.title, async () => {
          await apiFetch(`/api/admin/courses/${id}`, { method: 'DELETE' });
          state.courses = state.courses.filter((x) => x.id !== id);
          renderAcademySection();
          showToast('Course deleted.');
        });
      });
    });
  }

  function openCourseModal(course) {
    const isEdit = Boolean(course);
    let pendingFile = null;
    let currentImageUrl = course?.image_url || '';

    openModal(
      isEdit ? `Edit Course — ${course.title}` : 'Add Academy Course',
      `
      <form id="courseEditorForm">
        <div class="form-grid-2">
          <div class="field">
            <label for="crsTitle">Course Title *</label>
            <input id="crsTitle" type="text" required value="${escapeHtml(course?.title || '')}" />
          </div>
          <div class="field">
            <label for="crsCategory">Category *</label>
            <select id="crsCategory" required>
              ${COURSE_CATEGORIES.map(
                (c) => `<option value="${escapeHtml(c)}" ${course?.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="crsDuration">Duration</label>
            <input id="crsDuration" type="text" value="${escapeHtml(course?.duration || '')}" placeholder="e.g. 2 Months / 7 Days" />
          </div>
          <div class="field">
            <label for="crsFee">Course Fee (₹)</label>
            <input id="crsFee" type="number" min="0" step="1" value="${course?.fee ?? ''}" placeholder="Leave blank for Contact for Price" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="crsOrigFee">Original Fee (₹ Strikethrough, Optional)</label>
            <input id="crsOrigFee" type="number" min="0" step="1" value="${course?.original_fee ?? ''}" />
          </div>
          <div class="field">
            <label for="crsReadMore">Read More Link (Optional URL)</label>
            <input id="crsReadMore" type="url" value="${escapeHtml(course?.read_more_url || '')}" placeholder="https://..." />
          </div>
        </div>

        <div class="field">
          <label for="crsDesc">Course Description</label>
          <textarea id="crsDesc">${escapeHtml(course?.description || '')}</textarea>
        </div>

        <div class="field">
          <label for="crsWaText">WhatsApp Enquiry Pre-fill Message</label>
          <input id="crsWaText" type="text" value="${escapeHtml(course?.whatsapp_text || '')}" placeholder="Hi! I want to enroll in..." />
        </div>

        <div class="form-grid-2" style="margin-bottom:16px;">
          <label class="checkbox-row">
            <input id="crsPublished" type="checkbox" ${course ? (course.is_published ? 'checked' : '') : 'checked'} />
            <span>Publish on public Academy page</span>
          </label>
          <label class="checkbox-row">
            <input id="crsFeatured" type="checkbox" ${course?.is_featured ? 'checked' : ''} />
            <span>Highlight as Featured Course</span>
          </label>
        </div>

        <div class="upload-box">
          <strong>Course Cover Image</strong>
          <input id="crsFileInput" type="file" accept="image/jpeg,image/png,image/webp" />
          <div id="crsPreviewWrap" class="preview-strip">
            ${
              currentImageUrl
                ? `<div class="preview-chip"><img src="${escapeHtml(currentImageUrl)}" alt="Cover"><span>Current cover</span></div>`
                : ''
            }
          </div>
          ${
            currentImageUrl
              ? '<button type="button" id="crsRemoveImgBtn" class="btn btn-secondary btn-sm" style="margin-top:10px;">Remove Cover</button>'
              : ''
          }
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="crsCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary" id="crsSaveBtn">${isEdit ? 'Save Course' : 'Publish Course'}</button>
        </div>
      </form>
      `
    );

    document.getElementById('crsCancelBtn')?.addEventListener('click', closeModal);
    document.getElementById('crsRemoveImgBtn')?.addEventListener('click', () => {
      currentImageUrl = '';
      pendingFile = null;
      document.getElementById('crsPreviewWrap').innerHTML = '';
    });

    document.getElementById('crsFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const opt = await optimizeImageFile(file);
        pendingFile = opt.file;
        document.getElementById('crsPreviewWrap').innerHTML =
          `<div class="preview-chip"><img src="${opt.previewUrl}" alt="Preview"><span>${formatBytes(opt.optimizedSize)} ready</span></div>`;
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('courseEditorForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('crsSaveBtn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        let finalImg = currentImageUrl;
        if (pendingFile) {
          const uploaded = await uploadOptimizedFiles([pendingFile]);
          if (uploaded[0]?.url) finalImg = uploaded[0].url;
        }

        const payload = {
          title: document.getElementById('crsTitle').value.trim(),
          category: document.getElementById('crsCategory').value,
          duration: document.getElementById('crsDuration').value.trim(),
          fee: document.getElementById('crsFee').value === '' ? null : Number(document.getElementById('crsFee').value),
          original_fee:
            document.getElementById('crsOrigFee').value === '' ? null : Number(document.getElementById('crsOrigFee').value),
          read_more_url: document.getElementById('crsReadMore').value.trim(),
          description: document.getElementById('crsDesc').value.trim(),
          whatsapp_text: document.getElementById('crsWaText').value.trim(),
          is_published: document.getElementById('crsPublished').checked,
          is_featured: document.getElementById('crsFeatured').checked,
          image_url: finalImg,
        };

        if (isEdit) {
          const res = await apiFetch(`/api/admin/courses/${course.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          state.courses = state.courses.map((x) => (x.id === course.id ? res.course : x));
          showToast('Course updated.');
        } else {
          const res = await apiFetch('/api/admin/courses', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          state.courses.push(res.course);
          showToast('Course added.');
        }

        closeModal();
        renderAcademySection();
      } catch (err) {
        showToast(err.message || 'Failed to save course.', 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? 'Save Course' : 'Publish Course';
      }
    });
  }

  /* ========================================================================
     7. MANAGE BOOKINGS
     ======================================================================== */
  let bookingStatusFilter = 'all';
  let bookingSearch = '';

  function renderBookingsSection() {
    const filtered = state.bookings.filter((b) => {
      const stOk = bookingStatusFilter === 'all' || b.status === bookingStatusFilter;
      const q = bookingSearch.toLowerCase();
      const qOk =
        !q ||
        b.customer_name.toLowerCase().includes(q) ||
        b.customer_phone.toLowerCase().includes(q) ||
        b.customer_email.toLowerCase().includes(q) ||
        b.service_type.toLowerCase().includes(q);
      return stOk && qOk;
    });

    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Appointment Bookings</h2>
            <p>Review client requests, update status (Pending, Confirmed, Completed), and reply on WhatsApp.</p>
          </div>
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <input
              type="search"
              id="bookingSearchInput"
              class="inline-input"
              style="width:240px;"
              placeholder="Search name, phone, service..."
              value="${escapeHtml(bookingSearch)}"
            />
            <select id="bookingStatusFilter" class="inline-select" style="width:170px;">
              <option value="all">All Statuses (${state.bookings.length})</option>
              <option value="Pending" ${bookingStatusFilter === 'Pending' ? 'selected' : ''}>Pending</option>
              <option value="Confirmed" ${bookingStatusFilter === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
              <option value="Completed" ${bookingStatusFilter === 'Completed' ? 'selected' : ''}>Completed</option>
            </select>
          </div>
          <span class="kpi-sub tabular">Showing ${filtered.length} bookings</span>
        </div>

        ${
          filtered.length === 0
            ? '<div class="empty-state">No bookings match the current filter.</div>'
            : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Contact</th>
                  <th>Service &amp; Notes</th>
                  <th>Appointment</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map((b) => {
                    const cleanDigits = b.customer_phone.replace(/\D/g, '');
                    const waPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
                    const waReply = `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(
                      `Hi ${b.customer_name}, your appointment at Dimple Makeover for ${b.service_type} on ${b.appointment_date} at ${b.appointment_time} is ${b.status}.`
                    )}`;
                    return `
                  <tr>
                    <td><strong>${escapeHtml(b.customer_name)}</strong></td>
                    <td>
                      <div class="tabular">${escapeHtml(b.customer_phone)}</div>
                      <div style="font-size:0.78rem;color:var(--adm-muted);">${escapeHtml(b.customer_email)}</div>
                    </td>
                    <td>
                      <strong>${escapeHtml(b.service_type)}</strong>
                      ${b.special_notes ? `<div style="font-size:0.78rem;color:var(--adm-muted);">${escapeHtml(b.special_notes)}</div>` : ''}
                    </td>
                    <td class="tabular">${escapeHtml(b.appointment_date)}<br><span style="font-size:0.8rem;color:var(--adm-muted);">${escapeHtml(b.appointment_time)}</span></td>
                    <td>
                      <select class="inline-select" style="width:130px;" data-booking-status="${b.id}">
                        <option value="Pending" ${b.status === 'Pending' ? 'selected' : ''}>Pending</option>
                        <option value="Confirmed" ${b.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
                        <option value="Completed" ${b.status === 'Completed' ? 'selected' : ''}>Completed</option>
                      </select>
                    </td>
                    <td>
                      <div style="display:flex;gap:6px;">
                        <a href="${waReply}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" title="Message on WhatsApp">
                          <i class="fab fa-whatsapp" aria-hidden="true"></i>
                        </a>
                        <button type="button" class="btn btn-danger btn-sm" data-del-booking="${b.id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        }
      </div>
    `;

    document.getElementById('bookingSearchInput')?.addEventListener('input', (e) => {
      bookingSearch = e.target.value;
      renderBookingsSection();
    });

    document.getElementById('bookingStatusFilter')?.addEventListener('change', (e) => {
      bookingStatusFilter = e.target.value;
      renderBookingsSection();
    });

    viewRoot.querySelectorAll('[data-booking-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const id = Number(sel.getAttribute('data-booking-status'));
        const status = sel.value;
        try {
          const res = await apiFetch(`/api/admin/bookings/${id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
          });
          state.bookings = state.bookings.map((b) => (b.id === id ? res.booking : b));
          showToast(`Booking #${id} marked as ${status}.`);
        } catch (err) {
          showToast(err.message || 'Status update failed.', 'error');
        }
      });
    });

    viewRoot.querySelectorAll('[data-del-booking]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-del-booking'));
        const b = state.bookings.find((x) => x.id === id);
        if (!b) return;
        openConfirmDelete(`booking for ${b.customer_name}`, async () => {
          await apiFetch(`/api/admin/bookings/${id}`, { method: 'DELETE' });
          state.bookings = state.bookings.filter((x) => x.id !== id);
          renderBookingsSection();
          showToast('Booking deleted.');
        });
      });
    });
  }

  /* ========================================================================
     8. MANAGE TESTIMONIALS
     ======================================================================== */
  function renderTestimonialsSection() {
    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Client Testimonials</h2>
            <p>Manage verified client feedback displayed on the Home and About pages.</p>
          </div>
          <button type="button" id="addTestiBtn" class="btn btn-primary">
            <i class="fas fa-plus" aria-hidden="true"></i> Add Testimonial
          </button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client</th>
                <th>Role</th>
                <th>Rating</th>
                <th>Quote</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.testimonials
                .map(
                  (t) => `
                <tr>
                  <td><strong>${escapeHtml(t.client_name)}</strong></td>
                  <td>${escapeHtml(t.role_label)}</td>
                  <td class="tabular" style="color:var(--adm-gold);">${'★'.repeat(t.rating || 5)}</td>
                  <td style="max-width:420px;">${escapeHtml(t.quote)}</td>
                  <td>
                    <span class="status-text ${t.is_published ? 'is-visible' : 'is-hidden'}">
                      ${t.is_published ? 'Published' : 'Hidden'}
                    </span>
                  </td>
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-secondary btn-sm" data-edit-testi="${t.id}">Edit</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-testi="${t.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('addTestiBtn')?.addEventListener('click', () => openTestimonialModal(null));
    viewRoot.querySelectorAll('[data-edit-testi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-testi'));
        const item = state.testimonials.find((x) => x.id === id);
        if (item) openTestimonialModal(item);
      });
    });
    viewRoot.querySelectorAll('[data-del-testi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-del-testi'));
        const item = state.testimonials.find((x) => x.id === id);
        if (!item) return;
        openConfirmDelete(`testimonial from ${item.client_name}`, async () => {
          await apiFetch(`/api/admin/testimonials/${id}`, { method: 'DELETE' });
          state.testimonials = state.testimonials.filter((x) => x.id !== id);
          renderTestimonialsSection();
          showToast('Testimonial deleted.');
        });
      });
    });
  }

  function openTestimonialModal(t) {
    const isEdit = Boolean(t);
    openModal(
      isEdit ? 'Edit Testimonial' : 'Add Client Testimonial',
      `
      <form id="testiForm">
        <div class="form-grid-2">
          <div class="field">
            <label for="testiName">Client Name *</label>
            <input id="testiName" type="text" required value="${escapeHtml(t?.client_name || '')}" />
          </div>
          <div class="field">
            <label for="testiRole">Service / Role Label</label>
            <input id="testiRole" type="text" value="${escapeHtml(t?.role_label || 'Bridal Client')}" />
          </div>
        </div>
        <div class="field">
          <label for="testiRating">Rating</label>
          <select id="testiRating">
            ${[5, 4, 3, 2, 1].map((r) => `<option value="${r}" ${(t?.rating || 5) === r ? 'selected' : ''}>${r} Stars</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="testiQuote">Review Quote *</label>
          <textarea id="testiQuote" required>${escapeHtml(t?.quote || '')}</textarea>
        </div>
        <div class="field">
          <label class="checkbox-row">
            <input id="testiPublished" type="checkbox" ${t ? (t.is_published ? 'checked' : '') : 'checked'} />
            <span>Published on public website</span>
          </label>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="testiCancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Add Testimonial'}</button>
        </div>
      </form>
      `
    );

    document.getElementById('testiCancel')?.addEventListener('click', closeModal);
    document.getElementById('testiForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        client_name: document.getElementById('testiName').value.trim(),
        role_label: document.getElementById('testiRole').value.trim(),
        rating: Number(document.getElementById('testiRating').value),
        quote: document.getElementById('testiQuote').value.trim(),
        is_published: document.getElementById('testiPublished').checked,
      };
      try {
        if (isEdit) {
          const res = await apiFetch(`/api/admin/testimonials/${t.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          state.testimonials = state.testimonials.map((x) => (x.id === t.id ? res.testimonial : x));
          showToast('Testimonial updated.');
        } else {
          const res = await apiFetch('/api/admin/testimonials', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          state.testimonials.push(res.testimonial);
          showToast('Testimonial added.');
        }
        closeModal();
        renderTestimonialsSection();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  /* ========================================================================
     9. WEBSITE CONTENT EDITOR
     ======================================================================== */
  function renderContentSection() {
    const s = state.settings;
    viewRoot.innerHTML = `
      <form id="websiteContentForm" class="panel">
        <div class="panel-head">
          <div>
            <h2>Website Content &amp; Business Details</h2>
            <p>Edit headlines, contact numbers, studio address, opening hours, and About copy across all pages.</p>
          </div>
          <button type="submit" id="saveContentBtn" class="btn btn-primary">
            <i class="fas fa-save" aria-hidden="true"></i> Save Website Content
          </button>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="setBizName">Brand Wordmark</label>
            <input id="setBizName" name="business_name" type="text" value="${escapeHtml(s.business_name || '')}" />
          </div>
          <div class="field">
            <label for="setFullBizName">Full Business Name</label>
            <input id="setFullBizName" name="full_business_name" type="text" value="${escapeHtml(s.full_business_name || '')}" />
          </div>
          <div class="field">
            <label for="setHours">Opening Hours</label>
            <input id="setHours" name="opening_hours" type="text" value="${escapeHtml(s.opening_hours || '')}" />
          </div>
          <div class="field">
            <label for="setCity">City / State</label>
            <input id="setCity" name="city" type="text" value="${escapeHtml(s.city || '')}" />
          </div>
        </div>

        <div class="field">
          <label for="setAddress">Studio Street Address</label>
          <input id="setAddress" name="address" type="text" value="${escapeHtml(s.address || '')}" />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="setBookingPhone">Primary Booking Phone / WhatsApp</label>
            <input id="setBookingPhone" name="booking_phone" type="text" value="${escapeHtml(s.booking_phone || '')}" />
          </div>
          <div class="field">
            <label for="setContactPhone">Contact Desk Phone / WhatsApp</label>
            <input id="setContactPhone" name="contact_phone" type="text" value="${escapeHtml(s.contact_phone || '')}" />
          </div>
          <div class="field">
            <label for="setAcademyPhone">Academy Admissions WhatsApp</label>
            <input id="setAcademyPhone" name="academy_phone" type="text" value="${escapeHtml(s.academy_phone || '')}" />
          </div>
          <div class="field">
            <label for="setEmail">Contact Email</label>
            <input id="setEmail" name="email" type="email" value="${escapeHtml(s.email || '')}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="setInstaHandle">Instagram Handle</label>
            <input id="setInstaHandle" name="instagram_handle" type="text" value="${escapeHtml(s.instagram_handle || '')}" />
          </div>
          <div class="field">
            <label for="setInstaUrl">Instagram Profile URL</label>
            <input id="setInstaUrl" name="instagram_url" type="url" value="${escapeHtml(s.instagram_url || '')}" />
          </div>
        </div>

        <div class="field">
          <label for="setHeroKicker">Home Hero Kicker</label>
          <input id="setHeroKicker" name="hero_kicker" type="text" value="${escapeHtml(s.hero_kicker || '')}" />
        </div>
        <div class="field">
          <label for="setHeroTitle">Home Hero Headline</label>
          <input id="setHeroTitle" name="hero_title" type="text" value="${escapeHtml(s.hero_title || '')}" />
        </div>
        <div class="field">
          <label for="setHeroSub">Home Hero Subtitle</label>
          <textarea id="setHeroSub" name="hero_subtitle">${escapeHtml(s.hero_subtitle || '')}</textarea>
        </div>

        <div class="field">
          <label for="setAboutHead">About Section Heading</label>
          <input id="setAboutHead" name="about_heading" type="text" value="${escapeHtml(s.about_heading || '')}" />
        </div>
        <div class="field">
          <label for="setAboutDesc">About Studio Description</label>
          <textarea id="setAboutDesc" name="about_description">${escapeHtml(s.about_description || '')}</textarea>
        </div>
        <div class="field">
          <label for="setAcademyWelcome">Academy Welcome Description</label>
          <textarea id="setAcademyWelcome" name="academy_welcome">${escapeHtml(s.academy_welcome || '')}</textarea>
        </div>
      </form>
    `;

    document.getElementById('websiteContentForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('saveContentBtn');
      btn.disabled = true;
      btn.textContent = 'Saving...';

      const formData = new FormData(e.target);
      const settingsPayload = {};
      for (const [k, v] of formData.entries()) {
        settingsPayload[k] = String(v);
      }

      try {
        const res = await apiFetch('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({ settings: settingsPayload }),
        });
        state.settings = res.settings;
        showToast('Website content saved & published.');
      } catch (err) {
        showToast(err.message || 'Failed to save content.', 'error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-save" aria-hidden="true"></i> Save Website Content';
      }
    });
  }

  /* ========================================================================
     10. SETTINGS & ACCOUNT SECURITY
     ======================================================================== */
  function renderSettingsSection(me) {
    const provider = state.overview?.storageProvider || 'server-vault';
    viewRoot.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>System &amp; Storage Status</h2>
            <p>Active persistence and cloud storage configuration.</p>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="kpi-card">
            <div class="kpi-label">Database Engine</div>
            <div style="font-weight:700;color:var(--adm-ink);">SQLite Persistent Database</div>
            <div class="kpi-sub">data/dimple.db (WAL enabled)</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Media Storage Mode</div>
            <div style="font-weight:700;color:var(--adm-ink);">${provider === 'cloudinary' ? 'Cloudinary Cloud CDN' : 'Persistent Server Media Vault'}</div>
            <div class="kpi-sub">${provider === 'cloudinary' ? 'Uploads stored on Cloudinary HTTPS CDN.' : 'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY & CLOUDINARY_API_SECRET to switch to Cloudinary CDN.'}</div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Owner Account Security</h2>
            <p>Signed in as <strong>${escapeHtml(me.email)}</strong></p>
          </div>
        </div>

        ${
          me.configuredByEnv
            ? `<div class="alert-box is-info">Admin credentials are currently managed by <code>ADMIN_EMAIL</code> and <code>ADMIN_PASSWORD</code> environment variables. Update those secrets in your hosting environment to rotate credentials.</div>`
            : `
          <form id="updateCredsForm" style="max-width:480px;">
            <div class="field">
              <label for="credCurrentPass">Current Password *</label>
              <input id="credCurrentPass" type="password" required />
            </div>
            <div class="field">
              <label for="credNewEmail">Admin Email *</label>
              <input id="credNewEmail" type="email" required value="${escapeHtml(me.email)}" />
            </div>
            <div class="field">
              <label for="credNewPass">New Password (Optional, min. 8 chars)</label>
              <input id="credNewPass" type="password" minlength="8" placeholder="Leave blank to keep current password" />
            </div>
            <button type="submit" class="btn btn-primary">Update Owner Credentials</button>
          </form>
        `
        }
      </div>
    `;

    document.getElementById('updateCredsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch('/api/admin/auth/credentials', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: document.getElementById('credCurrentPass').value,
            newEmail: document.getElementById('credNewEmail').value.trim(),
            newPassword: document.getElementById('credNewPass').value,
          }),
        });
        authToken = res.token;
        currentAdminEmail = res.email;
        document.getElementById('topbarAdminEmail').textContent = currentAdminEmail;
        e.target.reset();
        document.getElementById('credNewEmail').value = currentAdminEmail;
        showToast('Owner credentials updated.');
      } catch (err) {
        showToast(err.message || 'Update failed.', 'error');
      }
    });
  }

  /* ========================================================================
     BOOT
     ======================================================================== */
  initAuthScreen();
})();
