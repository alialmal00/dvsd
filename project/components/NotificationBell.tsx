// src/components/NotificationBell.tsx
import React, { useState, useEffect, useRef } from 'react';
import { FiBell } from 'react-icons/fi';
import NotificationList from './NotificationList';
import { notificationService } from '../services/notificationService';
import api from '../services/api';

interface NotificationBellProps {
  onNotificationCountChange?: (count: number) => void;
}

const NotificationBell: React.FC<NotificationBellProps> = ({ onNotificationCountChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const loadNotifications = async () => {
    // ✅ دیگر نیازی به چک کردن token در localStorage نیست
    // axios با withCredentials: true کوکی را خودکار ارسال می‌کند
    
    setLoading(true);
    try {
      const result = await notificationService.getNotifications(20);
      if (result.success && result.data) {
        setNotifications(result.data.notifications);
        setUnreadCount(result.data.unreadCount);
        if (onNotificationCountChange) onNotificationCountChange(result.data.unreadCount);
      }
    } catch (error: any) {
      // اگر خطای 401 بود، لاگین کنید
      if (error.response?.status === 401) {
        // فقط لاگ کن، اجازه بده کامپوننت کار کند
        // console.log('🔒 User not authenticated for notifications');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // فقط در صورتی که کاربر لاگین است، اعلان‌ها را بارگذاری کن
    // با بررسی وجود کوکی یا از طریق props می‌توانید این کار را انجام دهید
    loadNotifications();
    
    // هر ۳۰ ثانیه یکبار بروزرسانی
    const interval = setInterval(loadNotifications, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkAsRead = async (id: number) => {
    await notificationService.markAsRead(id);
    loadNotifications();
  };

  const handleMarkAllAsRead = async () => {
    await notificationService.markAllAsRead();
    loadNotifications();
  };

  return (
    <div className="notification-bell-container" ref={dropdownRef}>
      <button
        className="notification-bell-btn"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="اعلان‌ها"
      >
        <FiBell size={18} />
        {unreadCount > 0 && <span className="notification-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {isOpen && (
        <div className="notification-dropdown">
          <div className="notification-dropdown-header">
            <h3>اعلان‌ها</h3>
            {unreadCount > 0 && (
              <button className="mark-all-read" onClick={handleMarkAllAsRead}>
                همه را خوانده شده علامت بزن
              </button>
            )}
          </div>
          <NotificationList
            notifications={notifications}
            loading={loading}
            onMarkAsRead={handleMarkAsRead}
            onClose={() => setIsOpen(false)}
          />
        </div>
      )}

      <style>{`
        .notification-bell-container { position: relative; }
        .notification-bell-btn { position: relative; background: #f8fafc; border: 1px solid #e2e8f0; cursor: pointer; color: #475569; width: 40px; height: 40px; padding: 0; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; }
        .notification-bell-btn:hover { background: #eff6ff; }
        .notification-badge { position: absolute; top: -4px; right: -4px; background: #ef4444; color: white; font-size: 0.65rem; font-weight: 700; min-width: 16px; height: 16px; border-radius: 999px; display: flex; align-items: center; justify-content: center; padding: 0 4px; }
        .notification-dropdown { position: absolute; top: calc(100% + 8px); left: 0; width: min(340px, calc(100vw - 20px)); max-height: min(420px, 70vh); background: white; border-radius: 14px; box-shadow: 0 10px 28px rgba(15,23,42,0.14); z-index: 200; overflow: hidden; direction: rtl; border: 1px solid #e2e8f0; }
        .notification-dropdown-header { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid #e5e7eb; background: #f8fafc; gap: 8px; }
        .notification-dropdown-header h3 { margin: 0; font-size: 0.9rem; font-weight: 700; }
        .mark-all-read { background: none; border: none; color: #1e40af; font-size: 0.72rem; cursor: pointer; font-family: inherit; }
        @media (max-width: 640px) {
          .notification-dropdown { position: fixed; top: 56px; left: 8px; right: 8px; width: auto; }
        }
      `}</style>
    </div>
  );
};

export default NotificationBell;