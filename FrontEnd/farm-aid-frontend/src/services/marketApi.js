// Market Prices API Service
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://final-year-project-s9va.onrender.com/api';

const getAuthToken = () => {
  return localStorage.getItem('token');
};

const makeRequest = async (endpoint, options = {}) => {
  const token = getAuthToken();
  
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  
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

export const marketApi = {
  /**
   * Get current market prices with optional filters
   * @param {Object} filters - Filter options (livestockType, location, limit, offset)
   * @returns {Promise} List of market prices
   */
  getPrices: async (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.livestockType) params.append('livestockType', filters.livestockType);
    if (filters.location) params.append('location', filters.location);
    if (filters.limit) params.append('limit', filters.limit);
    if (filters.offset) params.append('offset', filters.offset);
    
    return makeRequest(`/market/prices?${params.toString()}`);
  },

  /**
   * Get single price entry by ID
   * @param {string} id - Price ID
   * @returns {Promise} Price details
   */
  getPriceById: async (id) => {
    return makeRequest(`/market/prices/${id}`);
  },

  /**
   * Get market price trends
   * @param {Object} params - Query parameters (period, livestockType)
   * @returns {Promise} Price trends data
   */
  getPriceTrends: async (params = {}) => {
    const queryParams = new URLSearchParams();
    if (params.period) queryParams.append('period', params.period);
    if (params.livestockType) queryParams.append('livestockType', params.livestockType);
    
    return makeRequest(`/market/trends?${queryParams.toString()}`);
  },

  /**
   * Get all available market locations
   * @returns {Promise} List of locations
   */
  getLocations: async () => {
    return makeRequest('/market/locations');
  },

  /**
   * Get all livestock types with average prices
   * @returns {Promise} List of livestock types
   */
  getLivestockTypes: async () => {
    return makeRequest('/market/livestock-types');
  },

  /**
   * Compare prices across different locations
   * @param {Object} params - Query parameters (livestockType, locations)
   * @returns {Promise} Price comparison data
   */
  comparePrices: async (params) => {
    const queryParams = new URLSearchParams();
    if (params.livestockType) queryParams.append('livestockType', params.livestockType);
    if (params.locations) queryParams.append('locations', params.locations.join(','));
    
    return makeRequest(`/market/compare?${queryParams.toString()}`);
  },

  /**
   * Report new market price (Authenticated)
   * @param {Object} data - Price data
   * @returns {Promise} Created price entry
   */
  reportPrice: async (data) => {
    return makeRequest('/market/prices', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Update a price entry (Authenticated)
   * @param {string} id - Price ID
   * @param {Object} data - Updated price data
   * @returns {Promise} Updated price entry
   */
  updatePrice: async (id, data) => {
    return makeRequest(`/market/prices/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  /**
   * Delete a price entry (Admin only)
   * @param {string} id - Price ID
   * @returns {Promise} Deletion confirmation
   */
  deletePrice: async (id) => {
    return makeRequest(`/market/prices/${id}`, {
      method: 'DELETE',
    });
  },

  /**
   * Bulk import market prices (Admin only)
   * @param {Array} prices - Array of price data
   * @returns {Promise} Import results
   */
  bulkImportPrices: async (prices) => {
    return makeRequest('/market/prices/bulk', {
      method: 'POST',
      body: JSON.stringify({ prices }),
    });
  },

  /**
   * Get current user's price reports (Authenticated)
   * @param {Object} params - Query parameters (limit, offset)
   * @returns {Promise} User's price reports
   */
  getMyReports: async (params = {}) => {
    const queryParams = new URLSearchParams();
    if (params.limit) queryParams.append('limit', params.limit);
    if (params.offset) queryParams.append('offset', params.offset);
    
    return makeRequest(`/market/my-reports?${queryParams.toString()}`);
  },

  /**
   * Get market statistics (Admin only)
   * @param {Object} params - Query parameters (from, to)
   * @returns {Promise} Market statistics
   */
  getMarketStats: async (params = {}) => {
    const queryParams = new URLSearchParams();
    if (params.from) queryParams.append('from', params.from);
    if (params.to) queryParams.append('to', params.to);
    
    return makeRequest(`/market/stats?${queryParams.toString()}`);
  },
};

export default marketApi;