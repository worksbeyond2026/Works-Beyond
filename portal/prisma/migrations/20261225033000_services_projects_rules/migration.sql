-- Phase 2 rules the schema language cannot express, plus the service catalogue seed.

ALTER TABLE service_packages ADD CONSTRAINT service_packages_price_nonneg CHECK (price_minor IS NULL OR price_minor >= 0);
ALTER TABLE service_packages ADD CONSTRAINT service_packages_timeline_pos CHECK (timeline_days IS NULL OR timeline_days > 0);
ALTER TABLE service_packages ADD CONSTRAINT service_packages_currency CHECK (currency ~ '^[A-Z]{3}$');
ALTER TABLE projects ADD CONSTRAINT projects_budget_nonneg CHECK (budget_minor IS NULL OR budget_minor >= 0);
ALTER TABLE projects ADD CONSTRAINT projects_dates_order CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date);
ALTER TABLE projects ADD CONSTRAINT projects_version_pos CHECK (version >= 1);
ALTER TABLE projects ADD CONSTRAINT projects_currency CHECK (currency ~ '^[A-Z]{3}$');

-- The eight services published on worksbeyond.com (same slugs). No packages or prices: the admin adds those.
INSERT INTO services (id, slug, name, sort_order, updated_at) VALUES
  ('svc_branding', 'branding', 'Brand identity', 1, now()),
  ('svc_ui_ux_design', 'ui-ux-design', 'UI / UX design', 2, now()),
  ('svc_websites', 'websites', 'Websites', 3, now()),
  ('svc_mobile_apps', 'mobile-apps', 'Mobile apps', 4, now()),
  ('svc_software', 'software', 'Custom software', 5, now()),
  ('svc_ai_automation', 'ai-automation', 'AI automation', 6, now()),
  ('svc_video_editing', 'video-editing', 'Video & motion', 7, now()),
  ('svc_digital_marketing', 'digital-marketing', 'Digital marketing', 8, now())
ON CONFLICT (slug) DO NOTHING;
