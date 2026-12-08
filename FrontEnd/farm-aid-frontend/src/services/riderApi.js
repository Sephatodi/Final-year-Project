// Rider Upload API Service (for field agents/riders to upload photos with access codes)
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://final-year-project-s9va.onrender.com/api';

const makeRequest = async (endpoint, options = {}) => {
  const headers = {
    ...options.headers,
  };
  
  // Don't set Content-Type for FormData - browser will set it with boundary
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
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

export const riderApi = {
  /**
   * Verify an upload access code
   * @param {string} code - Access code
   * @returns {Promise} Code verification result with code details
   */
  verifyCode: async (code) => {
    return makeRequest('/rider/verify-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  /**
   * Upload photos using an access code
   * @param {FormData} formData - Form data with file and metadata
   * @returns {Promise} Upload result
   */
  uploadPhotos: async (formData) => {
    const response = await fetch(`${API_BASE_URL}/rider/upload`, {
      method: 'POST',
      body: formData,
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || `Upload failed: ${response.status}`);
    }
    
    return response.json();
  },

  /**
   * Get upload history for a code (if authenticated)
   * @param {string} code - Access code
   * @returns {Promise} Upload history
   */
  getUploadHistory: async (code) => {
    return makeRequest(`/rider/history/${code}`);
  },

  /**
   * Get code details (public info)
   * @param {string} code - Access code
   * @returns {Promise} Code details
   */
  getCodeDetails: async (code) => {
    return makeRequest(`/rider/code/${code}`);
  },
};

export default riderApi;