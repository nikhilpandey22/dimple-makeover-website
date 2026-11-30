import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.resolve(DATA_DIR, 'dimple.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS admin_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price REAL,
    discount_price REAL,
    is_starting_price INTEGER NOT NULL DEFAULT 0,
    price_note TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    is_visible INTEGER NOT NULL DEFAULT 1,
    is_featured INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    duration TEXT NOT NULL DEFAULT '',
    fee REAL,
    original_fee REAL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    read_more_url TEXT NOT NULL DEFAULT '',
    whatsapp_text TEXT NOT NULL DEFAULT '',
    is_published INTEGER NOT NULL DEFAULT 1,
    is_featured INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gallery_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    section TEXT NOT NULL DEFAULT 'gallery',
    image_url TEXT NOT NULL,
    is_published INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS testimonials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_name TEXT NOT NULL,
    role_label TEXT NOT NULL DEFAULT 'Client',
    rating INTEGER NOT NULL DEFAULT 5,
    quote TEXT NOT NULL,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    appointment_date TEXT NOT NULL,
    appointment_time TEXT NOT NULL,
    service_type TEXT NOT NULL,
    special_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    storage_provider TEXT NOT NULL,
    url TEXT NOT NULL,
    data_blob BLOB,
    created_at TEXT NOT NULL
  );
`);

function nowIso(): string {
  return new Date().toISOString();
}

export function seedInitialDataIfEmpty(): void {
  const now = nowIso();

  const settingsCount = (db.prepare('SELECT COUNT(*) as cnt FROM site_settings').get() as { cnt: number }).cnt;
  if (settingsCount === 0) {
    const defaultSettings: Record<string, string> = {
      business_name: 'Dimple Makeover',
      full_business_name: 'Dimple Makeover Beauty Parlour',
      city: 'Sonipat, Haryana',
      address: 'Govind Nagar, Gali No. 1, Near Aman Sweets, Sonipat, Haryana',
      opening_hours: '10:00 AM - 6:00 PM Daily',
      booking_phone: '7015535959',
      contact_phone: '72064122668',
      academy_phone: '9717524960',
      email: '22nikhilpandey@gmail.com',
      instagram_url: 'https://www.instagram.com/dimple_makeover1/',
      instagram_handle: '@dimple_makeover1',
      hero_kicker: 'Sonipat, Haryana · ISO Certified Studio · 10+ Years Experience',
      hero_title: 'Transform Your Beauty with Timeless Artistry',
      hero_subtitle:
        'Professional bridal makeovers, party looks, restorative facials, and tailored hair care delivered with 10+ years of expertise in Sonipat.',
      about_heading: '10+ Years of Professional Experience',
      about_description:
        'Dimple Makeover Beauty Parlour has been transforming beauty dreams into reality for over a decade. With expert stylists trained in the latest international techniques, we deliver flawless results for bridal, party, and everyday glamour.',
      stat_years: '10+',
      stat_clients: '5000+',
      stat_bridal: '1000+',
      iso_label: 'ISO Certified · International Quality Standards',
      academy_welcome:
        'Join our beauty training programs and build your career as a professional makeup artist, hairstylist, or beauty expert. Learn from industry experts with 10+ years experience.',
    };

    const insertSetting = db.prepare(
      'INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)'
    );
    for (const [key, value] of Object.entries(defaultSettings)) {
      insertSetting.run(key, value, now);
    }
  }

  const servicesCount = (db.prepare('SELECT COUNT(*) as cnt FROM services').get() as { cnt: number }).cnt;
  if (servicesCount === 0) {
    const seedServices: Array<{
      name: string;
      category: string;
      description: string;
      price: number | null;
      discount_price?: number | null;
      is_starting_price?: number;
      price_note?: string;
      image_url?: string;
      is_featured?: number;
    }> = [
      {
        name: 'Bridal Makeup Platinum',
        category: 'Bridal Makeup',
        description:
          'By Senior Makeup Artists. Includes Airbrush Bridal Makeup, Celebrity Bridal Makeup, Signature Bridal Makeup, and Glass Look Bridal Makeup.',
        price: 5000,
        price_note: 'By Senior Makeup Artists',
        image_url: '/src/assets/images/service_bridal_glam_1796044958857.jpg',
        is_featured: 1,
      },
      {
        name: 'Bridal Makeup Gold',
        category: 'Bridal Makeup',
        description:
          'By Experts. Includes Airbrush, Celebrity, Signature, and Glass Look bridal artistry tailored to your ceremony.',
        price: 4000,
        price_note: 'By Experts',
        image_url: '/src/assets/images/service_bridal_glam_1796044958857.jpg',
        is_featured: 0,
      },
      {
        name: 'Bridal Makeup Silver',
        category: 'Bridal Makeup',
        description:
          'Professional bridal makeup package with Airbrush, Celebrity, Signature, and Glass Look options.',
        price: 3000,
        price_note: 'Professional Makeup',
        image_url: '/src/assets/images/service_bridal_glam_1796044958857.jpg',
        is_featured: 0,
      },
      {
        name: 'Party Makeup',
        category: 'Party Makeup',
        description: 'Glamorous evening and occasion looks designed to stay fresh and camera-ready.',
        price: 1500,
        price_note: 'Occasion Styling',
        image_url: '/src/assets/images/hero_bridal_editorial_1796044958678.jpg',
        is_featured: 1,
      },
      {
        name: 'Premium Facial',
        category: 'Facial',
        description: 'O3+, Lotus, and Hydra facials for deep hydration and lasting luminosity.',
        price: 800,
        is_starting_price: 1,
        price_note: 'O3+, Lotus & Hydra options',
        image_url: '/src/assets/images/service_skincare_facial_1796044958923.jpg',
        is_featured: 1,
      },
      {
        name: 'Hair Spa',
        category: 'Hair Styling',
        description: 'Advanced hair spa and cutting for smooth, nourished, healthy hair.',
        price: 1000,
        price_note: 'Hair Spa & Nourishment',
        image_url: '/src/assets/images/service_hair_atelier_1796044959835.jpg',
        is_featured: 1,
      },
      {
        name: 'Full Body Waxing',
        category: 'Other Beauty Services',
        description: 'Gentle full body waxing available with Regular, Rica, or Milk wax formulas.',
        price: 1200,
        is_starting_price: 1,
        price_note: 'Regular / Rica / Milk',
      },
      // Genuine services from services.html without hardcoded prices (display "Contact for Price" until set by Admin)
      { name: 'Oxy Bleach', category: 'Skin Care', description: 'Face Bleach treatment for gentle brightening.', price: null },
      { name: 'Protein Bleach', category: 'Skin Care', description: 'Nourishing protein face bleach.', price: null },
      { name: 'Fruit Face Bleach', category: 'Skin Care', description: 'Mild fruit-infused face bleach.', price: null },
      { name: 'Boot Bleach', category: 'Skin Care', description: 'Face bleach treatment.', price: null },
      { name: 'Mango Bleach', category: 'Skin Care', description: 'Refreshing mango face bleach.', price: null },
      { name: 'Lotus Clean Up', category: 'Skin Care', description: 'Purifying Lotus skin clean-up.', price: null },
      { name: 'O3+ Clean Up', category: 'Skin Care', description: 'Brightening O3+ clean-up.', price: null },

      { name: 'Lotus Facial', category: 'Facial', description: 'Classic Lotus radiant facial.', price: null },
      { name: 'Pearl Facial', category: 'Facial', description: 'Illuminating pearl facial.', price: null },
      { name: 'O3+ Facial', category: 'Facial', description: 'Signature O3+ brightening facial.', price: null },
      { name: 'Vitamin C Aroma Facial', category: 'Facial', description: 'Antioxidant Vitamin C aroma therapy facial.', price: null },
      { name: 'Kanpike Facial', category: 'Facial', description: 'Restorative Kanpike facial treatment.', price: null },
      { name: 'Hydra Facial', category: 'Facial', description: 'Deep-cleansing Hydra facial ritual.', price: null },

      { name: 'Regular Hair Wash', category: 'Hair Styling', description: 'Cleansing salon hair wash.', price: null },
      { name: 'Sulphate Free Hair Wash', category: 'Hair Styling', description: 'Gentle sulphate-free wash for treated hair.', price: null },
      { name: 'Mustard Hair Oiling', category: 'Hair Styling', description: 'Traditional nourishing mustard oil massage.', price: null },
      { name: 'Coconut Hair Oiling', category: 'Hair Styling', description: 'Hydrating coconut oil head massage.', price: null },
      { name: 'Olive Hair Oiling', category: 'Hair Styling', description: 'Conditioning olive oil scalp care.', price: null },
      { name: 'Navratan Hair Oiling', category: 'Hair Styling', description: 'Cooling herbal Navratan oil massage.', price: null },

      { name: 'Full Arms Wax (Regular)', category: 'Other Beauty Services', description: 'Regular wax — Full Arms.', price: null },
      { name: 'Full Legs Wax (Regular)', category: 'Other Beauty Services', description: 'Regular wax — Full Legs.', price: null },
      { name: 'Front Wax (Regular)', category: 'Other Beauty Services', description: 'Regular wax — Front.', price: null },
      { name: 'Full Arms Wax (Rica)', category: 'Other Beauty Services', description: 'Rica wax — Full Arms.', price: null },
      { name: 'Full Legs Wax (Rica)', category: 'Other Beauty Services', description: 'Rica wax — Full Legs.', price: null },
      { name: 'Full Body Wax (Rica)', category: 'Other Beauty Services', description: 'Rica wax — Full Body.', price: null },
      { name: 'Front Wax (Rica)', category: 'Other Beauty Services', description: 'Rica wax — Front.', price: null },
      { name: 'Full Arms Wax (Milk)', category: 'Other Beauty Services', description: 'Milk wax — Full Arms.', price: null },
      { name: 'Full Legs Wax (Milk)', category: 'Other Beauty Services', description: 'Milk wax — Full Legs.', price: null },
      { name: 'Full Body Wax (Milk)', category: 'Other Beauty Services', description: 'Milk wax — Full Body.', price: null },
      { name: 'Front Wax (Milk)', category: 'Other Beauty Services', description: 'Milk wax — Front.', price: null },
    ];

    const insertSvc = db.prepare(`
      INSERT INTO services (
        name, category, description, price, discount_price, is_starting_price,
        price_note, image_url, is_visible, is_featured, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `);

    seedServices.forEach((s, idx) => {
      insertSvc.run(
        s.name,
        s.category,
        s.description,
        s.price,
        s.discount_price ?? null,
        s.is_starting_price ?? 0,
        s.price_note ?? '',
        s.image_url ?? '',
        s.is_featured ?? 0,
        idx + 1,
        now,
        now
      );
    });
  }

  const coursesCount = (db.prepare('SELECT COUNT(*) as cnt FROM courses').get() as { cnt: number }).cnt;
  if (coursesCount === 0) {
    const seedCourses = [
      {
        title: 'Pro Course (Makeup + Hair)',
        category: 'Diploma & Pro',
        duration: '2 Months',
        fee: 100000,
        original_fee: 160000,
        description: 'Complete bridal, party, and advanced hairstyling professional training program.',
        image_url: '/src/assets/images/academy_makeup_studio_1796044960492.jpg',
        read_more_url: 'https://www.yashikamakeovers.in/pro-course',
        whatsapp_text: 'Hi! I want to enroll in Pro Course (Makeup + Hair)',
        is_featured: 1,
      },
      {
        title: 'Makeup Course (Basic to Advance)',
        category: 'Makeup',
        duration: '1 Month',
        fee: 60000,
        original_fee: null,
        description: 'Comprehensive makeup artistry curriculum covering skin prep through bridal looks.',
        image_url: '/src/assets/images/service_bridal_glam_1796044958857.jpg',
        read_more_url: 'https://www.yashikamakeovers.in/makeup-course',
        whatsapp_text: 'Hi! Makeup Course (Basic to Advance) enrollment',
        is_featured: 0,
      },
      {
        title: 'Self Makeup Course',
        category: 'Makeup',
        duration: '7 Days',
        fee: 20000,
        original_fee: null,
        description: 'Hands-on personal grooming and everyday-to-occasion self makeup techniques.',
        image_url: '',
        read_more_url: 'https://www.yashikamakeovers.in/self-course',
        whatsapp_text: 'Hi! Self Makeup Course enrollment',
        is_featured: 0,
      },
      {
        title: 'Advance Makeup Course',
        category: 'Makeup',
        duration: '15 Days',
        fee: 30000,
        original_fee: null,
        description: 'Refined editorial, glass-skin, and high-definition bridal artistry techniques.',
        image_url: '',
        read_more_url: 'https://www.yashikamakeovers.in/advance-makeup-course',
        whatsapp_text: 'Hi! Advance Makeup Course enrollment',
        is_featured: 0,
      },
      {
        title: 'Complete Diploma',
        category: 'Diploma & Pro',
        duration: 'Full Program',
        fee: 250000,
        original_fee: null,
        description: 'All-inclusive beauty academy diploma covering makeup, hair, skin, and studio readiness.',
        image_url: '/src/assets/images/academy_makeup_studio_1796044960492.jpg',
        read_more_url: '',
        whatsapp_text: 'Hi! Complete Diploma Course enrollment',
        is_featured: 1,
      },
      {
        title: 'Airbrush Makeup Classes',
        category: 'Makeup',
        duration: '5 Days',
        fee: 25000,
        original_fee: null,
        description: 'Focused training on airbrush compressor control, blending, and long-wear bridal finishes.',
        image_url: '',
        read_more_url: '',
        whatsapp_text: 'Hi! Airbrush Makeup Classes enrollment',
        is_featured: 0,
      },
      {
        title: 'Hair Course (Basic)',
        category: 'Hair & Nails',
        duration: '',
        fee: 20000,
        original_fee: null,
        description: 'Essential blow-drying, thermal styling, and everyday salon hair foundations.',
        image_url: '',
        read_more_url: 'https://www.yashikamakeovers.in/hair-course',
        whatsapp_text: 'Hi! Hair Course (Basic) enrollment',
        is_featured: 0,
      },
      {
        title: 'Hair Course (Basic to Advance)',
        category: 'Hair & Nails',
        duration: '',
        fee: 40000,
        original_fee: null,
        description: 'Complete hairstyling track including textured bridal buns, braiding, and wave sculpting.',
        image_url: '/src/assets/images/service_hair_atelier_1796044959835.jpg',
        read_more_url: 'https://www.yashikamakeovers.in/advance-hair-course',
        whatsapp_text: 'Hi! Advance Hair Course enrollment',
        is_featured: 0,
      },
      {
        title: 'Nail Course with Vanity',
        category: 'Hair & Nails',
        duration: '',
        fee: 35000,
        original_fee: null,
        description: 'Professional nail extensions and nail art training including a starter vanity kit.',
        image_url: '',
        read_more_url: '',
        whatsapp_text: 'Hi! Nail Course enrollment',
        is_featured: 0,
      },
      {
        title: 'Draping Course',
        category: 'Hair & Nails',
        duration: '7 Days',
        fee: 10000,
        original_fee: null,
        description: 'Saree, lehenga, and bridal dupatta pinning and pleating mastery.',
        image_url: '',
        read_more_url: '',
        whatsapp_text: 'Hi! Draping Course enrollment',
        is_featured: 0,
      },
    ];

    const insertCourse = db.prepare(`
      INSERT INTO courses (
        title, category, duration, fee, original_fee, description,
        image_url, read_more_url, whatsapp_text, is_published, is_featured, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `);

    seedCourses.forEach((c, idx) => {
      insertCourse.run(
        c.title,
        c.category,
        c.duration,
        c.fee,
        c.original_fee,
        c.description,
        c.image_url,
        c.read_more_url,
        c.whatsapp_text,
        c.is_featured,
        idx + 1,
        now,
        now
      );
    });
  }

  const galleryCount = (db.prepare('SELECT COUNT(*) as cnt FROM gallery_items').get() as { cnt: number }).cnt;
  if (galleryCount === 0) {
    const seedGallery = [
      {
        title: 'Signature Ivory Bridal',
        description: 'Luminous glass-skin finish with warm champagne shimmer and soft rose lip.',
        category: 'Bridal Makeup',
        section: 'gallery',
        image_url: '/src/assets/images/hero_bridal_editorial_1796044958678.jpg',
      },
      {
        title: 'Champagne Eye Glam',
        description: 'Precision soft-glam eye contouring for bridal and engagement celebrations.',
        category: 'Engagement Makeup',
        section: 'gallery',
        image_url: '/src/assets/images/service_bridal_glam_1796044958857.jpg',
      },
      {
        title: 'Sculpted Floral Chignon',
        description: 'Braided crown and soft textured bun accented with floral gold pins.',
        category: 'Hair Styling',
        section: 'gallery',
        image_url: '/src/assets/images/service_hair_atelier_1796044959835.jpg',
      },
      {
        title: 'Hydra Glow Facial Ritual',
        description: 'Deep hydration and brightening prep for brides and luminous daily skin.',
        category: 'Facial and Skincare',
        section: 'gallery',
        image_url: '/src/assets/images/service_skincare_facial_1796044958923.jpg',
      },
      {
        title: 'Studio & Academy Vanity',
        description: 'Curated airbrush tools, brushes, and palettes inside our Sonipat academy.',
        category: 'Academy Training',
        section: 'training',
        image_url: '/src/assets/images/academy_makeup_studio_1796044960492.jpg',
      },
    ];

    const insertGallery = db.prepare(`
      INSERT INTO gallery_items (
        title, description, category, section, image_url, is_published, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);

    seedGallery.forEach((g, idx) => {
      insertGallery.run(g.title, g.description, g.category, g.section, g.image_url, idx + 1, now, now);
    });
  }

  const testimonialsCount = (db.prepare('SELECT COUNT(*) as cnt FROM testimonials').get() as { cnt: number }).cnt;
  if (testimonialsCount === 0) {
    const seedTestimonials = [
      {
        client_name: 'Yashika Kaushik',
        role_label: 'Bridal Client',
        rating: 5,
        quote: 'Absolutely stunning bridal makeup! Dimple Makeover made my wedding day perfect. Highly recommend!',
      },
      {
        client_name: 'Aarti Patel',
        role_label: 'Skincare Client',
        rating: 5,
        quote: 'Best facial treatment in Sonipat! My skin glows like never before. Professional team!',
      },
      {
        client_name: 'Jyoti Sharma',
        role_label: 'Party Makeup Client',
        rating: 5,
        quote: 'Party makeup was flawless! On time service and amazing results. Will visit again.',
      },
    ];

    const insertTest = db.prepare(`
      INSERT INTO testimonials (client_name, role_label, rating, quote, is_published, created_at, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `);

    for (const t of seedTestimonials) {
      insertTest.run(t.client_name, t.role_label, t.rating, t.quote, now, now);
    }
  }
}

export function getAllSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}
