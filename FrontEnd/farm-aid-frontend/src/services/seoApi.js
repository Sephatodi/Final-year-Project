// SEO Settings API Service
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

export const seoApi = {
  /**
   * Get SEO settings (Admin)
   * @returns {Promise} SEO settings
   */
  getSettings: async () => {
    return makeRequest('/admin/seo/settings');
  },

  /**
   * Update SEO settings (Admin)
   * @param {Object} settings - SEO settings object
   * @returns {Promise} Updated SEO settings
   */
  updateSettings: async (settings) => {
    return makeRequest('/admin/seo/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  /**
   * Get SEO audit report for a page
   * @param {string} url - Page URL to audit
   * @returns {Promise} SEO audit results
   */
  auditPage: async (url) => {
    return makeRequest('/admin/seo/audit', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  /**
   * Generate sitemap
   * @returns {Promise} Sitemap generation result
   */
  generateSitemap: async () => {
    return makeRequest('/admin/seo/sitemap/generate', {
      method: 'POST',
    });
  },

  /**
   * Get robots.txt content
   * @returns {Promise} robots.txt content
   */
  getRobotsTxt: async () => {
    return makeRequest('/admin/seo/robots');
  },

  /**
   * Update robots.txt
   * @param {string} content - robots.txt content
   * @returns {Promise} Update result
   */
  updateRobotsTxt: async (content) => {
    return makeRequest('/admin/seo/robots', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    });
  },
};

export default seoApi;