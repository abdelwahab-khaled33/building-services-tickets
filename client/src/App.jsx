import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowDownLeft, ArrowRight, Bell, Building2, Check, CheckCheck, ChevronDown,
  ClipboardList, Clock3, DoorOpen, FilePlus2, HardHat, ImagePlus, KeyRound, LogOut,
  Menu, Moon, MoreHorizontal, Plus, Search, ShieldCheck, Sun, UserRound, UsersRound, Wrench, X,
} from 'lucide-react';

const roleLabels = { resident: 'ساكن', supervisor: 'مشرف المبنى', technician: 'فني الصيانة' };
const statusLabels = { new: 'جديد', assigned: 'تم الإسناد', in_progress: 'قيد التنفيذ', closed: 'مغلق' };
const priorityLabels = { low: 'منخفضة', normal: 'عادية', urgent: 'عاجلة' };
const eventLabels = { created: 'تم فتح الطلب', assigned: 'تم إسناد الطلب', status_changed: 'تغيّرت الحالة', closed: 'اكتمل الإصلاح' };
const demoPassword = 'BuildingDemo2026!';

async function api(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'تعذر إكمال الطلب.');
  return payload;
}

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('building-theme') || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#16241f' : '#f3efe5');
    localStorage.setItem('building-theme', theme);
  }, [theme]);
  return [theme, () => setTheme((current) => current === 'light' ? 'dark' : 'light')];
}

function Brand({ compact = false }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}>
    <img src="/images/maintenance-logo.png" alt="" />
    {!compact && <span>صيانة <b>المبنى</b><small>خدمات المبنى بين إيديك</small></span>}
  </div>;
}

function ThemeButton({ theme, toggle }) {
  return <button className="icon-button" onClick={toggle} title={theme === 'light' ? 'الوضع الداكن' : 'الوضع الفاتح'} aria-label={theme === 'light' ? 'تفعيل الوضع الداكن' : 'تفعيل الوضع الفاتح'}>
    {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
  </button>;
}

function Login({ theme, toggle, onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [demo, setDemo] = useState({ enabled: false, accounts: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api('/api/demo').then(setDemo).catch(() => {}); }, []);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onLogin(email, password); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const quickLogin = (account) => { setEmail(account.email); setPassword(demoPassword); };

  return <main className="login-page">
    <section className="login-visual" aria-label="مدخل المبنى">
      <img src="/images/building-entry.png" alt="مدخل مبنى سكني" />
      <div className="visual-overlay" />
      <div className="visual-brand"><Brand /></div>
      <div className="visual-copy"><span className="eyebrow">كل حاجة تحت السيطرة</span><h1>بيتك بخير،<br />وإحنا متابعين.</h1><p>من أول بلاغ لحد آخر لمسة في الإصلاح، كل خطوة واضحة.</p></div>
      <span className="visual-caption">خدمات مبنى النخيل السكني</span>
    </section>
    <section className="login-panel">
      <header className="login-top"><Brand compact /><ThemeButton theme={theme} toggle={toggle} /></header>
      <div className="login-content">
        <span className="eyebrow eyebrow-green">أهلًا بيك</span><h2>سجّل دخولك</h2><p className="muted">استخدم بيانات حسابك لمتابعة خدمات المبنى.</p>
        <form className="login-form" onSubmit={submit}>
          <label>البريد الإلكتروني<input autoComplete="username" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>كلمة المرور<input autoComplete="current-password" type="password" placeholder="••••••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-full" disabled={busy}>{busy ? 'جارٍ تسجيل الدخول…' : 'دخول للحساب'}<ArrowRight size={17} /></button>
        </form>
        {demo.enabled && <div className="demo-login"><div className="demo-heading"><span>جرّب المنصة</span><small>ديمو تفاعلي · اختار دور</small></div><div className="demo-roles">{demo.accounts.map((account) => <button key={account.role} className="demo-role" onClick={() => quickLogin(account)}><span className="demo-role-icon">{account.role === 'resident' ? <UserRound size={17} /> : account.role === 'supervisor' ? <ShieldCheck size={17} /> : <Wrench size={17} />}</span><span>{roleLabels[account.role]}<small>{account.email}</small></span><ArrowDownLeft size={15} /></button>)}</div><small className="demo-note">الحسابات دي للتجربة فقط. بيانات التشغيل الفعلي منفصلة.</small></div>}
      </div>
      <footer className="login-footer"><ShieldCheck size={14} /><span>بياناتك محفوظة بأمان داخل حساب المبنى</span><span>© ٢٠٢٦</span></footer>
    </section>
  </main>;
}

function App() {
  const [theme, toggleTheme] = useTheme();
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [activeView, setActiveView] = useState('tickets');
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [changePassword, setChangePassword] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const refresh = useCallback(async () => {
    if (!account) return;
    const results = await Promise.all([api('/api/tickets'), account.role === 'supervisor' ? api('/api/accounts') : Promise.resolve({ accounts: [] })]);
    setTickets(results[0].tickets); setAccounts(results[1].accounts || []);
  }, [account]);

  useEffect(() => { api('/api/auth/me').then(({ account: current }) => { setAccount(current); setChangePassword(current.must_change_password); }).catch(() => {}).finally(() => setLoading(false)); }, []);
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  useEffect(() => { if (!notice) return undefined; const timer = setTimeout(() => setNotice(''), 4200); return () => clearTimeout(timer); }, [notice]);

  const login = async (email, password) => {
    const result = await api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    setAccount({ ...result.account, must_change_password: result.account.mustChangePassword }); setChangePassword(result.account.mustChangePassword); setActiveView('tickets'); setError('');
  };
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }); setAccount(null); setTickets([]); setAccounts([]); setSelectedTicket(null); };
  const action = async (callback, success) => {
    setError('');
    try { await callback(); await refresh(); if (selectedTicket?.ticket?.id) await openTicket(selectedTicket.ticket.id); if (success) setNotice(success); }
    catch (e) { setError(e.message); }
  };
  const openTicket = async (id) => { try { const result = await api(`/api/tickets/${id}`); setSelectedTicket(result); } catch (e) { setError(e.message); setSelectedTicket(null); } };

  if (loading) return <div className="page-loading"><Brand /><span className="loading-dot" /></div>;
  if (!account) return <Login theme={theme} toggle={toggleTheme} onLogin={login} />;

  const navItems = account.role === 'supervisor'
    ? [{ id: 'tickets', label: 'طلبات الصيانة', icon: ClipboardList }, { id: 'accounts', label: 'إدارة الحسابات', icon: UsersRound }]
    : account.role === 'technician'
      ? [{ id: 'tickets', label: 'أعمالي', icon: HardHat }]
      : [{ id: 'tickets', label: 'طلباتي', icon: ClipboardList }];
  const openTickets = tickets.filter((ticket) => ticket.status !== 'closed').length;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Brand /><button className="icon-button sidebar-close" onClick={() => setMobileMenu(false)} aria-label="إغلاق القائمة"><X size={18} /></button></div>
      <div className="building-switch"><span className="building-mark"><Building2 size={19} /></span><span>مبنى النخيل<small>المبنى الحالي</small></span><ChevronDown size={15} /></div>
      <span className="nav-caption">القائمة الرئيسية</span>
      <nav className="main-nav" aria-label="القائمة الرئيسية">{navItems.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${activeView === id ? 'nav-active' : ''}`} onClick={() => { setActiveView(id); setSelectedTicket(null); setMobileMenu(false); }}><Icon size={19} /><span>{label}</span>{id === 'tickets' && openTickets > 0 && <small>{openTickets}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><span className="help-icon"><Wrench size={17} /></span><b>محتاج مساعدة؟</b><p>تواصل مع مشرف المبنى للمساعدة في أي وقت.</p></div><div className="sidebar-meta">منصة صيانة المبنى <span>نسخة ١.٠</span></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(true)} aria-label="فتح القائمة"><Menu size={20} /></button><div className="breadcrumb"><span>مبنى النخيل</span><span className="breadcrumb-separator">/</span><b>{activeView === 'accounts' ? 'إدارة الحسابات' : roleLabels[account.role]}</b></div><div className="topbar-actions"><button className="icon-button topbar-theme" onClick={toggleTheme} aria-label="تغيير المظهر">{theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}</button><span className="topbar-divider" /><button className="user-menu" onClick={logout} title="تسجيل الخروج"><span className="user-avatar">{account.name?.[0]}</span><span className="user-info"><b>{account.name}</b><small>{roleLabels[account.role]}</small></span><LogOut size={16} /></button></div></header>
      <main className="content">
        {account.must_change_password && <div className="banner-info"><KeyRound size={18} /><span>كلمة المرور مؤقتة. غيّرها الآن لتأمين حسابك.</span><button className="text-button" onClick={() => setChangePassword(true)}>تغيير كلمة المرور</button></div>}
        {notice && <div className="toast toast-success" role="status"><Check size={16} />{notice}<button onClick={() => setNotice('')} aria-label="إخفاء التنبيه"><X size={15} /></button></div>}
        {error && <div className="toast toast-error" role="alert"><Activity size={16} />{error}<button onClick={() => setError('')} aria-label="إخفاء التنبيه"><X size={15} /></button></div>}
        {activeView === 'accounts' ? <AccountsView accounts={accounts} onChanged={(success) => action(refresh, success)} onError={setError} /> : selectedTicket?.create ? <TicketsView tickets={tickets} role={account.role} onOpen={openTicket} onCreate={() => setSelectedTicket({ create: true })} /> : selectedTicket ? <TicketDetail data={selectedTicket} account={account} onBack={() => setSelectedTicket(null)} onAction={action} onError={setError} /> : <TicketsView tickets={tickets} role={account.role} onOpen={openTicket} onCreate={() => setSelectedTicket({ create: true })} />}
      </main>
      <footer className="workspace-footer"><span>مبنى النخيل السكني</span><span><span className="online-dot" /> النظام يعمل بشكل طبيعي</span><span>© صيانة المبنى ٢٠٢٦</span></footer>
    </div>
    {mobileMenu && <button className="mobile-scrim" onClick={() => setMobileMenu(false)} aria-label="إغلاق القائمة" />}
    {selectedTicket?.create && <Modal title="طلب صيانة جديد" onClose={() => setSelectedTicket(null)}><CreateTicket onCancel={() => setSelectedTicket(null)} onSubmit={(form) => action(async () => { const body = new FormData(); Object.entries(form).forEach(([key, value]) => { if (value) body.append(key, value); }); const result = await api('/api/tickets', { method: 'POST', body }); setSelectedTicket(null); await refresh(); setNotice(`تم إرسال الطلب رقم ${result.ticket.ticketNumber}.`); }, '')} onError={setError} /></Modal>}
    {changePassword && <Modal title="تأمين الحساب" onClose={() => setChangePassword(false)}><PasswordChange onDone={async () => { setChangePassword(false); setAccount((current) => ({ ...current, must_change_password: false })); setNotice('تم تغيير كلمة المرور.'); }} onError={setError} /></Modal>}
  </div>;
}

function TicketsView({ tickets, role, onOpen, onCreate }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const visible = useMemo(() => tickets.filter((ticket) => (filter === 'all' || ticket.status === filter) && `${ticket.title} ${ticket.location} ${ticket.ticketNumber}`.toLowerCase().includes(search.toLowerCase())), [tickets, filter, search]);
  const counts = { total: tickets.length, open: tickets.filter((t) => t.status !== 'closed').length, closed: tickets.filter((t) => t.status === 'closed').length };
  const heading = role === 'supervisor' ? 'طلبات المبنى' : role === 'technician' ? 'أعمالي' : 'طلبات الصيانة';
  const intro = role === 'supervisor' ? 'تابع البلاغات ووزّع المهام على فريق الصيانة.' : role === 'technician' ? 'المهام المسندة إليك ومتابعة حالة كل طلب.' : 'قدّم بلاغًا وتابع كل خطوة لحد ما المشكلة تتحل.';
  return <>
    <section className="page-heading"><div><span className="eyebrow eyebrow-green">نظرة عامة</span><h1>{heading}</h1><p>{intro}</p></div>{role === 'resident' && <button className="button button-primary" onClick={onCreate}><Plus size={18} />طلب صيانة جديد</button>}</section>
    <section className="stats-row" aria-label="ملخص الطلبات"><Stat icon={ClipboardList} label="إجمالي الطلبات" value={counts.total} detail="في سجلك" tone="sage" /><Stat icon={Clock3} label="طلبات مفتوحة" value={counts.open} detail="تحتاج متابعة" tone="sand" /><Stat icon={CheckCheck} label="طلبات مكتملة" value={counts.closed} detail="تم إصلاحها" tone="green" /></section>
    <section className="section-heading"><div><h2>كل الطلبات</h2><p>تابع الحالة والتحديثات الأخيرة</p></div><div className="list-tools"><label className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث عن طلب…" aria-label="ابحث عن طلب" /></label><select aria-label="تصفية حسب الحالة" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">كل الحالات</option><option value="new">جديد</option><option value="assigned">تم الإسناد</option><option value="in_progress">قيد التنفيذ</option><option value="closed">مغلق</option></select></div></section>
    {visible.length ? <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>الطلب</th><th>الموقع</th>{role !== 'resident' && <th>الساكن</th>}<th>الأولوية</th><th>الحالة</th><th>آخر تحديث</th><th><span className="sr-only">تفاصيل</span></th></tr></thead><tbody>{visible.map((ticket) => <tr key={ticket.id} onClick={() => onOpen(ticket.id)} tabIndex="0" onKeyDown={(e) => e.key === 'Enter' && onOpen(ticket.id)}><td><span className="ticket-cell"><span className={`ticket-icon ${ticket.category === 'سباكة' ? 'ticket-icon-water' : ''}`}><Wrench size={17} /></span><span><b>{ticket.title}</b><small>#{ticket.ticketNumber} · {ticket.category}</small></span></span></td><td>{ticket.location}</td>{role !== 'resident' && <td>{ticket.residentName}<small className="table-subline">{ticket.apartment}</small></td>}<td><span className={`priority-tag priority-${ticket.priority}`}>{ticket.priority === 'urgent' && <span className="priority-dot" />}{priorityLabels[ticket.priority]}</span></td><td><StatusBadge status={ticket.status} /></td><td>{formatDate(ticket.updatedAt)}</td><td><button className="row-action" aria-label={`تفاصيل الطلب ${ticket.ticketNumber}`}><ArrowDownLeft size={16} /></button></td></tr>)}</tbody></table></div> : <EmptyState role={role} onCreate={onCreate} />}
    <div className="table-footnote"><span>عرض {visible.length} من {tickets.length} طلب</span><span>آخر تحديث تلقائي عند فتح الصفحة</span></div>
  </>;
}

function Stat({ icon: Icon, label, value, detail, tone }) {
  return <article className="stat-card"><span className={`stat-icon stat-${tone}`}><Icon size={19} /></span><div className="stat-copy"><span>{label}</span><b>{value}</b></div><small>{detail}</small></article>;
}

function StatusBadge({ status }) { return <span className={`status-badge status-${status}`}><i />{statusLabels[status] || status}</span>; }

function EmptyState({ role, onCreate }) {
  return <div className="empty-state"><span className="empty-icon"><ClipboardList size={26} /></span><h3>مفيش طلبات هنا لسه</h3><p>{role === 'resident' ? 'أول ما تلاحظ عطل، سجّل بلاغ وهنتابع معاك.' : 'الطلبات الجديدة هتظهر هنا أول ما تتسجل.'}</p>{role === 'resident' && <button className="button button-primary" onClick={onCreate}><Plus size={17} />إنشاء أول طلب</button>}</div>;
}

function TicketDetail({ data, account, onBack, onAction, onError }) {
  const [details, setDetails] = useState(data);
  const [technicians, setTechnicians] = useState([]);
  const [summary, setSummary] = useState('');
  const [assignment, setAssignment] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/tickets/${data.ticket.id}`).then(setDetails).catch((e) => onError(e.message)); }, [data.ticket.id]);
  useEffect(() => { setDetails(data); }, [data]);
  useEffect(() => { if (account.role === 'supervisor' && data.ticket.status !== 'closed') api('/api/accounts/technicians').then(({ technicians: list }) => { setTechnicians(list); setAssignment(data.ticket.assignedTo || ''); }).catch((e) => onError(e.message)); }, [account.role, data.ticket.id, data.ticket.status]);
  const ticket = details.ticket;
  const commit = async (callback, message) => { setBusy(true); await onAction(callback, message); setBusy(false); };
  const photoUrl = `/api/tickets/${ticket.id}/photo`;
  return <>
    <button className="back-link" onClick={onBack}><ArrowRight size={17} />الرجوع للطلبات</button>
    <div className="detail-title"><div><div className="detail-kicker"><span>#{ticket.ticketNumber}</span><span className="detail-dot" /><span>{ticket.category}</span><span className="detail-dot" />{formatDate(ticket.createdAt)}</div><h1>{ticket.title}</h1><div className="detail-status"><StatusBadge status={ticket.status} /><span className={`priority-tag priority-${ticket.priority}`}>{priorityLabels[ticket.priority]}</span></div></div></div>
    <div className="detail-grid"><section className="detail-main">
      <article className="detail-card"><div className="card-title"><h2>تفاصيل البلاغ</h2><MoreHorizontal size={19} /></div><p className="description-text">{ticket.description}</p><div className="detail-facts"><div><span>الموقع</span><b>{ticket.location}</b></div><div><span>الساكن</span><b>{ticket.residentName}{ticket.apartment ? ` · ${ticket.apartment}` : ''}</b></div><div><span>الفني المسؤول</span><b>{ticket.technicianName || 'لم يتم الإسناد بعد'}</b></div><div><span>تاريخ البلاغ</span><b>{formatDate(ticket.createdAt)}</b></div></div></article>
      {ticket.photoAvailable && <article className="detail-card photo-card"><div className="card-title"><div><h2>صورة من الساكن</h2><p>مرفقة مع البلاغ</p></div><ImagePlus size={19} /></div><img src={photoUrl} alt={`صورة توضح ${ticket.title}`} /></article>}
      {ticket.repairSummary && <article className="repair-summary"><span className="repair-check"><CheckCheck size={18} /></span><div><h2>ملخص الإصلاح</h2><p>{ticket.repairSummary}</p></div></article>}
      <article className="detail-card timeline-card"><div className="card-title"><div><h2>سجل الطلب</h2><p>كل خطوة مسجلة بوقتها وصاحبها</p></div><Activity size={18} /></div><ol className="timeline">{details.events?.map((event, index) => <li key={`${event.event_type}-${index}`} className={index === 0 ? 'timeline-first' : ''}><span className="timeline-marker">{event.event_type === 'closed' ? <Check size={13} /> : event.event_type === 'assigned' ? <HardHat size={13} /> : <Activity size={13} />}</span><div><b>{eventLabels[event.event_type]}</b><p>{eventDescription(event)} <strong>{event.actor_name}</strong></p><time>{formatDate(event.created_at, true)}</time></div></li>)}</ol></article>
    </section><aside className="detail-side">
      {account.role === 'supervisor' && ticket.status !== 'closed' && <article className="action-card"><span className="action-card-icon"><HardHat size={18} /></span><h2>إسناد لفني</h2><p>اختار فني من الفريق ليتولى إصلاح المشكلة.</p><select aria-label="اختر الفني" value={assignment} onChange={(e) => setAssignment(e.target.value)}><option value="">اختار فنيًا نشطًا</option>{technicians.map((tech) => <option value={tech.id} key={tech.id}>{tech.name}</option>)}</select><button className="button button-primary button-full" disabled={busy || !assignment} onClick={() => commit(() => api(`/api/tickets/${ticket.id}/assign`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ technicianId: assignment }) }), 'تم تحديث الإسناد.')}>{ticket.assignedTo ? 'تحديث الإسناد' : 'إسناد الطلب'}<ArrowRight size={16} /></button></article>}
      {account.role === 'technician' && ticket.status !== 'closed' && <article className="action-card"><span className="action-card-icon"><Wrench size={18} /></span><h2>تحديث حالة الطلب</h2><p>ابدأ العمل أو سجّل ملخص الإصلاح عند الانتهاء.</p>{ticket.status === 'assigned' && <button className="button button-primary button-full" disabled={busy} onClick={() => commit(() => api(`/api/tickets/${ticket.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'in_progress' }) }), 'تم بدء تنفيذ الطلب.')}>بدء التنفيذ<ArrowRight size={16} /></button>}{['assigned', 'in_progress'].includes(ticket.status) && <label className="summary-label">ملخص الإصلاح<textarea rows="4" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="اكتب وصفًا مختصرًا للي تم…" /></label>}<button className="button button-primary button-full" disabled={busy || summary.trim().length < 8} onClick={() => commit(() => api(`/api/tickets/${ticket.id}/close`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repairSummary: summary }) }), 'تم إغلاق الطلب وتسجيل الإصلاح.')}>{busy ? 'جارٍ الحفظ…' : 'إغلاق الطلب'}<Check size={16} /></button></article>}
      <article className="detail-meta"><h3>معلومات الطلب</h3><div><span>رقم الطلب</span><b>#{ticket.ticketNumber}</b></div><div><span>الأولوية</span><b>{priorityLabels[ticket.priority]}</b></div><div><span>آخر تحديث</span><b>{formatDate(ticket.updatedAt)}</b></div><div><span>رقم الطلب</span><b>#{ticket.ticketNumber}</b></div></article>
      <div className="privacy-note"><ShieldCheck size={16} /><span>تفاصيل البلاغ والصورة ظاهرة للمستخدمين المصرح لهم فقط.</span></div>
    </aside></div>
  </>;
}

function AccountsView({ accounts, onChanged, onError }) {
  const [showCreate, setShowCreate] = useState(false);
  const [credentials, setCredentials] = useState(null);
  const [busy, setBusy] = useState(false);
  const createAccount = async (data) => {
    setBusy(true);
    try { const result = await api('/api/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); setCredentials({ name: result.account.name, password: result.temporaryPassword }); setShowCreate(false); await onChanged('تم إنشاء الحساب.'); }
    catch (e) { onError(e.message); }
    finally { setBusy(false); }
  };
  const toggleActive = async (user) => {
    try { await api(`/api/accounts/${user.id}/active`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: !user.active }) }); await onChanged(user.active ? 'تم إيقاف الحساب.' : 'تم تفعيل الحساب.'); }
    catch (e) { onError(e.message); }
  };
  const resetPassword = async (user) => {
    try { const result = await api(`/api/accounts/${user.id}/reset-password`, { method: 'POST' }); setCredentials({ name: user.name, password: result.temporaryPassword }); }
    catch (e) { onError(e.message); }
  };
  return <>
    <section className="page-heading"><div><span className="eyebrow eyebrow-green">فريق المبنى</span><h1>إدارة الحسابات</h1><p>أضف السكان والفنيين وتابع حسابات الوصول.</p></div><button className="button button-primary" onClick={() => setShowCreate(true)}><Plus size={18} />إضافة حساب</button></section>
    <div className="account-note"><KeyRound size={17} /><span>الحساب الجديد يحصل على كلمة مرور مؤقتة. سلّمها لصاحب الحساب مباشرةً، وسيغيّرها عند أول دخول.</span></div>
    {accounts.length ? (
      <div className="accounts-grid">
        {accounts.map((user) => (
          <article key={user.id} className={`account-card ${!user.active ? 'account-disabled' : ''}`}>
            <div className="account-card-top">
              <span className={`account-avatar avatar-${user.role}`}>
                {user.role === 'resident' ? <UserRound size={19} /> : <Wrench size={19} />}
              </span>
              <div className="account-name"><b>{user.name}</b><small>{roleLabels[user.role]}</small></div>
              <span className={`account-state ${user.active ? 'active' : 'inactive'}`}><i />{user.active ? 'نشط' : 'موقوف'}</span>
            </div>
            <div className="account-contact">{user.email}</div>
            {user.apartment && <div className="account-detail">{user.apartment}</div>}
            {user.open_tickets > 0 && <div className="account-open-work"><ClipboardList size={15} />{user.open_tickets} طلب مفتوح</div>}
            <div className="account-actions">
              <button onClick={() => resetPassword(user)}><KeyRound size={15} />إعادة ضبط كلمة المرور</button>
              <button onClick={() => toggleActive(user)}>{user.active ? <X size={15} /> : <Check size={15} />}{user.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</button>
            </div>
          </article>
        ))}
      </div>
    ) : <EmptyState role="supervisor" />}
    {showCreate && <Modal title="إضافة حساب جديد" onClose={() => setShowCreate(false)}><AccountForm busy={busy} onCancel={() => setShowCreate(false)} onSubmit={createAccount} /></Modal>}
    {credentials && <Modal title="بيانات الدخول المؤقتة" onClose={() => setCredentials(null)}><div className="credential-panel"><span className="credential-icon"><Check size={20} /></span><h3>الحساب جاهز</h3><p>سلّم بيانات الدخول دي إلى <b>{credentials.name}</b> مباشرةً.</p><label>كلمة المرور المؤقتة<div className="copy-value"><code dir="ltr">{credentials.password}</code><button onClick={() => navigator.clipboard?.writeText(credentials.password).then(() => {})} aria-label="نسخ كلمة المرور">نسخ</button></div></label><small>ستُطلب منه كلمة مرور جديدة عند أول دخول.</small></div><button className="button button-primary button-full modal-bottom" onClick={() => setCredentials(null)}>تم، إغلاق</button></Modal>}
  </>;
}

function CreateTicket({ onCancel, onSubmit, onError }) {
  const [form, setForm] = useState({ title: '', description: '', location: '', category: 'سباكة', priority: 'normal', photo: null });
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <form className="ticket-form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSubmit(form); setBusy(false); }}>
    <p className="modal-intro">اكتب تفاصيل واضحة عشان نقدر نساعدك أسرع.</p>
    <label>عنوان المشكلة<input autoFocus minLength="5" maxLength="140" value={form.title} onChange={(e) => change('title', e.target.value)} placeholder="مثال: تسريب تحت حوض المطبخ" required /></label>
    <label>وصف المشكلة<textarea rows="4" minLength="10" maxLength="3000" value={form.description} onChange={(e) => change('description', e.target.value)} placeholder="اشرح المشكلة وإمتى بدأت…" required /></label>
    <div className="form-two"><label>الموقع<input maxLength="120" value={form.location} onChange={(e) => change('location', e.target.value)} placeholder="شقة ٣٠٢ · المطبخ" required /></label><label>نوع المشكلة<select value={form.category} onChange={(e) => change('category', e.target.value)}>{['سباكة', 'كهرباء', 'نجارة', 'نظافة', 'مصاعد', 'أخرى'].map((c) => <option key={c}>{c}</option>)}</select></label></div>
    <label>الأولوية<select value={form.priority} onChange={(e) => change('priority', e.target.value)}><option value="normal">عادية</option><option value="urgent">عاجلة</option><option value="low">منخفضة</option></select></label>
    <label className="upload-label">صورة توضح المشكلة <span>اختياري · حد أقصى ٥ ميجابايت</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file && file.size > 5 * 1024 * 1024) { onError('حجم الصورة أكبر من ٥ ميجابايت.'); return; } change('photo', file || null); setPreview(file ? URL.createObjectURL(file) : ''); }} /></label>
    {preview && <img className="upload-preview" src={preview} alt="معاينة الصورة المرفقة" />}
    <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onCancel}>إلغاء</button><button className="button button-primary" disabled={busy}>{busy ? 'جارٍ إرسال البلاغ…' : 'إرسال البلاغ'}<ArrowRight size={16} /></button></div>
  </form>;
}

function AccountForm({ busy, onCancel, onSubmit }) {
  const [form, setForm] = useState({ name: '', email: '', apartment: '', role: 'resident' });
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <form className="ticket-form" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
    <p className="modal-intro">الحسابات المتاحة للسكان والفنيين داخل المبنى.</p>
    <label>الاسم<input autoFocus minLength="2" maxLength="100" value={form.name} onChange={(e) => change('name', e.target.value)} required /></label>
    <label>البريد الإلكتروني<input type="email" value={form.email} onChange={(e) => change('email', e.target.value)} required /></label>
    <label>نوع الحساب<select value={form.role} onChange={(e) => change('role', e.target.value)}><option value="resident">ساكن</option><option value="technician">فني صيانة</option></select></label>
    {form.role === 'resident' && <label>رقم الشقة<input maxLength="40" value={form.apartment} onChange={(e) => change('apartment', e.target.value)} placeholder="مثال: شقة ٣٠٢" /></label>}
    <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onCancel}>إلغاء</button><button className="button button-primary" disabled={busy}>{busy ? 'جارٍ إنشاء الحساب…' : 'إنشاء الحساب'}<Plus size={16} /></button></div>
  </form>;
}

function PasswordChange({ onDone, onError }) {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); try { await api('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); onDone(); } catch (error) { onError(error.message); } finally { setBusy(false); } };
  return <form className="ticket-form" onSubmit={submit}><p className="modal-intro">اختار كلمة مرور جديدة من ١٢ حرفًا على الأقل.</p><label>كلمة المرور الحالية<input autoFocus type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required /></label><label>كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength="12" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required /></label><div className="modal-actions"><button className="button button-primary" disabled={busy}>{busy ? 'جارٍ التحديث…' : 'حفظ كلمة المرور'}<Check size={16} /></button></div></form>;
}

function Modal({ title, onClose, children }) {
  useEffect(() => { const close = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close); }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header className="modal-header"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="إغلاق"><X size={19} /></button></header>{children}</section></div>;
}

function eventDescription(event) {
      if (event.event_type === 'assigned') return event.details.previousTechnician ? `تم نقل الإسناد من ${event.details.previousTechnician} إلى ${event.details.newTechnician} بواسطة` : `تم إسناد الطلب إلى ${event.details.newTechnician} بواسطة`;
  if (event.event_type === 'status_changed') return `من «${statusLabels[event.details.from]}» إلى «${statusLabels[event.details.to]}» بواسطة`;
  if (event.event_type === 'closed') return 'تم إغلاق الطلب بعد تسجيل ملخص الإصلاح بواسطة';
  return 'تم تسجيل البلاغ بواسطة';
}

function formatDate(value, detailed = false) {
  if (!value) return '—';
  const date = new Date(value);
  return new Intl.DateTimeFormat('ar-EG', detailed ? { dateStyle: 'medium', timeStyle: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export default App;
