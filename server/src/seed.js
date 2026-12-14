import './env.js';
import bcrypt from 'bcryptjs';
import { pool, transaction } from './db.js';

if (process.env.SEED_DEMO !== 'true') {
  throw new Error('Set SEED_DEMO=true to load the clearly identified demo accounts and sample ticket.');
}

const passwordHash = await bcrypt.hash('BuildingDemo2026!', 12);

try {
  await transaction(async (client) => {
    const accounts = [
      ['Demo Resident', 'resident@building.demo', 'شقة ٣٠٢', 'resident'],
      ['Demo Supervisor', 'supervisor@building.demo', null, 'supervisor'],
      ['Demo Technician', 'technician@building.demo', null, 'technician'],
    ];
    const saved = {};
    for (const [name, email, apartment, role] of accounts) {
      const row = await client.query(
        `INSERT INTO accounts (name, email, apartment, role, password_hash, must_change_password)
         VALUES ($1, $2, $3, $4, $5, FALSE)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, apartment = EXCLUDED.apartment,
           role = EXCLUDED.role, active = TRUE, must_change_password = FALSE
         RETURNING id`,
        [name, email, apartment, role, passwordHash],
      );
      saved[role] = row.rows[0].id;
    }

    const existing = await client.query(
      "SELECT id FROM tickets WHERE title = 'تسريب أسفل حوض المطبخ' AND resident_id = $1 LIMIT 1 FOR UPDATE",
      [saved.resident],
    );
    if (existing.rowCount > 0) {
      const ticketId = existing.rows[0].id;
      await client.query(
        `UPDATE tickets SET assigned_to = NULL, status = 'new', repair_summary = NULL,
         closed_at = NULL, updated_at = NOW() WHERE id = $1`,
        [ticketId],
      );
      await client.query('DELETE FROM ticket_events WHERE ticket_id = $1', [ticketId]);
      await client.query(
        "INSERT INTO ticket_events (ticket_id, actor_id, event_type, details) VALUES ($1, $2, 'created', $3)",
        [ticketId, saved.resident, JSON.stringify({ title: 'تسريب أسفل حوض المطبخ', demo: true })],
      );
    } else {
      const ticket = await client.query(
        `INSERT INTO tickets (title, description, location, category, status, resident_id, photo_filename)
         VALUES ($1, $2, $3, $4, 'new', $5, 'water-leak-demo.png') RETURNING id`,
        ['تسريب أسفل حوض المطبخ', 'فيه نقطة مياه بتنزل من وصلة الصرف وبدأت تعمل بلل في أرضية الوحدة.', 'شقة ٣٠٢ · المطبخ', 'سباكة', saved.resident],
      );
      await client.query(
        `INSERT INTO ticket_events (ticket_id, actor_id, event_type, details)
         VALUES ($1, $2, 'created', $3)`,
        [ticket.rows[0].id, saved.resident, JSON.stringify({ title: 'تسريب أسفل حوض المطبخ', demo: true })],
      );
    }
  });
  console.log('Demo accounts ready. Sign in with any role using BuildingDemo2026!.');
} finally {
  await pool.end();
}
