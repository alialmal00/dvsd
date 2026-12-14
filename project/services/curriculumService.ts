import api from './api';

export const curriculumService = {
  levels: () => api.get('/curriculum/levels'),
  grades: (levelId?: number) => api.get('/curriculum/grades', { params: levelId ? { level_id: levelId } : {} }),
  subjects: () => api.get('/curriculum/subjects'),
  books: (gradeId?: number, subjectId?: number) =>
    api.get('/curriculum/books', { params: { grade_id: gradeId, subject_id: subjectId } }),
  book: (id: number) => api.get(`/curriculum/books/${id}`),
};

export default curriculumService;
