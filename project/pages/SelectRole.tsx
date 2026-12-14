// src/pages/SelectRole.tsx
import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiUser, FiUsers, FiBookOpen, FiArrowLeft } from 'react-icons/fi';
import { AuthContext } from '../index';
import api from '../services/api';
import { markRoleSelected } from '../utils/isRoleSelected';
import logoImg from '../assets/images/logo.png';
import '../styles/role-select.css';

const ROLES = [
  { id: 'student', title: 'دانش‌آموز', icon: FiUser },
  { id: 'teacher', title: 'معلم', icon: FiUsers },
  { id: 'university', title: 'دانشجو', icon: FiBookOpen },
];

const SelectRole = () => {
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [userName, setUserName] = useState('');
  const [entering, setEntering] = useState(false);
  const { user, updateUser, selectRole } = useContext(AuthContext);
  const navigate = useNavigate();
  const selectRoleLoadDone = React.useRef(false);

  useEffect(() => {
    if (user?.name) setUserName(user.name);
  }, [user]);

  useEffect(() => {
    if (selectRoleLoadDone.current) return;
    if (user) {
      selectRoleLoadDone.current = true;
      return;
    }
    selectRoleLoadDone.current = true;
    let cancelled = false;
    (async () => {
      try {
        const response = await api.get('/auth/me');
        if (cancelled) return;
        if (response.data.success && response.data.data?.user) {
          const userData = response.data.data.user;
          setUserName(userData.name || '');
          if (updateUser) updateUser(userData);
        }
      } catch (_) {}
    })();
    return () => { cancelled = true; };
  }, [user, updateUser]);

  const handleEnterClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!selectedRole || entering) {
      if (!selectedRole) setError('لطفاً نقش خود را انتخاب کنید');
      return;
    }
    setError(null);
    setEntering(true);
    markRoleSelected(selectedRole);
    if (updateUser) {
      updateUser({
        ...(user || { id: user?.id || 1, name: userName || 'کاربر', phone: user?.phone || '' }),
        role: selectedRole,
        role_selected: true,
      });
    }
    try {
      if (selectRole) await selectRole(selectedRole);
      else await api.post('/auth/select-role', { role: selectedRole });
    } catch (_) {}
    markRoleSelected(selectedRole);
    if (updateUser) {
      updateUser({ role: selectedRole, role_selected: true });
    }
    navigate('/app', { replace: true });
  };

  const selected = ROLES.find((r) => r.id === selectedRole);

  return (
    <div className="role-select-container">
      <header className="role-header">
        <div className="container">
          <div className="logo">
            <img src={logoImg} alt="آزمونیک" className="logo-img" />
            <span>آزمونیک</span>
          </div>
          {userName ? (
            <div className="user-info">
              <div className="user-avatar">{userName.charAt(0)}</div>
              <span>{userName}</span>
            </div>
          ) : null}
        </div>
      </header>

      <main className="role-main">
        <div className="container">
          <div className="role-intro">
            <h1>نقش خود را انتخاب کنید</h1>
            <p className="subtitle">دانش‌آموز، معلم یا دانشجو</p>
          </div>

          {error && <div className="role-error">{error}</div>}

          <div className="role-options" role="listbox" aria-label="انتخاب نقش">
            {ROLES.map((role) => {
              const Icon = role.icon;
              const on = selectedRole === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={`role-option ${on ? 'selected' : ''}`}
                  onClick={() => { setSelectedRole(role.id); setError(null); }}
                >
                  <span className="role-option-icon"><Icon size={22} /></span>
                  <span className="role-option-title">{role.title}</span>
                  <span className={`role-option-mark ${on ? 'on' : ''}`} aria-hidden>{on ? '✓' : ''}</span>
                </button>
              );
            })}
          </div>
        </div>
      </main>

      <div className="role-sticky">
        <button type="button" className="role-back" onClick={() => navigate('/login', { replace: true })}>
          <FiArrowLeft /> بازگشت
        </button>
        <button
          type="button"
          className="role-continue"
          onClick={handleEnterClick}
          disabled={!selectedRole || entering}
        >
          {entering ? 'در حال ورود...' : selected ? `ادامه به‌عنوان ${selected.title}` : 'یک نقش انتخاب کنید'}
        </button>
      </div>
    </div>
  );
};

export default SelectRole;
