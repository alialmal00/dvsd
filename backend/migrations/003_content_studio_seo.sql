-- آزمونیک: CMS اختصاصی وبلاگ، کنترل‌های SEO، تاریخچه و ریدایرکت اسلاگ
CREATE TABLE IF NOT EXISTS content_posts (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(240) NOT NULL,
  slug VARCHAR(240) NOT NULL UNIQUE,
  excerpt TEXT NOT NULL DEFAULT '',
  content_markdown TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  category VARCHAR(80) NOT NULL DEFAULT 'آموزش',
  tags TEXT[] NOT NULL DEFAULT '{}',
  status VARCHAR(16) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  seo_title VARCHAR(70) NOT NULL DEFAULT '',
  meta_description VARCHAR(200) NOT NULL DEFAULT '',
  focus_keyword VARCHAR(120) NOT NULL DEFAULT '',
  canonical_url TEXT NOT NULL DEFAULT '',
  og_title VARCHAR(90) NOT NULL DEFAULT '',
  og_description VARCHAR(200) NOT NULL DEFAULT '',
  og_image_url TEXT NOT NULL DEFAULT '',
  og_image_alt VARCHAR(240) NOT NULL DEFAULT '',
  robots_index BOOLEAN NOT NULL DEFAULT TRUE,
  robots_follow BOOLEAN NOT NULL DEFAULT TRUE,
  schema_type VARCHAR(24) NOT NULL DEFAULT 'BlogPosting'
    CHECK (schema_type IN ('Article', 'BlogPosting')),
  seo_score SMALLINT NOT NULL DEFAULT 0 CHECK (seo_score BETWEEN 0 AND 100),
  suggested_internal_links TEXT[] NOT NULL DEFAULT '{}',
  ai_fact_check_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  word_count INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  read_time SMALLINT NOT NULL DEFAULT 1 CHECK (read_time >= 1),
  ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (slug <> ''),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);
ALTER TABLE content_posts ADD COLUMN IF NOT EXISTS suggested_internal_links TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE content_posts ADD COLUMN IF NOT EXISTS ai_fact_check_notes JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_content_posts_status_published
  ON content_posts(status, published_at DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_content_posts_category_published
  ON content_posts(category, published_at DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_content_posts_updated
  ON content_posts(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_posts_search
  ON content_posts USING GIN (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(excerpt, '') || ' ' || coalesce(focus_keyword, '') || ' ' || coalesce(content_markdown, ''))
  );

-- Preserve the six teaser cards that previously lived in BlogPage as editable drafts.
-- They were only excerpts (not complete articles), so keep them unpublished until an editor fills and reviews the body.
INSERT INTO content_posts (
  title, slug, excerpt, content_markdown, category, tags, status,
  seo_title, meta_description, canonical_url, og_title, og_description,
  robots_index, robots_follow, schema_type, seo_score, word_count, read_time,
  ai_fact_check_notes, ai_generated
) VALUES
  ('چگونه با هوش مصنوعی یادگیری را متحول کنیم؟', 'چگونه-با-هوش-مصنوعی-یادگیری-را-متحول-کنیم', 'هوش مصنوعی در حال تغییر روش یادگیری است. در این مقاله به بررسی تأثیر AI بر آموزش می‌پردازیم.', '', 'هوش مصنوعی', ARRAY['هوش مصنوعی','یادگیری','فناوری'], 'draft', 'چگونه با هوش مصنوعی یادگیری را متحول کنیم؟', 'هوش مصنوعی در حال تغییر روش یادگیری است. در این مقاله به بررسی تأثیر AI بر آموزش می‌پردازیم.', 'https://azmoonik.ir/blog/چگونه-با-هوش-مصنوعی-یادگیری-را-متحول-کنیم', 'چگونه با هوش مصنوعی یادگیری را متحول کنیم؟', 'هوش مصنوعی در حال تغییر روش یادگیری است. در این مقاله به بررسی تأثیر AI بر آموزش می‌پردازیم.', FALSE, FALSE, 'BlogPosting', 0, 0, 5, jsonb_build_array('واردشده از کارت قدیمی وبلاگ؛ نویسنده قدیمی: علی آلمال؛ تاریخ نمایش قدیمی: ۱۴۰۴/۰۱/۱۵؛ زمان مطالعه قدیمی: ۵ دقیقه. متن کامل در صفحه قدیمی موجود نبود؛ پیش از انتشار، مقاله را تکمیل و راستی‌آزمایی کنید.'), FALSE),
  ('۱۰ تکنیک طلایی برای مطالعه مؤثر', '۱۰-تکنیک-طلایی-برای-مطالعه-مؤثر', 'روش‌های علمی مطالعه که به شما کمک می‌کنند در کمترین زمان بیشترین بازدهی را داشته باشید.', '', 'مطالعه', ARRAY['مطالعه','یادگیری','تمرکز'], 'draft', '۱۰ تکنیک طلایی برای مطالعه مؤثر', 'روش‌های علمی مطالعه که به شما کمک می‌کنند در کمترین زمان بیشترین بازدهی را داشته باشید.', 'https://azmoonik.ir/blog/۱۰-تکنیک-طلایی-برای-مطالعه-مؤثر', '۱۰ تکنیک طلایی برای مطالعه مؤثر', 'روش‌های علمی مطالعه که به شما کمک می‌کنند در کمترین زمان بیشترین بازدهی را داشته باشید.', FALSE, FALSE, 'BlogPosting', 0, 0, 7, jsonb_build_array('واردشده از کارت قدیمی وبلاگ؛ نویسنده قدیمی: علی آلمال؛ تاریخ نمایش قدیمی: ۱۴۰۴/۰۱/۱۲؛ زمان مطالعه قدیمی: ۷ دقیقه. متن کامل در صفحه قدیمی موجود نبود؛ پیش از انتشار، مقاله را تکمیل و راستی‌آزمایی کنید.'), FALSE),
  ('نقش آزمون‌های هوشمند در ارزیابی تحصیلی', 'نقش-آزمون-های-هوشمند-در-ارزیابی-تحصیلی', 'چگونه آزمون‌های هوشمند می‌توانند نقاط قوت و ضعف دانش‌آموزان را دقیق‌تر شناسایی کنند.', '', 'آزمون', ARRAY['آزمون','ارزیابی','هوش مصنوعی'], 'draft', 'نقش آزمون‌های هوشمند در ارزیابی تحصیلی', 'چگونه آزمون‌های هوشمند می‌توانند نقاط قوت و ضعف دانش‌آموزان را دقیق‌تر شناسایی کنند.', 'https://azmoonik.ir/blog/نقش-آزمون-های-هوشمند-در-ارزیابی-تحصیلی', 'نقش آزمون‌های هوشمند در ارزیابی تحصیلی', 'چگونه آزمون‌های هوشمند می‌توانند نقاط قوت و ضعف دانش‌آموزان را دقیق‌تر شناسایی کنند.', FALSE, FALSE, 'BlogPosting', 0, 0, 6, jsonb_build_array('واردشده از کارت قدیمی وبلاگ؛ نویسنده قدیمی: علی آلمال؛ تاریخ نمایش قدیمی: ۱۴۰۴/۰۱/۱۰؛ زمان مطالعه قدیمی: ۶ دقیقه. متن کامل در صفحه قدیمی موجود نبود؛ پیش از انتشار، مقاله را تکمیل و راستی‌آزمایی کنید.'), FALSE),
  ('مدیریت زمان در دوران امتحانات', 'مدیریت-زمان-در-دوران-امتحانات', 'چگونه با برنامه‌ریزی صحیح، استرس امتحانات را کاهش دهید و بهترین نتیجه را بگیرید.', '', 'برنامه‌ریزی', ARRAY['مدیریت زمان','امتحان','استرس'], 'draft', 'مدیریت زمان در دوران امتحانات', 'چگونه با برنامه‌ریزی صحیح، استرس امتحانات را کاهش دهید و بهترین نتیجه را بگیرید.', 'https://azmoonik.ir/blog/مدیریت-زمان-در-دوران-امتحانات', 'مدیریت زمان در دوران امتحانات', 'چگونه با برنامه‌ریزی صحیح، استرس امتحانات را کاهش دهید و بهترین نتیجه را بگیرید.', FALSE, FALSE, 'BlogPosting', 0, 0, 4, jsonb_build_array('واردشده از کارت قدیمی وبلاگ؛ نویسنده قدیمی: علی آلمال؛ تاریخ نمایش قدیمی: ۱۴۰۴/۰۱/۰۸؛ زمان مطالعه قدیمی: ۴ دقیقه. متن کامل در صفحه قدیمی موجود نبود؛ پیش از انتشار، مقاله را تکمیل و راستی‌آزمایی کنید.'), FALSE),
  ('آینده آموزش با واقعیت مجازی و افزوده', 'آینده-آموزش-با-واقعیت-مجازی-و-افزوده', 'واقعیت مجازی و افزوده چگونه کلاس‌های درس را متحول می‌کنند و تجربه یادگیری را بهبود می‌بخشند.', '', 'فناوری', ARRAY['واقعیت مجازی','واقعیت افزوده','آموزش'], 'draft', 'آینده آموزش با واقعیت مجازی و افزوده', 'واقعیت مجازی و افزوده چگونه کلاس‌های درس را متحول می‌کنند و تجربه یادگیری را بهبود می‌بخشند.', 'https://azmoonik.ir/blog/آینده-آموزش-با-واقعیت-مجازی-و-افزوده', 'آینده آموزش با واقعیت مجازی و افزوده', 'واقعیت مجازی و افزوده چگونه کلاس‌های درس را متحول می‌کنند و تجربه یادگیری را بهبود می‌بخشند.', FALSE, FALSE, 'BlogPosting', 0, 0, 8, jsonb_build_array('واردشده از کارت قدیمی وبلاگ؛ نویسنده قدیمی: علی آلمال؛ تاریخ نمایش قدیمی: ۱۴۰۴/۰۱/۰۵؛ زمان مطالعه قدیمی: ۸ دقیقه. متن کامل در صفحه قدیمی موجود نبود؛ پیش از انتشار، مقاله را تکمیل و راستی‌آزمایی کنید.'), FALSE),
  ('چگونه انگیزه مطالعه را در خود تقویت کنیم؟', 'چگونه-انگیزه-مطالعه-را-در-خود-تقویت-کنیم', 'راه‌کارهای عملی برای افزایش انگیزه و لذت بردن از فرآیند یادگیری و مطالعه.', '', 'انگیزه', ARRAY['انگیزه','مطالعه','یادگیری'], 'draft', 'چگونه انگیزه مطالعه را در خود تقویت کنیم؟', 'راه‌کارهای عملی برای افزایش انگیزه و لذت بردن از فرآیند یادگیری و مطالعه.', 'https://azmoonik.ir/blog/چگونه-انگیزه-مطالعه-را-در-خود-تقویت-کنیم', 'چگونه انگیزه مطالعه را در خود تقویت کنیم؟', 'راه‌کارهای عملی برای افزایش انگیزه و لذت بردن از فرآیند یادگیری و مطالعه.', FALSE, FALSE, 'BlogPosting', 0, 0, 5, jsonb_build_array('واردشده از کارت قدیمی وبلاگ؛ نویسنده قدیمی: علی آلمال؛ تاریخ نمایش قدیمی: ۱۴۰۴/۰۱/۰۳؛ زمان مطالعه قدیمی: ۵ دقیقه. متن کامل در صفحه قدیمی موجود نبود؛ پیش از انتشار، مقاله را تکمیل و راستی‌آزمایی کنید.'), FALSE)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS content_post_revisions (
  id BIGSERIAL PRIMARY KEY,
  post_id BIGINT NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
  editor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  snapshot JSONB NOT NULL,
  change_note VARCHAR(240) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_content_revisions_post_created
  ON content_post_revisions(post_id, created_at DESC);

-- اسلاگ قدیمی به‌صورت خودکار 301 می‌شود تا لینک‌های قبلی از دست نروند.
CREATE TABLE IF NOT EXISTS content_redirects (
  from_slug VARCHAR(240) PRIMARY KEY,
  to_slug VARCHAR(240) NOT NULL,
  status_code SMALLINT NOT NULL DEFAULT 301 CHECK (status_code IN (301, 302)),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  hit_count BIGINT NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (from_slug <> to_slug)
);
CREATE INDEX IF NOT EXISTS idx_content_redirects_target ON content_redirects(to_slug) WHERE is_active = TRUE;

-- سقف تولید محتوای AI روزانه برای اکانت‌های ادمین؛ متن prompt در جدول لاگ ذخیره نمی‌شود.
CREATE TABLE IF NOT EXISTS content_ai_usage (
  admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL,
  requests_used INTEGER NOT NULL DEFAULT 0 CHECK (requests_used >= 0),
  input_chars_used INTEGER NOT NULL DEFAULT 0 CHECK (input_chars_used >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (admin_id, usage_date)
);
