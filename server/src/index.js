import './env.js';
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { SignJWT, jwtVerify } from 'jose';
import multer from 'multer';
import { z, ZodError } from 'zod';
import { pool, transaction } from './db.js';

const app = express();
const port = Number(process.env.PORT || 4000);
const dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadFolder = path.resolve(dirname, '../uploads');
mkdirSync(uploadFolder, { recursive: true });
const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
const secretKey = new TextEncoder().encode(secret);
const sessionCookie = 'building_session';
const cookieOptions = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'strict',
  path: '/',
  maxAge: 1000 * 60 * 60 * 8,
};

app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' },
  contentSecurityPolicy: {
    directives: {
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
    },
  },
}));
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());
app.use((request, response, next) => {
  const origin = request.get('origin');
  if (origin && new URL(origin).host !== request.get('host')) {
    return response.status(403).json({ error: 'الطلب مرفوض لمصدر غير موثوق.' });
  }
  next();
});

const imageTypes = new Map([['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/webp', '.webp']]);
const imageUpload = multer({
  storage: multer.diskStorage({
    destination: uploadFolder,
    filename: (_request, file, callback) => callback(null, `${randomBytes(18).toString('hex')}${imageTypes.get(file.mimetype)}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => imageTypes.has(file.mimetype)
    ? callback(null, true)
    : callback(new Error('استخدم صورة بصيغة JPG أو PNG أو WebP.')),
});

const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_request, response) => response.status(429).json({ error: 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.' }),
});
const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(100) });
const accountSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().max(254),
  apartment: z.string().trim().max(40).optional().or(z.literal('')),
  role: z.enum(['resident', 'technician']),
});
const passwordSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(12).max(100) });
const ticketSchema = z.object({
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(10).max(3000),
  location: z.string().trim().min(2).max(120),
  category: z.enum(['سباكة', 'كهرباء', 'نجارة', 'نظافة', 'مصاعد', 'أخرى']),
  priority: z.enum(['low', 'normal', 'urgent']).default('normal'),
});
const assignmentSchema = z.object({ technicianId: z.string().uuid() });
const statusSchema = z.object({ status: z.enum(['in_progress']) });
const closeSchema = z.object({ repairSummary: z.string().trim().min(8).max(2000) });

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function issueSession(response, account) {
  const token = await new SignJWT({ role: account.role, sv: account.session_version })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(account.id)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(secretKey);
  response.cookie(sessionCookie, token, cookieOptions);
}

async function authenticate(request, _response, next) {
  try {
    const token = request.cookies[sessionCookie];
    if (!token) throw httpError(401, 'سجّل الدخول للمتابعة.');
    const { payload } = await jwtVerify(token, secretKey);
    const { rows } = await pool.query(
      'SELECT id, name, email, apartment, role, active, must_change_password, session_version FROM accounts WHERE id = $1',
      [payload.sub],
    );
    const account = rows[0];
    if (!account?.active) throw httpError(401, 'الحساب موقوف. تواصل مع المشرف.');
    if (payload.sv !== account.session_version) throw httpError(401, 'انتهت الجلسة. سجّل الدخول مرة أخرى.');
    if (account.must_change_password && !['/api/auth/me', '/api/auth/change-password'].includes(request.path)) {
      throw httpError(403, 'غيّر كلمة المرور أولًا لاستخدام المنصة.');
    }
    request.account = account;
    next();
  } catch (error) {
    next(error.code?.startsWith('ERR_JWT') || error.code?.startsWith('ERR_JWS')
      ? httpError(401, 'انتهت الجلسة. سجّل الدخول مرة أخرى.')
      : error);
  }
}

function allow(...roles) {
  return (request, _response, next) => roles.includes(request.account.role)
    ? next()
    : next(httpError(403, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.'));
}

async function getVisibleTicket(ticketId, account, executor = pool, lock = false) {
  const { rows } = await executor.query(
    `SELECT t.*, r.name AS resident_name, r.apartment AS resident_apartment, tech.name AS technician_name
       FROM tickets t
       JOIN accounts r ON r.id = t.resident_id
       LEFT JOIN accounts tech ON tech.id = t.assigned_to
      WHERE t.id = $1 ${lock ? 'FOR UPDATE OF t' : ''}`,
    [ticketId],
  );
  const ticket = rows[0];
  if (!ticket) throw httpError(404, 'الطلب غير موجود.');
  const permitted = account.role === 'supervisor'
    || (account.role === 'resident' && ticket.resident_id === account.id)
    || (account.role === 'technician' && ticket.assigned_to === account.id);
  if (!permitted) throw httpError(404, 'الطلب غير موجود.');
  return ticket;
}

function presentTicket(ticket, includePrivate = false) {
  return {
    id: ticket.id,
    ticketNumber: ticket.ticket_number,
    title: ticket.title,
    description: ticket.description,
    location: ticket.location,
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    residentName: ticket.resident_name,
    apartment: includePrivate ? ticket.resident_apartment : ticket.resident_apartment,
    technicianName: ticket.technician_name,
    assignedTo: includePrivate ? ticket.assigned_to : undefined,
    photoAvailable: Boolean(ticket.photo_filename),
    repairSummary: ticket.repair_summary,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    closedAt: ticket.closed_at,
  };
}

app.get('/api/health', async (_request, response, next) => {
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch (error) { next(error); }
});

app.get('/api/demo', async (_request, response, next) => {
  try {
    if (process.env.SEED_DEMO !== 'true') return response.json({ enabled: false });
    const { rows } = await pool.query("SELECT role, email FROM accounts WHERE email LIKE '%@building.demo' AND active = TRUE ORDER BY role");
    response.json({ enabled: rows.length === 3, accounts: rows });
  } catch (error) { next(error); }
});

app.post('/api/auth/login', loginLimit, async (request, response, next) => {
  try {
    const data = loginSchema.parse(request.body);
    const { rows } = await pool.query('SELECT * FROM accounts WHERE email = $1', [data.email.toLowerCase()]);
    const account = rows[0];
    const valid = account && await bcrypt.compare(data.password, account.password_hash);
    if (!valid || !account.active) throw httpError(401, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    await issueSession(response, account);
    response.json({ account: { id: account.id, name: account.name, email: account.email, role: account.role, apartment: account.apartment, mustChangePassword: account.must_change_password } });
  } catch (error) { next(error); }
});

app.post('/api/auth/logout', (_request, response) => {
  response.clearCookie(sessionCookie, { ...cookieOptions, maxAge: undefined });
  response.status(204).end();
});

app.get('/api/auth/me', authenticate, (request, response) => {
  const { id, name, email, apartment, role, must_change_password } = request.account;
  response.json({ account: { id, name, email, apartment, role, must_change_password } });
});

app.post('/api/auth/change-password', authenticate, async (request, response, next) => {
  try {
    const data = passwordSchema.parse(request.body);
    const { rows } = await pool.query('SELECT password_hash FROM accounts WHERE id = $1', [request.account.id]);
    if (!await bcrypt.compare(data.currentPassword, rows[0].password_hash)) throw httpError(400, 'كلمة المرور الحالية غير صحيحة.');
    const passwordHash = await bcrypt.hash(data.newPassword, 12);
    const updated = await pool.query(
      'UPDATE accounts SET password_hash = $1, must_change_password = FALSE, session_version = session_version + 1 WHERE id = $2 RETURNING id, role, session_version',
      [passwordHash, request.account.id],
    );
    await issueSession(response, updated.rows[0]);
    response.json({ message: 'تم تغيير كلمة المرور.' });
  } catch (error) { next(error); }
});

app.get('/api/accounts/technicians', authenticate, allow('supervisor'), async (_request, response, next) => {
  try {
    const { rows } = await pool.query("SELECT id, name FROM accounts WHERE role = 'technician' AND active = TRUE ORDER BY name");
    response.json({ technicians: rows });
  } catch (error) { next(error); }
});

app.get('/api/accounts', authenticate, allow('supervisor'), async (_request, response, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.name, a.email, a.apartment, a.role, a.active, a.must_change_password,
              COUNT(t.id) FILTER (WHERE t.status <> 'closed')::int AS open_tickets
         FROM accounts a LEFT JOIN tickets t ON t.assigned_to = a.id
        WHERE a.role IN ('resident', 'technician') GROUP BY a.id ORDER BY a.role, a.name`,
    );
    response.json({ accounts: rows });
  } catch (error) { next(error); }
});

app.post('/api/accounts', authenticate, allow('supervisor'), async (request, response, next) => {
  try {
    const data = accountSchema.parse(request.body);
    const temporaryPassword = randomBytes(12).toString('base64url');
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const { rows } = await pool.query(
      `INSERT INTO accounts (name, email, apartment, role, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING id, name, email, apartment, role, active, must_change_password`,
      [data.name, data.email.toLowerCase(), data.apartment || null, data.role, passwordHash],
    );
    response.status(201).json({ account: rows[0], temporaryPassword });
  } catch (error) { next(error.code === '23505' ? httpError(409, 'يوجد حساب بهذا البريد الإلكتروني.') : error); }
});

app.post('/api/accounts/:accountId/reset-password', authenticate, allow('supervisor'), async (request, response, next) => {
  try {
    const temporaryPassword = randomBytes(12).toString('base64url');
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const result = await pool.query(
      "UPDATE accounts SET password_hash = $1, must_change_password = TRUE, session_version = session_version + 1 WHERE id = $2 AND role IN ('resident', 'technician')",
      [passwordHash, request.params.accountId],
    );
    if (!result.rowCount) throw httpError(404, 'الحساب غير موجود.');
    response.json({ temporaryPassword });
  } catch (error) { next(error); }
});

app.patch('/api/accounts/:accountId/active', authenticate, allow('supervisor'), async (request, response, next) => {
  try {
    const { active } = z.object({ active: z.boolean() }).parse(request.body);
    const { rows } = await pool.query(
      "UPDATE accounts SET active = $1, session_version = session_version + 1 WHERE id = $2 AND role IN ('resident', 'technician') RETURNING id, active, role",
      [active, request.params.accountId],
    );
    if (!rows[0]) throw httpError(404, 'الحساب غير موجود.');
    response.json({ account: rows[0] });
  } catch (error) { next(error); }
});

app.get('/api/tickets', authenticate, async (request, response, next) => {
  try {
    const conditions = [];
    const values = [];
    if (request.account.role === 'resident') {
      values.push(request.account.id);
      conditions.push(`t.resident_id = $${values.length}`);
    } else if (request.account.role === 'technician') {
      values.push(request.account.id);
      conditions.push(`t.assigned_to = $${values.length}`);
    }
    if (request.query.status && ['new', 'assigned', 'in_progress', 'closed'].includes(request.query.status)) {
      values.push(request.query.status);
      conditions.push(`t.status = $${values.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(
      `SELECT t.*, r.name AS resident_name, r.apartment AS resident_apartment, tech.name AS technician_name
         FROM tickets t JOIN accounts r ON r.id = t.resident_id
         LEFT JOIN accounts tech ON tech.id = t.assigned_to ${where}
        ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT 100`,
      values,
    );
    response.json({ tickets: rows.map((ticket) => presentTicket(ticket, request.account.role === 'supervisor')) });
  } catch (error) { next(error); }
});

app.post('/api/tickets', authenticate, allow('resident'), imageUpload.single('photo'), async (request, response, next) => {
  try {
    const data = ticketSchema.parse(request.body);
    const ticket = await transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO tickets (title, description, location, category, priority, resident_id, photo_filename)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [data.title, data.description, data.location, data.category, data.priority, request.account.id, request.file?.filename || null],
      );
      const created = rows[0];
      await client.query(
        "INSERT INTO ticket_events (ticket_id, actor_id, event_type, details) VALUES ($1, $2, 'created', $3)",
        [created.id, request.account.id, JSON.stringify({ title: created.title })],
      );
      return created;
    });
    response.status(201).json({ ticket: { id: ticket.id, ticketNumber: ticket.ticket_number, status: ticket.status } });
  } catch (error) {
    if (request.file) await import('node:fs/promises').then(({ unlink }) => unlink(request.file.path).catch(() => {}));
    next(error);
  }
});

app.get('/api/tickets/:ticketId', authenticate, async (request, response, next) => {
  try {
    const ticket = await getVisibleTicket(request.params.ticketId, request.account);
    const { rows: events } = await pool.query(
      `SELECT e.event_type,
              CASE WHEN e.event_type = 'assigned' THEN
                (e.details - 'from' - 'to') || jsonb_build_object(
                  'previousTechnician', previous_tech.name,
                  'newTechnician', next_tech.name
                )
              ELSE e.details END AS details,
              e.created_at, a.name AS actor_name
         FROM ticket_events e JOIN accounts a ON a.id = e.actor_id
         LEFT JOIN accounts previous_tech ON previous_tech.id = CASE WHEN e.event_type = 'assigned' AND e.details->>'from' IS NOT NULL THEN (e.details->>'from')::UUID END
         LEFT JOIN accounts next_tech ON next_tech.id = CASE WHEN e.event_type = 'assigned' AND e.details->>'to' IS NOT NULL THEN (e.details->>'to')::UUID END
        WHERE e.ticket_id = $1 ORDER BY e.created_at ASC, e.id ASC`,
      [ticket.id],
    );
    response.json({ ticket: presentTicket(ticket, request.account.role === 'supervisor'), events });
  } catch (error) { next(error); }
});

app.get('/api/tickets/:ticketId/photo', authenticate, async (request, response, next) => {
  try {
    const ticket = await getVisibleTicket(request.params.ticketId, request.account);
    if (!ticket.photo_filename) throw httpError(404, 'لا توجد صورة مرفقة.');
    const photoPath = path.join(uploadFolder, path.basename(ticket.photo_filename));
    if (!existsSync(photoPath)) {
      const demoPath = path.resolve(dirname, '../../client/public/images/water-leak-demo.png');
      if (ticket.photo_filename === 'water-leak-demo.png' && existsSync(demoPath)) return response.sendFile(demoPath);
      throw httpError(404, 'الصورة غير متاحة.');
    }
    response.type(path.extname(photoPath));
    createReadStream(photoPath).pipe(response);
  } catch (error) { next(error); }
});

app.post('/api/tickets/:ticketId/assign', authenticate, allow('supervisor'), async (request, response, next) => {
  try {
    const { technicianId } = assignmentSchema.parse(request.body);
    const ticket = await transaction(async (client) => {
      const current = await getVisibleTicket(request.params.ticketId, request.account, client, true);
      if (current.status === 'closed') throw httpError(409, 'لا يمكن إعادة إسناد طلب مغلق.');
      const { rows: techRows } = await client.query(
        "SELECT id FROM accounts WHERE id = $1 AND role = 'technician' AND active = TRUE",
        [technicianId],
      );
      if (!techRows[0]) throw httpError(400, 'اختر فنيًا لديه حساب نشط.');
      const status = current.status === 'new' ? 'assigned' : current.status;
      const { rows } = await client.query(
        'UPDATE tickets SET assigned_to = $1, status = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
        [technicianId, status, current.id],
      );
      await client.query(
        "INSERT INTO ticket_events (ticket_id, actor_id, event_type, details) VALUES ($1, $2, 'assigned', $3)",
        [current.id, request.account.id, JSON.stringify({ from: current.assigned_to, to: technicianId, statusFrom: current.status, statusTo: status })],
      );
      return rows[0];
    });
    response.json({ ticket: { id: ticket.id, status: ticket.status } });
  } catch (error) { next(error); }
});

app.patch('/api/tickets/:ticketId/status', authenticate, allow('technician'), async (request, response, next) => {
  try {
    const { status } = statusSchema.parse(request.body);
    const ticket = await transaction(async (client) => {
      const current = await getVisibleTicket(request.params.ticketId, request.account, client, true);
      if (!['assigned', 'in_progress'].includes(current.status)) throw httpError(409, 'هذا الطلب لا يقبل تحديث الحالة.');
      const { rows } = await client.query('UPDATE tickets SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *', [status, current.id]);
      await client.query(
        "INSERT INTO ticket_events (ticket_id, actor_id, event_type, details) VALUES ($1, $2, 'status_changed', $3)",
        [current.id, request.account.id, JSON.stringify({ from: current.status, to: status })],
      );
      return rows[0];
    });
    response.json({ ticket: { id: ticket.id, status: ticket.status } });
  } catch (error) { next(error); }
});

app.post('/api/tickets/:ticketId/close', authenticate, allow('technician'), async (request, response, next) => {
  try {
    const { repairSummary } = closeSchema.parse(request.body);
    const ticket = await transaction(async (client) => {
      const current = await getVisibleTicket(request.params.ticketId, request.account, client, true);
      if (current.status === 'closed') throw httpError(409, 'هذا الطلب مغلق بالفعل.');
      const { rows } = await client.query(
        "UPDATE tickets SET status = 'closed', repair_summary = $1, closed_at = NOW(), updated_at = NOW() WHERE id = $2 RETURNING *",
        [repairSummary, current.id],
      );
      await client.query(
        "INSERT INTO ticket_events (ticket_id, actor_id, event_type, details) VALUES ($1, $2, 'closed', $3)",
        [current.id, request.account.id, JSON.stringify({ from: current.status, to: 'closed', repairSummary })],
      );
      return rows[0];
    });
    response.json({ ticket: { id: ticket.id, status: ticket.status } });
  } catch (error) { next(error); }
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.resolve(dirname, '../../client/dist'), { index: false, maxAge: '1h' }));
  app.get('/{*path}', (request, response, next) => request.path.startsWith('/api/')
    ? next()
    : response.sendFile(path.resolve(dirname, '../../client/dist/index.html')));
}

app.use((error, _request, response, _next) => {
  if (error instanceof ZodError) return response.status(400).json({ error: error.issues[0]?.message || 'راجع البيانات المدخلة.' });
  if (error instanceof multer.MulterError || error.message === 'Unexpected field') return response.status(400).json({ error: 'ارفق صورة واحدة بحجم لا يتجاوز ٥ ميجابايت.' });
  if (error.message === 'استخدم صورة بصيغة JPG أو PNG أو WebP.') return response.status(400).json({ error: error.message });
  if (error.status) return response.status(error.status).json({ error: error.message });
  if (error.code === '23505') return response.status(409).json({ error: 'القيمة مسجلة بالفعل.' });
  console.error(error);
  response.status(500).json({ error: 'حصل خطأ داخلي. حاول مرة أخرى.' });
});

app.listen(port, () => console.log(`Building maintenance API listening on port ${port}`));
