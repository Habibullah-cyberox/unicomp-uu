/**
 * UniComp API Client
 * Tiny fetch wrapper used by app.js
 */
(() => {
  const API_BASE = '/api';

  async function request(method, path, data = null, options = {}) {
    const url = `${API_BASE}${path}`;
    const config = {
      method,
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include', // Send cookies
      ...options,
    };

    if (data && !(data instanceof FormData)) {
      config.body = JSON.stringify(data);
    } else if (data instanceof FormData) {
      // Don't set Content-Type for FormData - browser sets it with boundary
      delete config.headers['Content-Type'];
      config.body = data;
    }

    try {
      const response = await fetch(url, config);
      const result = await response.json();

      if (!response.ok || result.ok === false) {
        const error = new Error(result.error?.message || 'Request failed');
        error.status = response.status;
        error.code = result.error?.code;
        error.fields = result.error?.fields;
        throw error;
      }

      return result.data;
    } catch (error) {
      if (error.status) throw error;
      // Network or parse error
      throw new Error('Network error. Please check your connection.');
    }
  }

  const api = {
    get: (path) => request('GET', path),
    post: (path, data) => request('POST', path, data),
    put: (path, data) => request('PUT', path, data),
    patch: (path, data) => request('PATCH', path, data),
    del: (path) => request('DELETE', path),
    // For multipart/form-data
    postForm: (path, formData) => request('POST', path, formData, { headers: {} }),
    putForm: (path, formData) => request('PUT', path, formData, { headers: {} }),
  };

  // Auth
  api.auth = {
    register: (data) => api.post('/auth/register', data),
    registerSeller: (data) => api.post('/auth/register-seller', data),
    login: (data) => api.post('/auth/login', data),
    logout: () => api.post('/auth/logout'),
    refresh: () => api.get('/auth/refresh'),
    me: () => api.get('/auth/me'),
    forgot: (email) => api.post('/auth/forgot', { email }),
    verifyCode: (email, code) => api.post('/auth/verify-code', { email, code }),
    reset: (resetToken, password) => api.post('/auth/reset', { resetToken, password }),
    changePassword: (currentPassword, newPassword) => api.post('/auth/change-password', { currentPassword, newPassword }),
  };

  // Categories
  api.categories = {
    list: () => api.get('/categories'),
  };

  // Products
  api.products = {
    list: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/products${search ? '?' + search : ''}`);
    },
    get: (slug) => api.get(`/products/${slug}`),
    create: (data) => api.postForm('/seller/products', data),
    update: (id, data) => api.putForm(`/seller/products/${id}`, data),
    updateStatus: (id, status) => api.patch(`/seller/products/${id}/status`, { status }),
  };

  // Cart
  api.cart = {
    get: () => api.get('/cart'),
    add: (productId, qty = 1) => api.post('/cart', { productId, qty }),
    update: (productId, qty) => api.patch(`/cart/${productId}`, { qty }),
    remove: (productId) => api.del(`/cart/${productId}`),
    clear: () => api.del('/cart'),
    merge: (items) => api.post('/cart/merge', { items }),
  };

  // Wishlist
  api.wishlist = {
    get: () => api.get('/wishlist'),
    add: (productId) => api.post(`/wishlist/${productId}`),
    remove: (productId) => api.del(`/wishlist/${productId}`),
  };

  // Orders
  api.orders = {
    list: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/orders${search ? '?' + search : ''}`);
    },
    get: (id) => api.get(`/orders/${id}`),
    create: (data) => api.post('/orders', data),
    cancel: (id) => api.post(`/orders/${id}/cancel`),
  };

  // Addresses
  api.addresses = {
    list: () => api.get('/addresses'),
    get: (id) => api.get(`/addresses/${id}`),
    create: (data) => api.post('/addresses', data),
    update: (id, data) => api.put(`/addresses/${id}`, data),
    delete: (id) => api.del(`/addresses/${id}`),
    setDefault: (id) => api.patch(`/addresses/${id}/default`),
  };

  // Reviews
  api.reviews = {
    list: (productId, params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/products/${productId}/reviews${search ? '?' + search : ''}`);
    },
    create: (data) => api.post('/reviews', data),
    reply: (reviewId, body) => api.post(`/reviews/${reviewId}/reply`, { body }),
  };

  // Messages
  api.messages = {
    list: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/conversations${search ? '?' + search : ''}`);
    },
    create: (sellerId, productId) => api.post('/conversations', { seller_id: sellerId, product_id: productId }),
    get: (conversationId, params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/conversations/${conversationId}/messages${search ? '?' + search : ''}`);
    },
    send: (conversationId, body) => api.post(`/conversations/${conversationId}/messages`, { body }),
  };

  // Notifications
  api.notifications = {
    list: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/notifications${search ? '?' + search : ''}`);
    },
    markRead: (id) => api.patch(`/notifications/${id}/read`),
    markAllRead: () => api.patch('/notifications/read-all'),
  };

  // Support
  api.support = {
    list: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/tickets${search ? '?' + search : ''}`);
    },
    get: (id) => api.get(`/tickets/${id}`),
    create: (data) => api.post('/tickets', data),
    reply: (id, body) => api.post(`/tickets/${id}/replies`, { body }),
  };

  // Seller
  api.seller = {
    overview: () => api.get('/seller/overview'),
    products: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/seller/products${search ? '?' + search : ''}`);
      },
      get: (id) => api.get(`/seller/products/${id}`),
      update: (id, data) => api.put(`/seller/products/${id}`, data),
    },
    orders: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/seller/orders${search ? '?' + search : ''}`);
      },
      updateItem: (orderId, itemId, status) => api.patch(`/seller/orders/${orderId}/items/${itemId}`, { item_status: status }),
    },
    analytics: () => api.get('/seller/analytics'),
    profile: {
      get: () => api.get('/seller/profile'),
      update: (data) => api.put('/seller/profile', data),
    },
    reviews: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/seller/reviews${search ? '?' + search : ''}`);
    },
  };

  // Admin
  api.admin = {
    overview: () => api.get('/admin/overview'),
    users: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/admin/users${search ? '?' + search : ''}`);
      },
      update: (id, data) => api.patch(`/admin/users/${id}`, data),
    },
    products: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/admin/products${search ? '?' + search : ''}`);
      },
      moderate: (id, status) => api.patch(`/admin/products/${id}`, { status }),
    },
    orders: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/admin/orders${search ? '?' + search : ''}`);
      },
      update: (id, data) => api.patch(`/admin/orders/${id}`, data),
    },
    categories: {
      list: () => api.get('/admin/categories'),
      create: (data) => api.post('/admin/categories', data),
      update: (id, data) => api.put(`/admin/categories/${id}`, data),
      delete: (id) => api.del(`/admin/categories/${id}`),
    },
    reviews: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/admin/reviews${search ? '?' + search : ''}`);
      },
      moderate: (id, status) => api.patch(`/admin/reviews/${id}`, { status }),
    },
    tickets: {
      list: (params = {}) => {
        const search = new URLSearchParams(params).toString();
        return api.get(`/admin/tickets${search ? '?' + search : ''}`);
      },
      reply: (id, body) => api.post(`/admin/tickets/${id}/replies`, { body }),
      updateStatus: (id, status) => api.patch(`/admin/tickets/${id}/status`, { status }),
    },
    reports: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/admin/reports${search ? '?' + search : ''}`);
    },
    settings: {
      list: () => api.get('/admin/settings'),
      update: (key, value) => api.put('/admin/settings', { key, value }),
    },
    auditLogs: (params = {}) => {
      const search = new URLSearchParams(params).toString();
      return api.get(`/admin/audit-logs${search ? '?' + search : ''}`);
    },
  };

  // Contact
  api.contact = {
    send: (data) => api.post('/contact', data),
  };

  window.UC_API = api;
})();