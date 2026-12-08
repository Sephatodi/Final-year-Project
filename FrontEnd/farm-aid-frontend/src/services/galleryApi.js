// Gallery API Service (Public facing gallery/collection)
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://final-year-project-s9va.onrender.com/api';

const makeRequest = async (endpoint, options = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  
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

export const galleryApi = {
  /**
   * Get public gallery/collection items
   * @param {Object} params - Query parameters (page, limit, collection, type, search, status)
   * @returns {Promise} Gallery items with pagination
   */
  getGallery: async (params = {}) => {
    const queryParams = new URLSearchParams();
    if (params.page) queryParams.append('page', params.page);
    if (params.limit) queryParams.append('limit', params.limit);
    if (params.collection) queryParams.append('collection', params.collection);
    if (params.type) queryParams.append('type', params.type);
    if (params.search) queryParams.append('search', params.search);
    if (params.status) queryParams.append('status', params.status);
    
    return makeRequest(`/gallery?${queryParams.toString()}`);
  },

  /**
   * Get single gallery item by ID
   * @param {string} id - Gallery item ID
   * @returns {Promise} Gallery item details
   */
  getGalleryItem: async (id) => {
    return makeRequest(`/gallery/${id}`);
  },

  /**
   * Get available collections
   * @returns {Promise} List of collections
   */
  getCollections: async () => {
    return makeRequest('/gallery/collections');
  },

  /**
   * Increment view count for a gallery item
   * @param {string} id - Gallery item ID
   * @returns {Promise} Updated view count
   */
  incrementViews: async (id) => {
    return makeRequest(`/gallery/${id}/view`, {
      method: 'POST',
    });
  },

  /**
   * Like a gallery item
   * @param {string} id - Gallery item ID
   * @returns {Promise} Updated like count
   */
  likeItem: async (id) => {
    return makeRequest(`/gallery/${id}/like`, {
      method: 'POST',
    });
  },

  /**
   * Share a gallery item (track shares)
   * @param {string} id - Gallery item ID
   * @returns {Promise} Share tracking result
   */
  shareItem: async (id) => {
    return makeRequest(`/gallery/${id}/share`, {
      method: 'POST',
    });
  },
};

export default galleryApi;