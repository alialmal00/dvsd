// context/EntitlementsContext.tsx
// ============================================
// 🏛️ Context مرکزی اشتراک و محدودیت‌ها
// --------------------------------------------
// تمام کامپوننت‌ها به‌جای fetch جداگانه یا Hard-code،
// از این Context میزهای پلن کاربر را می‌خوانند.
// ============================================
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AuthContext } from '../index';
import {
    fetchEntitlements,
    toLegacyLimits,
    type EntitlementsPayload,
    type FeatureEntitlement,
} from '../services/entitlements';

interface EntitlementsContextType {
    entitlements: EntitlementsPayload | null;
    loading: boolean;
    refresh: () => Promise<void>;
    /** آیا فیچر فعال است؟ (برای flag ها و هر نوع فیچر) */
    can: (featureKey: string) => boolean;
    /** سقف عددی فیچر (null = نامحدود) */
    limit: (featureKey: string) => number | null;
    /** باقی‌مانده فیچر مصرف‌محور */
    remaining: (featureKey: string) => number | null;
    /** خود فیچر */
    feature: (featureKey: string) => FeatureEntitlement | undefined;
    /** شکل سازگار با ساختار قدیمی userLimits */
    legacy: ReturnType<typeof toLegacyLimits> | null;
}

const EntitlementsContext = createContext<EntitlementsContextType>({
    entitlements: null,
    loading: true,
    refresh: async () => {},
    can: () => false,
    limit: () => null,
    remaining: () => null,
    feature: () => undefined,
    legacy: null,
});

export const EntitlementsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { isAuthenticated, user } = useContext(AuthContext);
    const [entitlements, setEntitlements] = useState<EntitlementsPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const lastFetchedUserId = useRef<string | number | null>(null);

    const refresh = useCallback(async () => {
        if (!isAuthenticated) {
            setEntitlements(null);
            setLoading(false);
            return;
        }
        const data = await fetchEntitlements();
        setEntitlements(data);
        setLoading(false);
    }, [isAuthenticated]);

    // 🚀 فقط یک بار fetch کن — وقتی کاربر تغییر می‌کنه
    useEffect(() => {
        const userId = user?.id || null;
        // اگر همون کاربره، دوباره fetch نکن
        if (userId === lastFetchedUserId.current && entitlements) return;
        lastFetchedUserId.current = userId;

        if (!isAuthenticated) {
            setEntitlements(null);
            setLoading(false);
            return;
        }

        setLoading(true);
        refresh();
    }, [isAuthenticated, user?.id]); // ❗ refresh حذف شد از dependency

    const feature = useCallback(
        (key: string) => entitlements?.features?.[key],
        [entitlements]
    );

    const FREE_WITHOUT_PLAN = ['class_membership', 'class_exams_taken', 'class_questions_answered', 'personal_exams_completed', 'personal_questions_answered', 'pdf_export'];

    const noPlan = !entitlements?.plan || (
      Boolean(entitlements?.requires_subscription)
      && !entitlements.plan?.is_free
      && !String(entitlements.plan?.name || '').includes('رایگان')
    );

    const can = useCallback(
        (key: string): boolean => {
            if (entitlements?.unlimited) return true;
            if (noPlan) return FREE_WITHOUT_PLAN.includes(key);
            const f = entitlements?.features?.[key];
            if (!f) return false;
            return f.is_enabled !== false;
        },
        [entitlements, noPlan]
    );

    const limit = useCallback(
        (key: string): number | null => {
            if (entitlements?.unlimited) return null;
            if (noPlan) return FREE_WITHOUT_PLAN.includes(key) ? (entitlements?.features?.[key]?.limit ?? null) : 0;
            return entitlements?.features?.[key]?.limit ?? null;
        },
        [entitlements, noPlan]
    );

    const remaining = useCallback(
        (key: string): number | null => {
            if (entitlements?.unlimited) return null;
            if (noPlan) return FREE_WITHOUT_PLAN.includes(key) ? (entitlements?.features?.[key]?.remaining ?? null) : 0;
            return entitlements?.features?.[key]?.remaining ?? null;
        },
        [entitlements, noPlan]
    );

    const legacy = useMemo(
        () => (entitlements && !entitlements.unlimited ? toLegacyLimits(entitlements) : null),
        [entitlements]
    );

    const value = useMemo(
        () => ({ entitlements, loading, refresh, can, limit, remaining, feature, legacy }),
        [entitlements, loading, refresh, can, limit, remaining, feature, legacy]
    );

    return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
};

export const useEntitlements = () => useContext(EntitlementsContext);

export default EntitlementsContext;
