// Media Library API Service
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://final-year-project-s9va.onrender.com/api';

const getAuthToken = () => {
  return localStorage.getItem('token');
};

const makeRequest = async (endpoint, options = {}) => {
  const token = getAuthToken();
  
  const headers = {
    ...options.headers,
  };
  
  // Don't set Content-Type for FormData - browser will set it with boundary
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.message || `API Error: ${response.status}`);
  }
  
  return response.json();
};

export const mediaApi = {
  /**
   * List uploaded files with pagination and filtering
   * @param {Object} params - Query parameters (page, limit, type)
   * @returns {Promise} List of media files
   */
  listFiles: async (params = {}) => {
    const queryParams = new URLSearchParams();
    if (params.page) queryParams.append('page', params.page);
    if (params.limit) queryParams.append('limit', params.limit);
    if (params.type) queryParams.append('type', params.type);
    
    return makeRequest(`/admin/files?${queryParams.toString()}`);
  },

  /**
   * Upload a file (Admin)
   * @param {FormData} formData - Form data with file
   * @returns {Promise} Uploaded file metadata
   */
  uploadFile: async (formData) => {
    const token = getAuthToken();
    const headers = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    
    const response = await fetch(`${API_BASE_URL}/admin/files/upload`, {
      method: 'POST',
      headers,
      body: formData,
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || `Upload failed: ${response.status}`);
    }
    
    return response.json();
  },

  /**
   * Delete a file (Admin)
   * @param {string} fileId - File ID
   * @returns {Promise} Deletion confirmation
   */
  deleteFile: async (fileId) => {
    return makeRequest(`/admin/files/${fileId}`, {
      method: 'DELETE',
    });
  },

  /**
   * Get file details by ID
   * @param {string} fileId - File ID
   * @returns {Promise} File details
   */
  getFileById: async (fileId) => {
    return makeRequest(`/admin/files/${fileId}`);
  },

  /**
   * Update file metadata
   * @param {string} fileId - File ID
   * @param {Object} data - Updated metadata
   * @returns {Promise} Updated file metadata
   */
  updateFile: async (fileId, data) => {
    return makeRequest(`/admin/files/${fileId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
};

export default mediaApi;