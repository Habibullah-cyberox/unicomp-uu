import bcrypt from 'bcrypt';
const pairs = [
  ['Admin@123', '$2b$12$1GymuHAbkgJRciJnBOtRAeE1JTBmsmFR7XAeNyBST3kpWWpayn9Jm'],
  ['Store@123', '$2b$12$Ax8FG9G8FjGTQoh7ac3Bcub5prkVK2ejPsfTALFhyB016wau4IwOy'],
  ['Admin@123', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.PZvO.S'],
  ['Store@123', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.PZvO.S'],
];
for (const [pw, hash] of pairs) {
  const ok = await bcrypt.compare(pw, hash);
  console.log(pw, hash.slice(0, 20), '=>', ok);
}
