// services/entitlements.ts
import api from './api';

export type FeatureKind = 'metered' | 'cap' | 'flag';

export interface FeatureEntitlement {
    key: string;
    kind: FeatureKind;
    label: string;
    unit: string | null;
    is_enabled: boolean;
    limit: number | null;
    used: number | null;
    remaining: number | null;
    reset_period: 'monthly' | 'none';
}

export interface EntitlementsPayload {
    plan: {
        id: number | null;
        name: string;
        panel_type?: string;
        is_free: boolean;
        price_1m?: number;
        price_3m?: number;
        price_9m?: number;
        description?: string | null;
    } | null;
    subscription: {
        id: number;
        plan_id: number;
        plan_name: string;
        duration: string;
        start_date: string;
        end_date: string;
        status: string;
    } | null;
    usage: {
        exams_used: number;
        questions_used: number;
        advisor_used: number;
        classes_used: number;
        [key: string]: number;
    };
    features: Record<string, FeatureEntitlement>;
    unlimited?: boolean;
    requires_subscription?: boolean;
    renewal_notice?: { show?: boolean; message?: string };
}

function featureFromLimit(key: string, label: string, unit: string, limit: number | null, used: number | null): FeatureEntitlement {
    const remaining = limit == null || used == null ? null : Math.max(0, limit - used);
    return {
        key,
        kind: used == null ? 'cap' : 'metered',
        label,
        unit,
        is_enabled: true,
        limit,
        used,
        remaining,
        reset_period: used == null ? 'none' : 'monthly',
    };
}

function fromLegacyLimits(legacy: any, extra?: any): EntitlementsPayload {
    const plan = extra?.plan || legacy?.plan || null;
    const usage = {
        exams_used: 0,
        questions_used: 0,
        advisor_used: 0,
        classes_used: 0,
        class_exams_taken: 0,
        class_questions_answered: 0,
        personal_exams_completed: 0,
        personal_questions_answered: 0,
        ...(legacy?.usage || extra?.usage || {}),
    };
    const noPlan = Boolean(legacy?.requires_subscription) || !plan || plan?.name === 'بدون اشتراک';
    const lim = (k: string, fallback: any = null) => {
        if (noPlan) return 0;
        const v = plan?.[k];
        return v === undefined || v === null ? fallback : Number(v);
    };
    const features: Record<string, FeatureEntitlement> = {
        exam_generation: featureFromLimit('exam_generation', 'ساخت آزمون', 'آزمون', lim('max_exams_month'), Number(usage.exams_used || 0)),
        exam_questions_per_exam: featureFromLimit('exam_questions_per_exam', 'سوال در آزمون', 'سوال', lim('max_questions_exam'), null),
        file_upload_size: featureFromLimit('file_upload_size', 'حجم متن منبع', 'کاراکتر', lim('max_file_chars'), null),
        class_create: featureFromLimit('class_create', 'ساخت کلاس', 'کلاس', lim('max_classes'), Number(usage.classes_used || 0)),
        class_students_per_class: featureFromLimit('class_students_per_class', 'ظرفیت کلاس', 'نفر', lim('max_students_class'), null),
        advisor_chat: featureFromLimit('advisor_chat', 'پیام مشاور', 'پیام', lim('max_advisor_month'), Number(usage.advisor_used || 0)),
        advisor_message_chars: featureFromLimit('advisor_message_chars', 'طول پیام', 'کاراکتر', lim('max_advisor_chars'), null),
    };
    return {
        plan: noPlan || !plan ? null : {
            id: plan.id ?? null,
            name: plan.name || '—',
            panel_type: plan.panel_type,
            is_free: Boolean(plan.is_free),
            price_1m: plan.price_1m,
            price_3m: plan.price_3m,
            price_9m: plan.price_9m,
            description: plan.description ?? null,
        },
        subscription: extra?.subscription || legacy?.subscription || null,
        usage,
        features,
        requires_subscription: noPlan,
        renewal_notice: noPlan ? {
            show: true,
            message: 'اشتراک فعالی ندارید. برای ساخت آزمون، مشاور آموزشی و کلاس باید اشتراک تهیه کنید.',
        } : undefined,
    };
}

export async function fetchEntitlements(): Promise<EntitlementsPayload | null> {
    try {
        const response = await api.get('/subscription/entitlements');
        if (response.data?.success && response.data?.data) {
            return response.data.data as EntitlementsPayload;
        }
    } catch (_) { /* مسیر جدید روی بک‌اند قدیمی 404 است */ }

    try {
        const [limitsR, myR] = await Promise.all([
            api.get('/subscription/limits').catch(() => null),
            api.get('/subscription/my').catch(() => null),
        ]);
        const legacy = limitsR?.data?.success ? limitsR.data.data : null;
        const extra = myR?.data?.success ? myR.data.data : null;
        if (legacy || extra) return fromLegacyLimits(legacy, extra);
    } catch (_) { /* بی‌اثر */ }

    return null;
}

export function toLegacyLimits(ent: EntitlementsPayload) {
    const f = ent.features;
    const lim = (key: string): number | null => f[key]?.limit ?? null;
    return {
        plan: {
            id: ent.plan?.id,
            name: ent.plan?.name,
            is_free: ent.plan?.is_free,
            max_exams_month: lim('exam_generation'),
            max_questions_exam: lim('exam_questions_per_exam'),
            max_file_chars: lim('file_upload_size'),
            max_classes: lim('class_create'),
            max_students_class: lim('class_students_per_class'),
            max_advisor_month: lim('advisor_chat'),
            max_advisor_chars: lim('advisor_message_chars'),
        },
        usage: ent.usage,
        limits: ent.usage ? {
            exams_remaining: f.exam_generation?.remaining ?? null,
            advisor_remaining: f.advisor_chat?.remaining ?? null,
            classes_remaining: f.class_create?.remaining ?? null,
        } : {},
        features: ent.features,
        subscription: ent.subscription,
    };
}
