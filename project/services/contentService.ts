import api from './api';

export type ContentStatus = 'draft' | 'published' | 'archived';

export interface SeoCheck {
  id: string;
  label: string;
  pass: boolean;
  weight: number;
  advice: string;
}

export interface SeoAnalysis {
  score: number;
  word_count: number;
  read_time: number;
  h2_count: number;
  checks: SeoCheck[];
}

export interface ContentPost {
  id: number | string;
  title: string;
  slug: string;
  excerpt: string;
  content_markdown: string;
  category: string;
  tags: string[];
  status: ContentStatus;
  seo_title: string;
  meta_description: string;
  focus_keyword: string;
  canonical_url: string;
  og_title: string;
  og_description: string;
  og_image_url: string;
  og_image_alt: string;
  robots_index: boolean;
  robots_follow: boolean;
  schema_type: 'Article' | 'BlogPosting';
  seo_score: number;
  suggested_internal_links: string[];
  ai_fact_check_notes: string[];
  word_count: number;
  read_time: number;
  ai_generated: boolean;
  author_id?: number | null;
  author_name?: string | null;
  published_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ContentRedirect {
  from_slug: string;
  to_slug: string;
  status_code: number;
  is_active: boolean;
  hit_count: number;
  created_at: string;
}

export const contentService = {
  getOverview: () => api.get('/admin/content/overview'),
  getAdminPosts: (params: { q?: string; status?: string; page?: number; limit?: number } = {}) =>
    api.get('/admin/content/posts', { params }),
  getAdminPost: (id: number | string) => api.get(`/admin/content/posts/${id}`),
  createPost: (data: Partial<ContentPost>) => api.post('/admin/content/posts', data),
  updatePost: (id: number | string, data: Partial<ContentPost> & { change_note?: string }) =>
    api.put(`/admin/content/posts/${id}`, data),
  archivePost: (id: number | string) => api.delete(`/admin/content/posts/${id}`),
  analyzeSeo: (data: Partial<ContentPost>, signal?: AbortSignal) => api.post('/admin/content/seo/analyze', data, { signal }),
  generateDraft: (data: {
    topic: string;
    focus_keyword: string;
    secondary_keywords?: string[];
    audience?: string;
    search_intent?: string;
    tone?: string;
    category?: string;
    target_words?: number;
    source_notes?: string;
    call_to_action?: string;
  }) => api.post('/admin/content/generate', data),
  getRevisions: (id: number | string) => api.get(`/admin/content/posts/${id}/revisions`),
  restoreRevision: (id: number | string, revisionId: number | string) =>
    api.post(`/admin/content/posts/${id}/revisions/${revisionId}/restore`),
  getRedirects: () => api.get('/admin/content/redirects'),
  createRedirect: (data: { from_slug: string; to_slug: string }) => api.post('/admin/content/redirects', data),
  deleteRedirect: (slug: string) => api.delete(`/admin/content/redirects/${encodeURIComponent(slug)}`),

  getPublicPosts: (params: { q?: string; category?: string; page?: number; limit?: number } = {}, signal?: AbortSignal) =>
    api.get('/content/posts', { params, signal }),
  getPublicCategories: (signal?: AbortSignal) => api.get('/content/categories', { signal }),
  getPublicPost: (slug: string, signal?: AbortSignal) =>
    api.get(`/content/posts/${encodeURIComponent(slug)}`, { signal, headers: { 'X-Azmoonik-Client': 'spa' } }),
};
