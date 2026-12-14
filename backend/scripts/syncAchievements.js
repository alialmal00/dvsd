#!/usr/bin/env node
/**
 * Sync gamification achievements/points from real database history.
 *
 * Usage:
 *   node scripts/syncAchievements.js 2      # sync one user
 *   node scripts/syncAchievements.js --all  # sync all users
 */

require('dotenv').config();
const db = require('../config/db');
const Gamification = require('../models/Gamification');

async function main() {
  const arg = process.argv[2];

  if (!arg) {
    console.error('Usage: node scripts/syncAchievements.js <userId|--all>');
    process.exit(1);
  }

  if (arg === '--all') {
    const users = await db.query('SELECT id FROM users ORDER BY id');
    const results = [];
    for (const row of users.rows) {
      const stats = await Gamification.syncFromHistory(row.id);
      const points = await Gamification.getUserPoints(row.id);
      results.push({ userId: row.id, stats, total_points: points.total_points, level: points.level });
    }
    console.log(JSON.stringify({ success: true, count: results.length, results }, null, 2));
  } else {
    const userId = parseInt(arg, 10);
    if (!Number.isFinite(userId) || userId <= 0) {
      throw new Error('Invalid userId');
    }

    const stats = await Gamification.syncFromHistory(userId);
    const points = await Gamification.getUserPoints(userId);
    const transactions = await db.query(
      `SELECT id, user_id, points, reason, reference_id, reference_type, created_at
       FROM point_transactions
       WHERE user_id = $1
       ORDER BY id DESC
       LIMIT 20`,
      [userId]
    );

    console.log(JSON.stringify({
      success: true,
      userId,
      stats,
      points,
      recentTransactions: transactions.rows,
    }, null, 2));
  }

  await db.pool.end();
}

main().catch(async (err) => {
  console.error('syncAchievements failed:', err);
  try { await db.pool.end(); } catch (_) {}
  process.exit(1);
});
