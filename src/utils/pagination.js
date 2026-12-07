export const paginate = (page, limit, total) => {
  const pageNum = Math.max(1, parseInt(page));
  const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
  const totalPages = Math.ceil(total / limitNum);
  return {
    page: pageNum,
    limit: limitNum,
    total,
    pages: totalPages,
    hasPrev: pageNum > 1,
    hasNext: pageNum < totalPages,
    prevPage: pageNum - 1,
    nextPage: pageNum + 1,
  };
};