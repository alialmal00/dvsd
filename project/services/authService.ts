// src/services/authService.ts
import api from './api';

export interface User {
  id: number;
  name: string;
  phone: string;
  email?: string;
  national_id?: string;
  birth_date?: string;
  gender?: string;
  parent_phone?: string;
  role?: string;
  role_selected?: boolean;
  avatar?: string;
  education_level?: string;
  grade?: string;
  field_of_study?: string;
  school_name?: string;
  university_name?: string;
  province?: string;
  city?: string;
  address?: string;
  postal_code?: string;
  bio?: string;
  profile_completed?: boolean;
  profile_completed_at?: string;
}

class AuthService {
  async register(name: string, phone: string, password: string, agreeTerms: boolean = true) {
    try {
      const response = await api.post('/auth/register', { name, phone, password, agreeTerms });
      
      if (response.data.success && response.data.data) {
        return { success: true, user: response.data.data.user };
      }
      return { success: false, message: response.data.message };
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'خطا در ثبت‌نام' };
    }
  }

  async login(phone: string, password: string) {
    try {
      const response = await api.post('/auth/login', { phone, password });
      
      if (response.data.success && response.data.data) {
        return { success: true, user: response.data.data.user };
      }
      return { success: false, message: response.data.message };
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'خطا در ورود' };
    }
  }

  async selectRole(role: string) {
    try {
      const response = await api.post('/auth/select-role', { role });
      
      if (response.data.success && response.data.data) {
        return { success: true, user: response.data.data.user };
      }
      return { success: false, message: response.data.message };
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'خطا در انتخاب نقش' };
    }
  }

  async logout() {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      // بی‌اثر
    }
  }

  async getMe(): Promise<User | null> {
    try {
      const response = await api.get('/auth/me');
      
      if (response.data.success && response.data.data) {
        return response.data.data.user;
      }
      return null;
    } catch (error: any) {
      return null;
    }
  }
}

export const authService = new AuthService();
