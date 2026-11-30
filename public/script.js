/* ==========================================================================
   DIMPLE MAKEOVER BEAUTY PARLOUR — INTERACTIVE & DYNAMIC SETTINGS SCRIPT
   Official Business Number: +91 80533 17727 (wa.me/918053317727)
   Preserves EmailJS booking, lightbox, category filters, smooth scrolling,
   dynamic canonical/SEO metadata, and Admin Business Settings live sync.
   ========================================================================== */

const DIMPLE_DEFAULT_SETTINGS = {
  brandName: 'Dimple Makeover',
  logoUrl: '',
  contactDisplay: '+91 80533 17727',
  contactDigits: '918053317727',
  whatsappDigits: '918053317727',
  email: '22nikhilpandey@gmail.com',
  address: 'Govind Nagar, Gali No. 1, Near Aman Sweets, Sonipat, Haryana',
  openingHours: '10:00 AM – 6:00 PM Daily',
  instagramUrl: 'https://www.instagram.com/dimple_makeover1/',
  seoImage: '/src/assets/images/hero_bridal_editorial_1796044958678.jpg',
  businessDescription:
    'Dimple Makeover is an ISO Certified beauty parlour and makeup academy in Govind Nagar, Sonipat, Haryana with over 10 years of experience in bridal makeup, party glam, facials, and hair styling.',
  pages: {
    home: {
      title: 'Dimple Makeover – Best Beauty Parlour & Bridal Studio in Sonipat',
      description:
        'Dimple Makeover is a premier beauty parlour in Sonipat, Haryana for bridal makeup, party glam, Hydra facials, hair styling, and makeup academy courses. Call +91 80533 17727.',
    },
    services: {
      title: 'Beauty Services & Bridal Makeup in Sonipat | Dimple Makeover',
      description:
        'Explore bridal makeup, HD & airbrush packages, O3+ & Hydra facials, Rica & Milk waxing, and hair styling at Dimple Makeover Beauty Salon in Sonipat.',
    },
    academy: {
      title: 'Makeup Academy & Beauty Training Courses in Sonipat | Dimple Makeover',
      description:
        'Join Dimple Makeover Makeup Academy in Sonipat for professional makeup courses, hair styling, airbrush classes, nail art, and complete beauty diplomas.',
    },
    about: {
      title: 'About Dimple Makeover | Bridal Makeup Artist in Sonipat',
      description:
        'Learn about Dimple Makeover Beauty Parlour in Govind Nagar, Sonipat — 10+ years of experience in bridal makeovers, skincare facials, and beauty artistry.',
    },
    contact: {
      title: 'Contact Dimple Makeover Beauty Salon in Sonipat | +91 80533 17727',
      description:
        'Visit Dimple Makeover at Govind Nagar, Gali No. 1, Near Aman Sweets, Sonipat, Haryana. Call or WhatsApp +91 80533 17727. Open daily 10:00 AM to 6:00 PM.',
    },
    guides: {
      title: 'Bridal Makeup & Beauty Guides for Sonipat | Dimple Makeover',
      description:
        'Expert bridal makeup tips, skincare prep guides, and beauty training advice from Dimple Makeover Beauty Parlour & Academy in Sonipat, Haryana.',
    },
  },
};

const SETTINGS_STORAGE_KEY = 'dimple_makeover_settings_v1';

function loadBusinessSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return structuredClone(DIMPLE_DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw);
    return {
      ...DIMPLE_DEFAULT_SETTINGS,
      ...parsed,
      pages: {
        ...DIMPLE_DEFAULT_SETTINGS.pages,
        ...(parsed.pages || {}),
      },
    };
  } catch {
    return structuredClone(DIMPLE_DEFAULT_SETTINGS);
  }
}

function normalizePhoneDigits(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '918053317727';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function applyBusinessSettings(settings) {
  const telDigits = normalizePhoneDigits(settings.contactDigits || settings.contactDisplay);
  const waDigits = normalizePhoneDigits(settings.whatsappDigits || telDigits);

  // Update brand wordmark / logo text
  document.querySelectorAll('[data-biz="brandName"]').forEach((el) => {
    if (settings.logoUrl && el.classList.contains('logo')) {
      el.innerHTML = `<img src="${settings.logoUrl}" alt="${settings.brandName}" style="height:36px;width:auto;object-fit:contain;" />`;
    } else {
      el.textContent = settings.brandName;
    }
  });

  // Update display phone & tel: hrefs
  document.querySelectorAll('[data-biz="phone"]').forEach((el) => {
    if (el.tagName === 'A') {
      el.setAttribute('href', `tel:+${telDigits}`);
    }
    const prefix = el.getAttribute('data-biz-prefix') || '';
    el.textContent = `${prefix}${settings.contactDisplay}`;
  });

  // Update WhatsApp links while preserving prefilled ?text= message
  document.querySelectorAll('[data-biz="whatsapp"]').forEach((el) => {
    const msg =
      el.getAttribute('data-wa-text') ||
      'Hello Dimple Makeover, I want to enquire about your beauty services.';
    el.setAttribute('href', `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`);
  });

  // Update Email links
  document.querySelectorAll('[data-biz="email"]').forEach((el) => {
    if (el.tagName === 'A') {
      el.setAttribute('href', `mailto:${settings.email}`);
    }
    if (!el.hasAttribute('data-biz-icon-only')) {
      const prefix = el.getAttribute('data-biz-prefix') || '';
      el.textContent = `${prefix}${settings.email}`;
    }
  });

  // Update Address, Hours, Instagram, Business Description
  document.querySelectorAll('[data-biz="address"]').forEach((el) => {
    el.textContent = settings.address;
  });

  document.querySelectorAll('[data-biz="hours"]').forEach((el) => {
    const prefix = el.getAttribute('data-biz-prefix') || '';
    el.textContent = `${prefix}${settings.openingHours}`;
  });

  document.querySelectorAll('[data-biz="instagram"]').forEach((el) => {
    if (el.tagName === 'A') {
      el.setAttribute('href', settings.instagramUrl);
    }
  });

  document.querySelectorAll('[data-biz="description"]').forEach((el) => {
    el.textContent = settings.businessDescription;
  });

  // Apply page-level SEO title & meta description overrides if customized
  const pageKey = document.body.getAttribute('data-page');
  if (pageKey && settings.pages && settings.pages[pageKey]) {
    const pageMeta = settings.pages[pageKey];
    if (pageMeta.title) {
      document.title = pageMeta.title;
      document.querySelector('meta[property="og:title"]')?.setAttribute('content', pageMeta.title);
      document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', pageMeta.title);
    }
    if (pageMeta.description) {
      document.querySelector('meta[name="description"]')?.setAttribute('content', pageMeta.description);
      document
        .querySelector('meta[property="og:description"]')
        ?.setAttribute('content', pageMeta.description);
      document
        .querySelector('meta[name="twitter:description"]')
        ?.setAttribute('content', pageMeta.description);
    }
  }

  // Update SEO image meta if customized
  if (settings.seoImage) {
    document.querySelector('meta[property="og:image"]')?.setAttribute('content', settings.seoImage);
  }

  // Update dynamic canonical & og:url to match deployed domain cleanly
  const currentUrl = window.location.origin + window.location.pathname;
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute('href', currentUrl);
  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content', currentUrl);
}

document.addEventListener('DOMContentLoaded', () => {
  const activeSettings = loadBusinessSettings();
  applyBusinessSettings(activeSettings);

  /* 1. Mobile Navigation Drawer */
  const hamburger = document.querySelector('.hamburger');
  const navLinks = document.querySelector('.nav-links');

  if (hamburger && navLinks) {
    hamburger.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('active');
      hamburger.classList.toggle('active', isOpen);
      hamburger.setAttribute('aria-expanded', String(isOpen));
    });

    navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('active');
        hamburger.classList.remove('active');
        hamburger.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navLinks.classList.contains('active')) {
        navLinks.classList.remove('active');
        hamburger.classList.remove('active');
        hamburger.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* 2. Sticky Header Scroll State & Active Section Spy */
  const siteHeader = document.querySelector('.site-header');
  const spySections = document.querySelectorAll('section[id]');
  const hashNavLinks = document.querySelectorAll('.nav-link[href^="#"]');

  const handleScroll = () => {
    const y = window.scrollY || window.pageYOffset;
    if (siteHeader) {
      siteHeader.classList.toggle('is-scrolled', y > 24);
    }

    if (spySections.length && hashNavLinks.length) {
      let current = '';
      spySections.forEach((sec) => {
        if (y >= sec.offsetTop - 160) {
          current = sec.getAttribute('id') || '';
        }
      });

      if (current) {
        hashNavLinks.forEach((link) => {
          const href = link.getAttribute('href');
          if (href && href.startsWith('#')) {
            link.classList.toggle('active', href === `#${current}`);
          }
        });
      }
    }
  };

  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();

  /* 3. Smooth Scrolling for Same-Page Hash Links */
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.querySelector(href);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  /* 4. Image Fallback Guard (Zero Broken Image Frames) */
  document.querySelectorAll('.media-frame img').forEach((img) => {
    const markBroken = () => {
      img.closest('.media-frame')?.classList.add('is-broken');
    };
    img.addEventListener('error', markBroken);
    if (img.complete && img.naturalWidth === 0) {
      markBroken();
    }
  });

  /* 5. Scroll Reveal (Progressive Enhancement) */
  const revealTargets = document.querySelectorAll('[data-reveal]');
  if (revealTargets.length && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('reveal-ready');
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );
    revealTargets.forEach((el) => revealObserver.observe(el));
  }

  /* 6. Interactive Filter Bars (Gallery Lookbook, Services Menu, Academy Courses) */
  document.querySelectorAll('[data-filter-group]').forEach((bar) => {
    const groupName = bar.getAttribute('data-filter-group');
    const buttons = bar.querySelectorAll('.filter-tab');
    const items = document.querySelectorAll(`[data-filter-item="${groupName}"]`);

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-filter') || 'all';
        buttons.forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');

        items.forEach((item) => {
          const cats = (item.getAttribute('data-category') || '').split(/\s+/);
          const match = filter === 'all' || cats.includes(filter);
          item.classList.toggle('is-hidden', !match);
        });
      });
    });
  });

  /* 7. Interactive Lightbox for Portfolio Gallery */
  const lightbox = document.getElementById('galleryLightbox');
  const lookbookButtons = Array.from(
    document.querySelectorAll('.lookbook-item[data-lightbox-src]')
  );

  if (lightbox && lookbookButtons.length) {
    const lbImg = document.getElementById('lightboxImage');
    const lbTitle = document.getElementById('lightboxTitle');
    const lbCaption = document.getElementById('lightboxCaption');
    const lbClose = document.getElementById('lightboxClose');
    const lbPrev = document.getElementById('lightboxPrev');
    const lbNext = document.getElementById('lightboxNext');
    let currentIndex = 0;

    const getVisibleItems = () =>
      lookbookButtons.filter((btn) => !btn.classList.contains('is-hidden'));

    const renderSlide = (index) => {
      const visible = getVisibleItems();
      if (!visible.length) return;
      currentIndex = (index + visible.length) % visible.length;
      const active = visible[currentIndex];
      if (lbImg) {
        lbImg.src = active.getAttribute('data-lightbox-src') || '';
        lbImg.alt = active.getAttribute('data-lightbox-title') || 'Dimple Makeover portfolio';
      }
      if (lbTitle) lbTitle.textContent = active.getAttribute('data-lightbox-title') || '';
      if (lbCaption) lbCaption.textContent = active.getAttribute('data-lightbox-caption') || '';
    };

    const openLightbox = (btn) => {
      const visible = getVisibleItems();
      const idx = visible.indexOf(btn);
      renderSlide(idx >= 0 ? idx : 0);
      lightbox.classList.add('is-open');
      lightbox.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      lbClose?.focus();
    };

    const closeLightbox = () => {
      lightbox.classList.remove('is-open');
      lightbox.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    };

    lookbookButtons.forEach((btn) => {
      btn.addEventListener('click', () => openLightbox(btn));
    });

    lbClose?.addEventListener('click', closeLightbox);
    lbPrev?.addEventListener('click', () => renderSlide(currentIndex - 1));
    lbNext?.addEventListener('click', () => renderSlide(currentIndex + 1));

    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      if (!lightbox.classList.contains('is-open')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') renderSlide(currentIndex - 1);
      if (e.key === 'ArrowRight') renderSlide(currentIndex + 1);
    });
  }

  /* 8. Booking Form: Min Date, URL Service Preselection & EmailJS Integration */
  const bookingDateInput = document.getElementById('bookingDate');
  if (bookingDateInput) {
    const today = new Date().toISOString().split('T')[0];
    bookingDateInput.min = today;
  }

  const bookingForm = document.getElementById('bookingForm');
  const bookingStatus = document.getElementById('bookingStatus');

  if (bookingForm) {
    const params = new URLSearchParams(window.location.search);
    const requestedService = params.get('service');
    const serviceSelect = bookingForm.querySelector('select[name="service_type"]');
    if (requestedService && serviceSelect) {
      const matched = Array.from(serviceSelect.options).find((opt) =>
        opt.value.toLowerCase().includes(requestedService.toLowerCase())
      );
      if (matched) serviceSelect.value = matched.value;
    }

    if (typeof window.emailjs !== 'undefined') {
      window.emailjs.init('YlapkPztHG7dz3CdD');
    }

    bookingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!bookingStatus) return;

      const currentSettings = loadBusinessSettings();
      const waDigits = normalizePhoneDigits(
        currentSettings.whatsappDigits || currentSettings.contactDigits
      );
      const telDigits = normalizePhoneDigits(
        currentSettings.contactDigits || currentSettings.contactDisplay
      );

      const submitBtn = bookingForm.querySelector('button[type="submit"]');
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

      const nameVal = bookingForm.querySelector('[name="customer_name"]')?.value.trim() || '';
      const phoneVal = bookingForm.querySelector('[name="customer_phone"]')?.value.trim() || '';
      const dateVal = bookingForm.querySelector('[name="appointment_date"]')?.value || '';
      const timeVal = bookingForm.querySelector('[name="appointment_time"]')?.value || '';
      const serviceVal = bookingForm.querySelector('[name="service_type"]')?.value || '';

      const waSummary = encodeURIComponent(
        `Hello Dimple Makeover, I want to book an appointment.\nName: ${nameVal}\nPhone: ${phoneVal}\nService: ${serviceVal}\nDate: ${dateVal}\nTime: ${timeVal}`
      );
      const waHref = `https://wa.me/${waDigits}?text=${waSummary}`;

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>Sending Request...</span>';
      }

      bookingStatus.className = 'booking-status is-visible is-loading';
      bookingStatus.innerHTML = 'Sending your appointment request...';

      try {
        if (typeof window.emailjs === 'undefined') {
          throw new Error('EmailJS unavailable');
        }
        await window.emailjs.sendForm('service_g9lc29o', 'template_ud5eaxj', bookingForm);
        bookingStatus.className = 'booking-status is-visible is-success';
        bookingStatus.innerHTML = `
          <strong>Booking Confirmed.</strong> Your appointment request for <strong>${serviceVal || 'your selected service'}</strong> has been received. Check your email or confirm directly on WhatsApp.
          <div class="status-actions">
            <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp">
              <i class="fab fa-whatsapp"></i> Confirm on WhatsApp
            </a>
          </div>
        `;
        bookingForm.reset();
      } catch (error) {
        console.error('EmailJS error:', error);
        bookingStatus.className = 'booking-status is-visible is-error';
        bookingStatus.innerHTML = `
          <strong>Unable to send email confirmation right now.</strong> Please call <a href="tel:+${telDigits}" style="text-decoration:underline;font-weight:700;">${currentSettings.contactDisplay}</a> or send your booking directly via WhatsApp.
          <div class="status-actions">
            <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp">
              <i class="fab fa-whatsapp"></i> Send Booking via WhatsApp
            </a>
          </div>
        `;
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }

  /* 9. Admin Business & SEO Settings Dashboard */
  const adminForm = document.getElementById('adminSettingsForm');
  if (adminForm) {
    const statusToast = document.getElementById('adminStatusToast');
    const resetBtn = document.getElementById('resetSettingsBtn');
    const exportBtn = document.getElementById('exportSettingsBtn');

    const populateAdminForm = (settings) => {
      adminForm.querySelector('[name="brandName"]').value = settings.brandName || '';
      adminForm.querySelector('[name="logoUrl"]').value = settings.logoUrl || '';
      adminForm.querySelector('[name="contactDisplay"]').value = settings.contactDisplay || '';
      adminForm.querySelector('[name="whatsappDigits"]').value = settings.whatsappDigits || '';
      adminForm.querySelector('[name="email"]').value = settings.email || '';
      adminForm.querySelector('[name="address"]').value = settings.address || '';
      adminForm.querySelector('[name="openingHours"]').value = settings.openingHours || '';
      adminForm.querySelector('[name="instagramUrl"]').value = settings.instagramUrl || '';
      adminForm.querySelector('[name="seoImage"]').value = settings.seoImage || '';
      adminForm.querySelector('[name="businessDescription"]').value =
        settings.businessDescription || '';

      ['home', 'services', 'academy', 'about', 'contact', 'guides'].forEach((key) => {
        const titleInput = adminForm.querySelector(`[name="seo_${key}_title"]`);
        const descInput = adminForm.querySelector(`[name="seo_${key}_desc"]`);
        if (titleInput) titleInput.value = settings.pages?.[key]?.title || '';
        if (descInput) descInput.value = settings.pages?.[key]?.description || '';
      });
    };

    populateAdminForm(activeSettings);

    const showToast = (msg) => {
      if (!statusToast) return;
      statusToast.textContent = msg;
      statusToast.classList.add('is-visible');
    };

    adminForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const contactDisplay = adminForm.querySelector('[name="contactDisplay"]').value.trim();
      const whatsappRaw = adminForm.querySelector('[name="whatsappDigits"]').value.trim();

      const updated = {
        brandName: adminForm.querySelector('[name="brandName"]').value.trim() || 'Dimple Makeover',
        logoUrl: adminForm.querySelector('[name="logoUrl"]').value.trim(),
        contactDisplay: contactDisplay || '+91 80533 17727',
        contactDigits: normalizePhoneDigits(contactDisplay),
        whatsappDigits: normalizePhoneDigits(whatsappRaw || contactDisplay),
        email: adminForm.querySelector('[name="email"]').value.trim(),
        address: adminForm.querySelector('[name="address"]').value.trim(),
        openingHours: adminForm.querySelector('[name="openingHours"]').value.trim(),
        instagramUrl: adminForm.querySelector('[name="instagramUrl"]').value.trim(),
        seoImage: adminForm.querySelector('[name="seoImage"]').value.trim(),
        businessDescription: adminForm.querySelector('[name="businessDescription"]').value.trim(),
        pages: {
          home: {
            title: adminForm.querySelector('[name="seo_home_title"]').value.trim(),
            description: adminForm.querySelector('[name="seo_home_desc"]').value.trim(),
          },
          services: {
            title: adminForm.querySelector('[name="seo_services_title"]').value.trim(),
            description: adminForm.querySelector('[name="seo_services_desc"]').value.trim(),
          },
          academy: {
            title: adminForm.querySelector('[name="seo_academy_title"]').value.trim(),
            description: adminForm.querySelector('[name="seo_academy_desc"]').value.trim(),
          },
          about: {
            title: adminForm.querySelector('[name="seo_about_title"]').value.trim(),
            description: adminForm.querySelector('[name="seo_about_desc"]').value.trim(),
          },
          contact: {
            title: adminForm.querySelector('[name="seo_contact_title"]').value.trim(),
            description: adminForm.querySelector('[name="seo_contact_desc"]').value.trim(),
          },
          guides: {
            title: adminForm.querySelector('[name="seo_guides_title"]').value.trim(),
            description: adminForm.querySelector('[name="seo_guides_desc"]').value.trim(),
          },
        },
      };

      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));
      applyBusinessSettings(updated);
      showToast(
        `Saved! Contact number (${updated.contactDisplay}) and SEO settings are now active across all public pages.`
      );
    });

    resetBtn?.addEventListener('click', () => {
      localStorage.removeItem(SETTINGS_STORAGE_KEY);
      const defaults = structuredClone(DIMPLE_DEFAULT_SETTINGS);
      populateAdminForm(defaults);
      applyBusinessSettings(defaults);
      showToast('Restored verified defaults (+91 80533 17727 and Sonipat SEO metadata).');
    });

    exportBtn?.addEventListener('click', () => {
      const current = loadBusinessSettings();
      const blob = new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'dimple-makeover-seo-settings.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported dimple-makeover-seo-settings.json.');
    });
  }
});
