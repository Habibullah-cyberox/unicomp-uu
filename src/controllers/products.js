import { query } from '../config/db.js';
import { errorHandler, HttpError } from '../middleware/error.js';

export const getCategories = async (req, res) => {
  try {
    const categories = await query(
      `SELECT id, name, slug, image, is_active, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order, name`
    );

    res.json({
      ok: true,
      data: { categories },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_BAD_FIELD_ERROR' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const getProducts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      q,
      category,
      minPrice,
      maxPrice,
      rating,
      condition,
      seller,
      inStock,
      sort = 'newest',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    // Build WHERE clause
    const where = [];
    const params = [];

    if (category) {
      where.push(`p.category_id = ?`);
      params.push(category);
    }

    if (q) {
      where.push(`(p.name LIKE ? OR p.description LIKE ?)`);
      params.push(`%${q}%`, `%${q}%`);
    }

    if (minPrice !== undefined) {
      where.push(`p.price >= ?`);
      params.push(parseFloat(minPrice));
    }

    if (maxPrice !== undefined) {
      where.push(`p.price <= ?`);
      params.push(parseFloat(maxPrice));
    }

    if (rating) {
      where.push(`p.rating_avg >= ?`);
      params.push(parseFloat(rating));
    }

    if (condition) {
      where.push(`p.condition = ?`);
      params.push(condition);
    }

    if (seller) {
      where.push(`p.seller_id = ?`);
      params.push(seller);
    }

    if (inStock === 'true') {
      where.push(`p.stock > 0`);
    }

    // Build sort
    let orderBy = 'p.created_at DESC';
    if (sort === 'price_lo') {
      orderBy = 'p.price ASC';
    } else if (sort === 'price_hi') {
      orderBy = 'p.price DESC';
    } else if (sort === 'rating') {
      orderBy = 'p.rating_avg DESC';
    } else if (sort === 'popular') {
      orderBy = 'p.views DESC';
    }

    // Count total
    const countWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await query(
      `SELECT COUNT(*) as total FROM products p ${countWhere}`,
      params
    );
    const total = countRows[0].total;

    // Get products
    const productsWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const products = await query(
      `SELECT p.*, sp.store_name as seller_name, sp.verification_status as seller_verification
       FROM products p
       LEFT JOIN seller_profiles sp ON p.seller_id = sp.user_id
       ${productsWhere}
       ${params.length ? `GROUP BY p.id` : ''}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?
`,
      [...params, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        products,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_BAD_FIELD_ERROR' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const getProductBySlug = async (req, res) => {
  try {
    const { slug } = req.params;

    const [products] = await query(
      `SELECT p.*, sp.store_name as seller_name, sp.verification_status as seller_verification,
              (SELECT GROUP_CONCAT(i.url ORDER BY i.sort_order) FROM product_images i WHERE i.product_id = p.id) as images,
              (SELECT GROUP_CONCAT(spec_key || ': ' || spec_value SEPARATOR ' | ') FROM product_specs WHERE product_id = p.id) as specs,
              (SELECT GROUP_CONCAT(text SEPARATOR ' | ') FROM product_features WHERE product_id = p.id) as features
       FROM products p
       LEFT JOIN seller_profiles sp ON p.seller_id = sp.user_id
       WHERE p.slug = ?
       LIMIT 1`,
      [slug]
    );

    if (!products.length) {
      throw new errorHandler.HttpError(404, 'Product not found');
    }

    res.json({
      ok: true,
      data: { product: products[0] },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_BAD_FIELD_ERROR' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const createProduct = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'seller') {
      throw new errorHandler.HttpError(403, 'Only sellers can create products');
    }

    const {
      name,
      description,
      category_id,
      price,
      old_price,
      stock,
      condition,
      badge,
      specs,
      features,
    } = req.body;

    const sellerId = req.user.id;

    // Validate category exists
    const [cats] = await query(`SELECT id FROM categories WHERE id = ?`, [category_id]);
    if (!cats.length) {
      throw new errorHandler.HttpError(400, 'Invalid category');
    }

    // Generate slug from name
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    // Check if slug already exists
    const [existing] = await query(`SELECT id FROM products WHERE slug = ?`, [slug]);
    if (existing.length) {
      throw new errorHandler.HttpError(409, 'Product slug already exists');
    }

    // Insert product
    const [result] = await query(
      `INSERT INTO products (slug, seller_id, category_id, name, description, price, old_price, stock, condition, badge, status, rating_avg, review_count, views)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 0, 0, 0)`,
      [
        slug,
        sellerId,
        category_id,
        name,
        description,
        parseFloat(price),
        old_price ? parseFloat(old_price) : null,
        parseInt(stock),
        condition || 'new',
        badge || null,
      ]
    );

    const productId = result.insertId;

    // Insert images if provided
    if (req.files && req.files.length > 0) {
      for (let i = 0; i < Math.min(req.files.length, 6); i++) {
        const file = req.files[i];
        const url = `/uploads/products/${file.filename}`;
        await query(
          `INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)`,
          [productId, url, i]
        );
      }
    }

    // Insert specs if provided
    if (specs && typeof specs === 'object') {
      for (const [key, value] of Object.entries(specs)) {
        await query(
          `INSERT INTO product_specs (product_id, spec_key, spec_value) VALUES (?, ?, ?)`,
          [productId, key, value]
        );
      }
    }

    // Insert features if provided
    if (features && Array.isArray(features)) {
      for (let i = 0; i < features.length; i++) {
        await query(
          `INSERT INTO product_features (product_id, text, sort_order) VALUES (?, ?, ?)`,
          [productId, features[i], i]
        );
      }
    }

    res.json({
      ok: true,
      data: {
        message: 'Product created successfully (draft status. Awaiting admin approval.)',
        productId,
      },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_BAD_FIELD_ERROR' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const updateProduct = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'seller') {
      throw new errorHandler.HttpError(403, 'Only sellers can update products');
    }

    const { productId } = req.params;
    const {
      name,
      description,
      category_id,
      price,
      old_price,
      stock,
      condition,
      badge,
    } = req.body;

    // Check ownership
    const [products] = await query(
      `SELECT p.*, u.role as user_role FROM products p JOIN users u ON p.seller_id = u.id WHERE p.id = ?`,
      [productId]
    );

    if (!products.length) {
      throw new errorHandler.HttpError(404, 'Product not found');
    }

    if (products[0].user_role !== 'seller') {
      throw new errorHandler.HttpError(403, 'Only the product seller can edit this product');
    }

    if (products[0].seller_id !== req.user.id) {
      throw new errorHandler.HttpError(403, 'Not your product');
    }

    // Build update query
    const updates = [];
    const params = [];

    if (name !== undefined) {
      updates.push(`name = ?`);
      params.push(name);
      // Regenerate slug if name changed
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      params.push(slug);
      params.push(productId); // for the WHERE clause
    }

    if (description !== undefined) {
      updates.push(`description = ?`);
      params.push(description);
    }

    if (category_id !== undefined) {
      const [cats] = await query(`SELECT id FROM categories WHERE id = ?`, [category_id]);
      if (!cats.length) {
        throw new errorHandler.HttpError(400, 'Invalid category');
      }
      updates.push(`category_id = ?`);
      params.push(category_id);
    }

    if (price !== undefined) {
      updates.push(`price = ?`);
      params.push(parseFloat(price));
    }

    if (old_price !== undefined) {
      updates.push(`old_price = ?`);
      params.push(old_price ? parseFloat(old_price) : null);
    }

    if (stock !== undefined) {
      updates.push(`stock = ?`);
      params.push(parseInt(stock));
    }

    if (condition !== undefined) {
      updates.push(`condition = ?`);
      params.push(condition);
    }

    if (badge !== undefined) {
      updates.push(`badge = ?`);
      params.push(badge);
    }

    if (updates.length === 0) {
      throw new errorHandler.HttpError(400, 'No fields to update');
    }

    params.push(productId);
    updates.push(`updated_at = NOW()`);

    await query(
      `UPDATE products SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    res.json({
      ok: true,
      data: { message: 'Product updated successfully' },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_BAD_FIELD_ERROR' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const toggleProductStatus = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'admin') {
      throw new errorHandler.HttpError(403, 'Admin only');
    }

    const { productId } = req.params;
    const { status } = req.body; // 'active', 'pending', 'rejected', 'archived'

    await query(
      `UPDATE products SET status = ?, updated_at = NOW() WHERE id = ?`,
      [status, productId]
    );

    res.json({
      ok: true,
      data: { message: `Product status updated to ${status}` },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_BAD_FIELD_ERROR' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};