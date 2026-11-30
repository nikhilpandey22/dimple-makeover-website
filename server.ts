import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import 'dotenv/config';
import {
  claimInitialAdmin,
  createSessionToken,
  getAuthStatus,
  requireAdmin,
  revokeSessionToken,
  updateAdminCredentials,
  verifyAdminLogin,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { db, getAllSettingsMap, seedInitialDataIfEmpty } from './server/db.ts';
import {
  deleteStoredUploadByUrl,
  isCloudinaryConfigured,
  resolveSafeUploadFile,
  saveUploadedImage,
} from './server/media.ts';

seedInitialDataIfEmpty();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB raw limit
    files: 12,
  },
});

function sanitizeText(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function sanitizeSafeUrl(val: unknown): string {
  const s = sanitizeText(val, 500);
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return s;
    }
  } catch {
    return '';
  }
  return '';
}

/* ==========================================================================
   PERSISTENT UPLOADED MEDIA SERVING
   ========================================================================== */
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const resolved = resolveSafeUploadFile(req.params.filename);
  if (!resolved) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('Content-Type', resolved.mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(resolved.buffer);
});

/* ==========================================================================
   PUBLIC API ROUTES
   ========================================================================== */
app.get('/api/public/site', (_req: Request, res: Response) => {
  const settings = getAllSettingsMap();
  const services = db
    .prepare('SELECT * FROM services WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  const courses = db
    .prepare('SELECT * FROM courses WHERE is_published = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  const gallery = db
    .prepare(
      "SELECT * FROM gallery_items WHERE is_published = 1 AND section = 'gallery' ORDER BY sort_order ASC, id DESC"
    )
    .all();
  const trainingImages = db
    .prepare(
      "SELECT * FROM gallery_items WHERE is_published = 1 AND section = 'training' ORDER BY sort_order ASC, id DESC"
    )
    .all();
  const testimonials = db
    .prepare('SELECT * FROM testimonials WHERE is_published = 1 ORDER BY id ASC')
    .all();

  res.json({
    settings,
    services,
    courses,
    gallery,
    trainingImages,
    testimonials,
  });
});

app.get('/api/public/services', (_req: Request, res: Response) => {
  const services = db
    .prepare('SELECT * FROM services WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ services });
});

app.get('/api/public/courses', (_req: Request, res: Response) => {
  const courses = db
    .prepare('SELECT * FROM courses WHERE is_published = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ courses });
});

app.get('/api/public/gallery', (req: Request, res: Response) => {
  const section = sanitizeText(req.query.section, 40);
  const items = section
    ? db
        .prepare(
          'SELECT * FROM gallery_items WHERE is_published = 1 AND section = ? ORDER BY sort_order ASC, id DESC'
        )
        .all(section)
    : db
        .prepare('SELECT * FROM gallery_items WHERE is_published = 1 ORDER BY sort_order ASC, id DESC')
        .all();
  res.json({ items });
});

app.get('/api/public/testimonials', (_req: Request, res: Response) => {
  const testimonials = db
    .prepare('SELECT * FROM testimonials WHERE is_published = 1 ORDER BY id ASC')
    .all();
  res.json({ testimonials });
});

app.post('/api/public/bookings', (req: Request, res: Response) => {
  const customerName = sanitizeText(req.body?.customer_name, 120);
  const customerEmail = sanitizeText(req.body?.customer_email, 160);
  const customerPhone = sanitizeText(req.body?.customer_phone, 30);
  const appointmentDate = sanitizeText(req.body?.appointment_date, 30);
  const appointmentTime = sanitizeText(req.body?.appointment_time, 30);
  const serviceType = sanitizeText(req.body?.service_type, 160);
  const specialNotes = sanitizeText(req.body?.special_notes, 800);

  if (!customerName || !customerEmail || !customerPhone || !appointmentDate || !appointmentTime || !serviceType) {
    res.status(400).json({ error: 'Please complete all required booking fields.' });
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO bookings (
        customer_name, customer_email, customer_phone, appointment_date,
        appointment_time, service_type, special_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
    )
    .run(
      customerName,
      customerEmail,
      customerPhone,
      appointmentDate,
      appointmentTime,
      serviceType,
      specialNotes,
      now,
      now
    );

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    status: 'Pending',
    created_at: now,
  });
});

/* ==========================================================================
   ADMIN AUTHENTICATION ROUTES
   ========================================================================== */
app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
  res.json(getAuthStatus());
});

app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
  const email = sanitizeText(req.body?.email, 160);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = claimInitialAdmin(email, password);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  const token = createSessionToken(email.toLowerCase());
  res.status(201).json({ token, email: email.toLowerCase() });
});

app.post('/api/admin/auth/login', (req: Request, res: Response) => {
  const email = sanitizeText(req.body?.email, 160);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = verifyAdminLogin(email, password);
  if (!result.ok || !result.email) {
    res.status(401).json({ error: result.error || 'Authentication failed.' });
    return;
  }
  const token = createSessionToken(result.email);
  res.json({ token, email: result.email });
});

app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    revokeSessionToken(authHeader.slice('Bearer '.length).trim());
  }
  res.json({ ok: true });
});

app.get('/api/admin/auth/me', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const status = getAuthStatus();
  res.json({
    email: req.admin!.email,
    configuredByEnv: status.configuredByEnv,
  });
});

app.post('/api/admin/auth/credentials', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newEmail = sanitizeText(req.body?.newEmail, 160) || req.admin!.email;
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  const result = updateAdminCredentials(currentPassword, newEmail, newPassword);
  if (!result.ok || !result.email) {
    res.status(400).json({ error: result.error });
    return;
  }
  const nextToken = createSessionToken(result.email);
  res.json({ ok: true, email: result.email, token: nextToken });
});

/* ==========================================================================
   PROTECTED ADMIN DASHBOARD & CRUD ROUTES
   ========================================================================== */
app.get('/api/admin/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const totalServices = (db.prepare('SELECT COUNT(*) as c FROM services').get() as { c: number }).c;
  const visibleServices = (db.prepare('SELECT COUNT(*) as c FROM services WHERE is_visible = 1').get() as { c: number }).c;
  const totalCourses = (db.prepare('SELECT COUNT(*) as c FROM courses').get() as { c: number }).c;
  const publishedCourses = (db.prepare('SELECT COUNT(*) as c FROM courses WHERE is_published = 1').get() as { c: number }).c;
  const galleryCount = (db.prepare("SELECT COUNT(*) as c FROM gallery_items WHERE section = 'gallery'").get() as { c: number }).c;
  const trainingCount = (db.prepare("SELECT COUNT(*) as c FROM gallery_items WHERE section = 'training'").get() as { c: number }).c;
  const bookingsPending = (db.prepare("SELECT COUNT(*) as c FROM bookings WHERE status = 'Pending'").get() as { c: number }).c;
  const bookingsConfirmed = (db.prepare("SELECT COUNT(*) as c FROM bookings WHERE status = 'Confirmed'").get() as { c: number }).c;
  const bookingsCompleted = (db.prepare("SELECT COUNT(*) as c FROM bookings WHERE status = 'Completed'").get() as { c: number }).c;
  const totalBookings = (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c;
  const testimonialsCount = (db.prepare('SELECT COUNT(*) as c FROM testimonials').get() as { c: number }).c;

  const recentBookings = db
    .prepare('SELECT * FROM bookings ORDER BY id DESC LIMIT 6')
    .all();

  res.json({
    stats: {
      totalServices,
      visibleServices,
      totalCourses,
      publishedCourses,
      galleryCount,
      trainingCount,
      bookingsPending,
      bookingsConfirmed,
      bookingsCompleted,
      totalBookings,
      testimonialsCount,
    },
    recentBookings,
    storageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'server-vault',
  });
});

/* --- Media Upload --- */
app.post(
  '/api/admin/upload',
  requireAdmin,
  upload.array('files', 12),
  async (req: AuthenticatedRequest, res: Response) => {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    if (!files.length) {
      res.status(400).json({ error: 'No image files received.' });
      return;
    }

    try {
      const uploaded = [];
      for (const file of files) {
        const saved = await saveUploadedImage(file.buffer, file.mimetype);
        uploaded.push(saved);
      }
      res.status(201).json({ files: uploaded });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Image upload failed.';
      res.status(400).json({ error: message });
    }
  }
);

/* --- Services CRUD --- */
app.get('/api/admin/services', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const services = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all();
  res.json({ services });
});

app.post('/api/admin/services', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const name = sanitizeText(req.body?.name, 140);
  const category = sanitizeText(req.body?.category, 80);
  const description = sanitizeText(req.body?.description, 1000);
  const price = sanitizeOptionalNumber(req.body?.price);
  const discountPrice = sanitizeOptionalNumber(req.body?.discount_price);
  const isStartingPrice = req.body?.is_starting_price ? 1 : 0;
  const priceNote = sanitizeText(req.body?.price_note, 180);
  const imageUrl = sanitizeSafeUrl(req.body?.image_url);
  const isVisible = req.body?.is_visible === false || req.body?.is_visible === 0 ? 0 : 1;
  const isFeatured = req.body?.is_featured ? 1 : 0;

  if (!name || !category) {
    res.status(400).json({ error: 'Service name and category are required.' });
    return;
  }

  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM services').get() as { m: number }).m;
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO services (
        name, category, description, price, discount_price, is_starting_price,
        price_note, image_url, is_visible, is_featured, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      name,
      category,
      description,
      price,
      discountPrice,
      isStartingPrice,
      priceNote,
      imageUrl,
      isVisible,
      isFeatured,
      maxSort + 1,
      now,
      now
    );

  const created = db.prepare('SELECT * FROM services WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ service: created });
});

app.put('/api/admin/services/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as
    | { image_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Service not found.' });
    return;
  }

  const name = sanitizeText(req.body?.name, 140);
  const category = sanitizeText(req.body?.category, 80);
  const description = sanitizeText(req.body?.description, 1000);
  const price = sanitizeOptionalNumber(req.body?.price);
  const discountPrice = sanitizeOptionalNumber(req.body?.discount_price);
  const isStartingPrice = req.body?.is_starting_price ? 1 : 0;
  const priceNote = sanitizeText(req.body?.price_note, 180);
  const imageUrl = sanitizeSafeUrl(req.body?.image_url);
  const isVisible = req.body?.is_visible === false || req.body?.is_visible === 0 ? 0 : 1;
  const isFeatured = req.body?.is_featured ? 1 : 0;

  if (!name || !category) {
    res.status(400).json({ error: 'Service name and category are required.' });
    return;
  }

  if (existing.image_url && existing.image_url !== imageUrl) {
    deleteStoredUploadByUrl(existing.image_url);
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE services SET
      name = ?, category = ?, description = ?, price = ?, discount_price = ?,
      is_starting_price = ?, price_note = ?, image_url = ?, is_visible = ?,
      is_featured = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    name,
    category,
    description,
    price,
    discountPrice,
    isStartingPrice,
    priceNote,
    imageUrl,
    isVisible,
    isFeatured,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  res.json({ service: updated });
});

app.delete('/api/admin/services/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT image_url FROM services WHERE id = ?').get(id) as
    | { image_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Service not found.' });
    return;
  }

  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  if (existing.image_url) {
    deleteStoredUploadByUrl(existing.image_url);
  }
  res.json({ ok: true });
});

/* --- Dedicated Price Management Bulk Save --- */
app.put('/api/admin/prices/bulk', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const serviceUpdates = Array.isArray(req.body?.services) ? req.body.services : [];
  const courseUpdates = Array.isArray(req.body?.courses) ? req.body.courses : [];
  const now = new Date().toISOString();

  const updateSvcStmt = db.prepare(`
    UPDATE services SET
      price = ?, discount_price = ?, is_starting_price = ?, price_note = ?, updated_at = ?
    WHERE id = ?
  `);
  const updateCourseStmt = db.prepare(`
    UPDATE courses SET
      fee = ?, original_fee = ?, updated_at = ?
    WHERE id = ?
  `);

  db.exec('BEGIN');
  try {
    for (const item of serviceUpdates) {
      const id = Number(item?.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      updateSvcStmt.run(
        sanitizeOptionalNumber(item.price),
        sanitizeOptionalNumber(item.discount_price),
        item.is_starting_price ? 1 : 0,
        sanitizeText(item.price_note, 180),
        now,
        id
      );
    }

    for (const item of courseUpdates) {
      const id = Number(item?.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      updateCourseStmt.run(
        sanitizeOptionalNumber(item.fee),
        sanitizeOptionalNumber(item.original_fee),
        now,
        id
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to save price updates.' });
    return;
  }

  res.json({ ok: true });
});

/* --- Academy Courses CRUD --- */
app.get('/api/admin/courses', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const courses = db.prepare('SELECT * FROM courses ORDER BY sort_order ASC, id ASC').all();
  res.json({ courses });
});

app.post('/api/admin/courses', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeText(req.body?.title, 160);
  const category = sanitizeText(req.body?.category, 80) || 'Makeup';
  const duration = sanitizeText(req.body?.duration, 80);
  const fee = sanitizeOptionalNumber(req.body?.fee);
  const originalFee = sanitizeOptionalNumber(req.body?.original_fee);
  const description = sanitizeText(req.body?.description, 1000);
  const imageUrl = sanitizeSafeUrl(req.body?.image_url);
  const readMoreUrl = sanitizeSafeUrl(req.body?.read_more_url);
  const whatsappText = sanitizeText(req.body?.whatsapp_text, 240);
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;
  const isFeatured = req.body?.is_featured ? 1 : 0;

  if (!title) {
    res.status(400).json({ error: 'Course title is required.' });
    return;
  }

  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM courses').get() as { m: number }).m;
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO courses (
        title, category, duration, fee, original_fee, description, image_url,
        read_more_url, whatsapp_text, is_published, is_featured, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title,
      category,
      duration,
      fee,
      originalFee,
      description,
      imageUrl,
      readMoreUrl,
      whatsappText,
      isPublished,
      isFeatured,
      maxSort + 1,
      now,
      now
    );

  const created = db.prepare('SELECT * FROM courses WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ course: created });
});

app.put('/api/admin/courses/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT image_url FROM courses WHERE id = ?').get(id) as
    | { image_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }

  const title = sanitizeText(req.body?.title, 160);
  const category = sanitizeText(req.body?.category, 80) || 'Makeup';
  const duration = sanitizeText(req.body?.duration, 80);
  const fee = sanitizeOptionalNumber(req.body?.fee);
  const originalFee = sanitizeOptionalNumber(req.body?.original_fee);
  const description = sanitizeText(req.body?.description, 1000);
  const imageUrl = sanitizeSafeUrl(req.body?.image_url);
  const readMoreUrl = sanitizeSafeUrl(req.body?.read_more_url);
  const whatsappText = sanitizeText(req.body?.whatsapp_text, 240);
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;
  const isFeatured = req.body?.is_featured ? 1 : 0;

  if (!title) {
    res.status(400).json({ error: 'Course title is required.' });
    return;
  }

  if (existing.image_url && existing.image_url !== imageUrl) {
    deleteStoredUploadByUrl(existing.image_url);
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE courses SET
      title = ?, category = ?, duration = ?, fee = ?, original_fee = ?,
      description = ?, image_url = ?, read_more_url = ?, whatsapp_text = ?,
      is_published = ?, is_featured = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    title,
    category,
    duration,
    fee,
    originalFee,
    description,
    imageUrl,
    readMoreUrl,
    whatsappText,
    isPublished,
    isFeatured,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
  res.json({ course: updated });
});

app.delete('/api/admin/courses/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT image_url FROM courses WHERE id = ?').get(id) as
    | { image_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }
  db.prepare('DELETE FROM courses WHERE id = ?').run(id);
  if (existing.image_url) {
    deleteStoredUploadByUrl(existing.image_url);
  }
  res.json({ ok: true });
});

/* --- Gallery & Training Images CRUD --- */
app.get('/api/admin/gallery', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const section = sanitizeText(req.query.section, 40);
  const items = section
    ? db.prepare('SELECT * FROM gallery_items WHERE section = ? ORDER BY sort_order ASC, id DESC').all(section)
    : db.prepare('SELECT * FROM gallery_items ORDER BY sort_order ASC, id DESC').all();
  res.json({ items });
});

app.post('/api/admin/gallery', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeText(req.body?.title, 140);
  const description = sanitizeText(req.body?.description, 600);
  const category = sanitizeText(req.body?.category, 80);
  const section = req.body?.section === 'training' ? 'training' : 'gallery';
  const imageUrl = sanitizeSafeUrl(req.body?.image_url);
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;

  if (!title || !category || !imageUrl) {
    res.status(400).json({ error: 'Title, category, and image are required.' });
    return;
  }

  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM gallery_items').get() as { m: number }).m;
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO gallery_items (
        title, description, category, section, image_url, is_published, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, description, category, section, imageUrl, isPublished, maxSort + 1, now, now);

  const created = db.prepare('SELECT * FROM gallery_items WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ item: created });
});

app.put('/api/admin/gallery/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT image_url FROM gallery_items WHERE id = ?').get(id) as
    | { image_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Gallery item not found.' });
    return;
  }

  const title = sanitizeText(req.body?.title, 140);
  const description = sanitizeText(req.body?.description, 600);
  const category = sanitizeText(req.body?.category, 80);
  const section = req.body?.section === 'training' ? 'training' : 'gallery';
  const imageUrl = sanitizeSafeUrl(req.body?.image_url);
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;

  if (!title || !category || !imageUrl) {
    res.status(400).json({ error: 'Title, category, and image are required.' });
    return;
  }

  if (existing.image_url && existing.image_url !== imageUrl) {
    deleteStoredUploadByUrl(existing.image_url);
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE gallery_items SET
      title = ?, description = ?, category = ?, section = ?, image_url = ?,
      is_published = ?, updated_at = ?
     WHERE id = ?`
  ).run(title, description, category, section, imageUrl, isPublished, now, id);

  const updated = db.prepare('SELECT * FROM gallery_items WHERE id = ?').get(id);
  res.json({ item: updated });
});

app.delete('/api/admin/gallery/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT image_url FROM gallery_items WHERE id = ?').get(id) as
    | { image_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Gallery item not found.' });
    return;
  }
  db.prepare('DELETE FROM gallery_items WHERE id = ?').run(id);
  if (existing.image_url) {
    deleteStoredUploadByUrl(existing.image_url);
  }
  res.json({ ok: true });
});

/* --- Bookings Management --- */
app.get('/api/admin/bookings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const bookings = db.prepare('SELECT * FROM bookings ORDER BY id DESC').all();
  res.json({ bookings });
});

app.patch('/api/admin/bookings/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const status = sanitizeText(req.body?.status, 30);
  if (!['Pending', 'Confirmed', 'Completed'].includes(status)) {
    res.status(400).json({ error: 'Status must be Pending, Confirmed, or Completed.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM bookings WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
  const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  res.json({ booking: updated });
});

app.delete('/api/admin/bookings/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  res.json({ ok: true });
});

/* --- Testimonials CRUD --- */
app.get('/api/admin/testimonials', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const testimonials = db.prepare('SELECT * FROM testimonials ORDER BY id DESC').all();
  res.json({ testimonials });
});

app.post('/api/admin/testimonials', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const clientName = sanitizeText(req.body?.client_name, 100);
  const roleLabel = sanitizeText(req.body?.role_label, 80) || 'Client';
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating) || 5));
  const quote = sanitizeText(req.body?.quote, 600);
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;

  if (!clientName || !quote) {
    res.status(400).json({ error: 'Client name and testimonial quote are required.' });
    return;
  }

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO testimonials (client_name, role_label, rating, quote, is_published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(clientName, roleLabel, rating, quote, isPublished, now, now);

  const created = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ testimonial: created });
});

app.put('/api/admin/testimonials/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM testimonials WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Testimonial not found.' });
    return;
  }

  const clientName = sanitizeText(req.body?.client_name, 100);
  const roleLabel = sanitizeText(req.body?.role_label, 80) || 'Client';
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating) || 5));
  const quote = sanitizeText(req.body?.quote, 600);
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;

  if (!clientName || !quote) {
    res.status(400).json({ error: 'Client name and quote are required.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE testimonials SET client_name = ?, role_label = ?, rating = ?, quote = ?, is_published = ?, updated_at = ? WHERE id = ?`
  ).run(clientName, roleLabel, rating, quote, isPublished, now, id);

  const updated = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id);
  res.json({ testimonial: updated });
});

app.delete('/api/admin/testimonials/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM testimonials WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Testimonial not found.' });
    return;
  }
  res.json({ ok: true });
});

/* --- Website Content / Settings --- */
app.get('/api/admin/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ settings: getAllSettingsMap() });
});

app.put('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const incoming = req.body?.settings;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }

  const allowedKeys = new Set([
    'business_name',
    'full_business_name',
    'city',
    'address',
    'opening_hours',
    'booking_phone',
    'contact_phone',
    'academy_phone',
    'email',
    'instagram_url',
    'instagram_handle',
    'hero_kicker',
    'hero_title',
    'hero_subtitle',
    'about_heading',
    'about_description',
    'stat_years',
    'stat_clients',
    'stat_bridal',
    'iso_label',
    'academy_welcome',
  ]);

  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );

  db.exec('BEGIN');
  try {
    for (const [key, rawVal] of Object.entries(incoming as Record<string, unknown>)) {
      if (!allowedKeys.has(key)) continue;
      const val = sanitizeText(rawVal, 1000);
      upsert.run(key, val, now);
    }
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to update site settings.' });
    return;
  }

  res.json({ settings: getAllSettingsMap() });
});

/* --- Multer & JSON Error Handler --- */
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'Image exceeds 8 MB maximum size before optimization.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

/* ==========================================================================
   FRONTEND HTML ROUTING + VITE MIDDLEWARE (DEV) / DIST STATIC (PROD)
   ========================================================================== */
const CLEAN_HTML_ROUTES: Record<string, string> = {
  '/': 'index.html',
  '/index': 'index.html',
  '/services': 'services.html',
  '/academy': 'academy.html',
  '/about': 'about.html',
  '/contact': 'contact.html',
  '/admin': 'admin.html',
};

async function startServer(): Promise<void> {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }

      const mappedFile = CLEAN_HTML_ROUTES[req.path];
      const requestedHtml = mappedFile
        ? mappedFile
        : req.path.endsWith('.html')
          ? req.path.replace(/^\/+/, '')
          : null;

      if (!requestedHtml) {
        next();
        return;
      }

      const filePath = path.resolve(process.cwd(), requestedHtml);
      if (!filePath.startsWith(process.cwd() + path.sep) || !fs.existsSync(filePath)) {
        next();
        return;
      }

      try {
        const rawHtml = fs.readFileSync(filePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    for (const [routePath, htmlFile] of Object.entries(CLEAN_HTML_ROUTES)) {
      app.get(routePath, (_req: Request, res: Response) => {
        res.sendFile(path.resolve(distDir, htmlFile));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dimple Makeover server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
