// src/services/gamificationService.ts
import api from './api';

export interface UserPoints {
  total_points: number;
  level: number;
  experience: number;
  badges: Badge[];
}

export interface Badge {
  id: number;
  name: string;
  title: string;
  icon: string;
  description?: string;
  category?: string;
  earned_at?: string;
  earned?: boolean;
}


class GamificationService {
  async sync(): Promise<{ success: boolean; data?: UserPoints; message?: string }> {
    try {
      const response = await api.post('/gamification/sync');
      return { success: true, data: response.data.data.points };
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'خطا در همگام‌سازی دستاوردها' };
    }
  }

  async getUserPoints(): Promise<{ success: boolean; data?: UserPoints; message?: string }> {
    try {
      const response = await api.get('/gamification/my-points');
      return { success: true, data: response.data.data.points };
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'خطا در دریافت امتیازات' };
    }
  }



  async getAllBadges(): Promise<{ success: boolean; data?: Badge[]; message?: string }> {
    try {
      const response = await api.get('/gamification/all-badges');
      return { success: true, data: response.data.data.badges };
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'خطا در دریافت نشان‌ها' };
    }
  }
}

export const gamificationService = new GamificationService();
