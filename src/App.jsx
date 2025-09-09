import React, { useMemo, useState, useEffect } from "react";

// =============================================================
// Agenda Sala de Reunião — Multi‑anos (20 anos) com selects de mês/ano
// =============================================================

// ---------- Intervalo de anos ----------
const MIN_YEAR = 2025;
const MAX_YEAR = MIN_YEAR + 19; // 20 anos: 2025..2044

// ---------- Utilidades de Data ----------
const pad2 = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function daysInMonth(year, monthIndex) { return new Date(year, monthIndex + 1, 0).getDate(); }
function startOfMonth(year, monthIndex) { return new Date(year, monthIndex, 1); }

// ---------- Persistência ----------
const LS_USERS_KEY = "meeting_room_users_v3";
const LS_BOOKINGS_KEY = "meeting_room_bookings_v3";
const LS_AUTH_USER_KEY = "meeting_room_current_user_v3";

function loadLS(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function saveLS(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// ---------- Horários ----------
const SLOT_START = 8; // 08:00
const SLOT_END = 19; // 19:00
function genTimeOptions(stepMinutes = 30) {
  const out = [];
  for (let h = SLOT_START; h <= SLOT_END; h++) {
    for (let m = 0; m < 60; m += stepMinutes) {
      if (h === SLOT_END && m > 0) break;
      out.push(`${pad2(h)}:${pad2(m)}`);
    }
  }
  return out;
}
const TIME_OPTS = genTimeOptions(30);
function timeToMinutes(t) { const [h, m] = t.split(":").map(Number); return h * 60 + m; }
function intervalsOverlap(aStart, aEnd, bStart, bEnd) { return aStart < bEnd && bStart < aEnd; }

// ---------- UI básicos ----------
function Card({ children, className = "" }) {
  return <div className={`rounded-2xl shadow-sm border border-slate-200 bg-white ${className}`}>{children}</div>;
}
function Button({ children, className = "", variant = "primary", ...props }) {
  const base = "inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-medium transition";
  const styles = {
    primary: "bg-slate-900 text-white hover:bg-slate-800 active:bg-slate-950 disabled:opacity-50",
    outline: "border border-slate-300 text-slate-700 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50",
    ghost: "text-slate-700 hover:bg-slate-100",
    danger: "bg-red-600 text-white hover:bg-red-700 active:bg-red-800 disabled:opacity-50",
  };
  return (
    <button type="button" className={`${base} ${styles[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}
function Input({ className = "", ...props }) {
  return <input className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-4 focus:ring-slate-200 ${className}`} {...props} />;
}
function Select({ className = "", children, ...props }) {
  return <select className={`w-auto rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none bg-white focus:ring-4 focus:ring-slate-200 ${className}`} {...props}>{children}</select>;
}
function Modal({ open, onClose, title, children, actions }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-white shadow-xl border border-slate-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-700">✕</button>
        </div>
        <div className="p-5">{children}</div>
        {actions && <div className="px-5 pb-5 flex gap-2 justify-end">{actions}</div>}
      </div>
    </div>
  );
}

// ---------- Auth (demo/localStorage) ----------
function useAuth(users) {
  const [currentUserId, setCurrentUserId] = useState(() => loadLS(LS_AUTH_USER_KEY, null));
  const currentUser = users.find((u) => u.id === currentUserId) || null;
  function login(email, password) {
    const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (!found) throw new Error("Usuário não encontrado");
    if ((found.password || "") !== password) throw new Error("Senha incorreta");
    setCurrentUserId(found.id);
    saveLS(LS_AUTH_USER_KEY, found.id);
  }
  function logout() {
    setCurrentUserId(null);
    saveLS(LS_AUTH_USER_KEY, null);
  }
  return { currentUser, login, logout };
}
function randomResetCode() { return String(Math.floor(100000 + Math.random() * 900000)); }

// ---------- Componente Principal ----------
export default function MeetingRoomSchedulerMultiYear() {
  // Estado calendário (multi‑anos)
  const [currentYear, setCurrentYear] = useState(MIN_YEAR);
  const [currentMonth, setCurrentMonth] = useState(0); // 0..11
  const [selectedDate, setSelectedDate] = useState(new Date(MIN_YEAR, 0, 1));

  // Users/Bookings
  const [users, setUsers] = useState(() => loadLS(LS_USERS_KEY, []));
  const [bookings, setBookings] = useState(() => loadLS(LS_BOOKINGS_KEY, []));
  const { currentUser, login, logout } = useAuth(users);

  const [isNewBookingOpen, setIsNewBookingOpen] = useState(false);
  const [isManageUsersOpen, setIsManageUsersOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

  const [form, setForm] = useState({ title: "Reunião", personId: "", date: ymd(new Date(MIN_YEAR, 0, 1)), start: "09:00", end: "10:00" });
  const [formError, setFormError] = useState("");

  useEffect(() => { saveLS(LS_USERS_KEY, users); }, [users]);
  useEffect(() => { saveLS(LS_BOOKINGS_KEY, bookings); }, [bookings]);

  const isFirstRun = users.length === 0;

  const weekdayShort = ["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
  const monthNames = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

  const yearsList = useMemo(() => Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i), []);
  const atMin = currentYear === MIN_YEAR && currentMonth === 0;
  const atMax = currentYear === MAX_YEAR && currentMonth === 11;

  // Grade do mês atual
  const monthDays = useMemo(() => {
    const first = startOfMonth(currentYear, currentMonth);
    const total = daysInMonth(currentYear, currentMonth);
    const startWeekday = (first.getDay() + 6) % 7; // Seg=0..Dom=6
    const days = [];
    for (let i = 0; i < startWeekday; i++) days.push(null);
    for (let d = 1; d <= total; d++) days.push(new Date(currentYear, currentMonth, d));
    while (days.length % 7 !== 0) days.push(null);
    return days;
  }, [currentYear, currentMonth]);

  // Seleção reseta para dia 1 do mês ao trocar mês/ano
  useEffect(() => { setSelectedDate(new Date(currentYear, currentMonth, 1)); }, [currentYear, currentMonth]);

  // Agendamentos por data
  const bookingsByDate = useMemo(() => {
    const map = new Map();
    for (const b of bookings) { if (!map.has(b.date)) map.set(b.date, []); map.get(b.date).push(b); }
    for (const arr of map.values()) arr.sort((a,b)=>timeToMinutes(a.start)-timeToMinutes(b.start));
    return map;
  }, [bookings]);
  const selectedDateStr = ymd(selectedDate);
  const dayBookings = bookingsByDate.get(selectedDateStr) || [];

  // Navegação com normalização (evita pular ano)
  function navigateMonths(delta) {
    const totalMonths = (MAX_YEAR - MIN_YEAR + 1) * 12;
    const idx = (currentYear - MIN_YEAR) * 12 + currentMonth + delta;
    const clamped = Math.min(totalMonths - 1, Math.max(0, idx));
    const y = MIN_YEAR + Math.floor(clamped / 12);
    const m = clamped % 12;
    setCurrentYear(y);
    setCurrentMonth(m);
  }

  // Atalhos (botões ◀ ▶)
  function goPrevMonth() { navigateMonths(-1); }
  function goNextMonth() { navigateMonths(1); }

  // Novo agendamento
  function openNewBooking(date) {
    if (!currentUser) return alert("Faça login para agendar.");
    const dateStr = ymd(date || selectedDate);
    const defaultUserId = currentUser?.role === "admin" ? (users[0]?.id || currentUser.id) : currentUser.id;
    setForm({ title: "Reunião", personId: defaultUserId, date: dateStr, start: "09:00", end: "10:00" });
    setFormError("");
    setIsNewBookingOpen(true);
  }
  function createBooking() {
    if (!currentUser) { setFormError("Você precisa estar logado."); return; }
    setFormError("");
    if (!form.title?.trim()) return setFormError("Informe um título.");
    if (!form.personId) return setFormError("Selecione uma pessoa.");

    const startM = timeToMinutes(form.start), endM = timeToMinutes(form.end);
    if (startM >= endM) return setFormError("Horário inválido (início deve ser antes do fim).");

    const d = new Date(form.date);
    if (d.getFullYear() < MIN_YEAR || d.getFullYear() > MAX_YEAR) {
      return setFormError(`Data fora do período permitido (${MIN_YEAR}–${MAX_YEAR}).`);
    }

    const sameDay = bookings.filter((b) => b.date === form.date);
    const conflict = sameDay.some((b) => intervalsOverlap(startM, endM, timeToMinutes(b.start), timeToMinutes(b.end)));
    if (conflict) return setFormError("Conflito: já existe agendamento nesse intervalo.");

    const targetPerson = currentUser.role === "admin" ? form.personId : currentUser.id;
    const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newB = { id, ...form, personId: targetPerson, createdBy: currentUser.id };
    setBookings((prev) => [...prev, newB]);
    setIsNewBookingOpen(false);
    setSelectedDate(new Date(form.date));
  }
  function cancelBooking(id) {
    const b = bookings.find((x) => x.id === id);
    if (!b) return;
    if (!currentUser) return alert("Faça login.");
    const canCancel = currentUser.role === "admin" || b.createdBy === currentUser.id || b.personId === currentUser.id;
    if (!canCancel) return alert("Sem permissão para cancelar este agendamento.");
    setBookings((prev) => prev.filter((x) => x.id !== id));
  }

  // Usuários
  const [newUser, setNewUser] = useState({ name: "", email: "", role: "user", password: "" });
  function addUser() {
    if (!currentUser || currentUser.role !== "admin") return;
    if (!newUser.name.trim() || !newUser.email.trim() || !newUser.password.trim()) return;
    if (users.some((u) => u.email.toLowerCase() === newUser.email.toLowerCase())) return alert("Já existe usuário com este e-mail.");
    const id = `u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setUsers((prev) => [...prev, { id, name: newUser.name.trim(), email: newUser.email.trim(), role: newUser.role, password: newUser.password }]);
    setNewUser({ name: "", email: "", role: "user", password: "" });
  }
  function removeUser(id) {
    if (!currentUser || currentUser.role !== "admin") return;
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setBookings((prev) => prev.filter((b) => b.personId !== id && b.createdBy !== id));
  }
  function toggleRole(id) {
    if (!currentUser || currentUser.role !== "admin") return;
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, role: u.role === "admin" ? "user" : "admin" } : u)));
  }
  function generateResetCode(id) {
    if (!currentUser || currentUser.role !== "admin") return;
    const code = randomResetCode();
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, resetCode: code } : u)));
    alert(`Código de recuperação para o usuário selecionado: ${code}\nEnvie esse código para o usuário realizar a redefinição.`);
  }

  // Login/Reset
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  function doLogin(e) {
    e?.preventDefault();
    try { setLoginError(""); login(loginForm.email, loginForm.password); }
    catch (err) { setLoginError(err.message || "Erro ao entrar"); }
  }
  const [resetForm, setResetForm] = useState({ email: "", code: "", newPassword: "" });
  const [resetError, setResetError] = useState("");
  const [resetSuccess, setResetSuccess] = useState("");
  function doResetPassword(e) {
    e?.preventDefault(); setResetError(""); setResetSuccess("");
    const u = users.find((x) => x.email.toLowerCase() === resetForm.email.toLowerCase());
    if (!u) return setResetError("Usuário não encontrado");
    if (!u.resetCode) return setResetError("Nenhum código gerado. Solicite ao administrador.");
    if ((u.resetCode || "").trim() !== resetForm.code.trim()) return setResetError("Código inválido");
    if (!resetForm.newPassword.trim()) return setResetError("Informe a nova senha");
    setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, password: resetForm.newPassword, resetCode: null } : x)));
    setResetSuccess("Senha redefinida com sucesso! Você já pode entrar.");
    setResetForm({ email: "", code: "", newPassword: "" });
  }

  // Setup ADMIN inicial
  const [seed, setSeed] = useState({ name: "", email: "", password: "" });
  function finishFirstRun() {
    if (!seed.name.trim() || !seed.email.trim() || !seed.password.trim()) return;
    const id = `u-admin-${Date.now()}`;
    const admin = { id, name: seed.name.trim(), email: seed.email.trim(), role: "admin", password: seed.password };
    const baseUsers = [admin];
    setUsers(baseUsers);
    saveLS(LS_USERS_KEY, baseUsers);
    saveLS(LS_AUTH_USER_KEY, id);
    setSeed({ name: "", email: "", password: "" });
  }

  // ---------- Telas condicionais ----------
  if (isFirstRun) {
    return (
      <div className="min-h-screen w-full bg-slate-50 text-slate-800 flex items-center justify-center p-6">
        <Card className="w-full max-w-lg">
          <div className="p-6 border-b border-slate-200">
            <h1 className="text-2xl font-bold text-slate-900">Configuração inicial</h1>
            <p className="text-slate-500 text-sm mt-1">Crie o primeiro administrador do sistema.</p>
          </div>
          <div className="p-6 space-y-4">
            <div><label className="text-sm text-slate-600">Nome</label><Input value={seed.name} onChange={(e)=>setSeed(s=>({...s,name:e.target.value}))} placeholder="Ex.: Bryan Poncio" /></div>
            <div><label className="text-sm text-slate-600">E-mail</label><Input type="email" value={seed.email} onChange={(e)=>setSeed(s=>({...s,email:e.target.value}))} placeholder="[email protected]" /></div>
            <div><label className="text-sm text-slate-600">Senha</label><Input type="password" value={seed.password} onChange={(e)=>setSeed(s=>({...s,password:e.target.value}))} placeholder="••••••••" /></div>
            <div className="flex justify-end"><Button onClick={finishFirstRun}>Criar admin</Button></div>
            <div className="text-xs text-slate-400">* Dados armazenados neste navegador (localStorage).</div>
          </div>
        </Card>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen w-full bg-slate-50 text-slate-800 flex items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <div className="p-6 border-b border-slate-200">
            <h1 className="text-2xl font-bold text-slate-900">Entrar</h1>
            <p className="text-slate-500 text-sm mt-1">Acesse sua conta para gerenciar a agenda da sala.</p>
          </div>
          <form className="p-6 space-y-4" onSubmit={doLogin}>
            <div><label className="text-sm text-slate-600">E-mail</label><Input type="email" value={loginForm.email} onChange={(e)=>setLoginForm(f=>({...f,email:e.target.value}))} placeholder="[email protected]" /></div>
            <div><label className="text-sm text-slate-600">Senha</label><Input type="password" value={loginForm.password} onChange={(e)=>setLoginForm(f=>({...f,password:e.target.value}))} placeholder="••••••••" /></div>
            {loginError && <div className="text-sm text-red-600">{loginError}</div>}
            <div className="flex items-center justify-between">
              <Button type="submit">Entrar</Button>
              <button type="button" className="text-sm underline text-slate-600 hover:text-slate-800" onClick={()=>setIsResetModalOpen(true)}>Esqueci minha senha</button>
            </div>
            <div className="text-xs text-slate-400">* Em produção, use backend com hash de senha e e-mail de recuperação.</div>
          </form>
        </Card>

        <Modal
          open={isResetModalOpen}
          onClose={()=>setIsResetModalOpen(false)}
          title="Recuperar senha"
          actions={[
            <Button key="close" variant="outline" onClick={()=>setIsResetModalOpen(false)}>Fechar</Button>,
            <Button key="save" onClick={doResetPassword}>Redefinir</Button>,
          ]}
        >
          <div className="space-y-3">
            <div><label className="text-sm text-slate-600">E-mail</label><Input type="email" value={resetForm.email} onChange={(e)=>setResetForm(f=>({...f,email:e.target.value}))} placeholder="[email protected]" /></div>
            <div><label className="text-sm text-slate-600">Código de recuperação</label><Input value={resetForm.code} onChange={(e)=>setResetForm(f=>({...f,code:e.target.value}))} placeholder="6 dígitos (peça ao admin)" /></div>
            <div><label className="text-sm text-slate-600">Nova senha</label><Input type="password" value={resetForm.newPassword} onChange={(e)=>setResetForm(f=>({...f,newPassword:e.target.value}))} placeholder="••••••••" /></div>
            {resetError && <div className="text-sm text-red-600">{resetError}</div>}
            {resetSuccess && <div className="text-sm text-green-700">{resetSuccess}</div>}
            <div className="text-xs text-slate-400">Peça a um administrador o seu código de recuperação.</div>
          </div>
        </Modal>
      </div>
    );
  }

  // ---------- App principal (logado) ----------
  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-800">
      <div className="mx-auto max-w-7xl p-6 md:p-10">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="flex items-center gap-4">
            <img src="/logo.png" alt="Logo" className="h-[150px] w-[150px] object-contain" />
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Agenda da Sala de Reunião</h1>
              <p className="text-slate-500">Bem-vindo, <span className="font-medium text-slate-700">{currentUser.name}</span> — perfil: {currentUser.role === "admin" ? "Administrador" : "Usuário"}.</p>
            </div>
          </div>
          <div className="flex gap-2 items-center">
            {currentUser.role === "admin" && <Button variant="outline" onClick={()=>setIsManageUsersOpen(true)}>Gerenciar Pessoas</Button>}
            <Button variant="outline" onClick={logout}>Sair</Button>
            <Button onClick={()=>openNewBooking(selectedDate)}>Novo agendamento</Button>
          </div>
        </header>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendário */}
          <Card className="lg:col-span-2">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={()=>navigateMonths(-1)} disabled={atMin}>◀</Button>
                <Select value={currentMonth} onChange={(e)=>setCurrentMonth(Number(e.target.value))}>
                  {monthNames.map((name, idx) => (<option key={name} value={idx}>{name}</option>))}
                </Select>
                <Select value={currentYear} onChange={(e)=>setCurrentYear(Number(e.target.value))}>
                  {yearsList.map((y) => (<option key={y} value={y}>{y}</option>))}
                </Select>
                <Button variant="outline" onClick={()=>navigateMonths(1)} disabled={atMax}>▶</Button>
              </div>
              <div className="text-sm text-slate-500">Clique em um dia para ver/criar agendamentos</div>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-7 gap-2 mb-2">
                {weekdayShort.map((w) => (
                  <div key={w} className="text-xs font-semibold uppercase tracking-wide text-slate-500 text-center">{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2">
                {monthDays.map((d, idx) => {
                  if (!d) return <div key={idx} className="h-24 rounded-xl bg-slate-100/60 border border-slate-200/60" />;
                  const isSelected = isSameDay(d, selectedDate);
                  const items = bookingsByDate.get(ymd(d)) || [];
                  return (
                    <button
                      key={idx}
                      onClick={() => setSelectedDate(d)}
                      className={`h-28 w-full rounded-xl border text-left p-2 transition group relative ${isSelected ? "border-slate-900 bg-white shadow-sm" : "border-slate-200 bg-white hover:border-slate-300"}`}
                    >
                      <div className="flex items-center justify-between">
                        <div className={`text-sm font-semibold ${isSelected ? "text-slate-900" : "text-slate-700"}`}>{d.getDate()}</div>
                        {items.length > 0 && <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-900 text-white">{items.length} ag.</span>}
                      </div>
                      <div className="mt-2 space-y-1">
                        {items.slice(0,3).map((b) => (
                          <div key={b.id} className="truncate text-xs px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            {b.start}–{b.end} • {b.title}
                          </div>
                        ))}
                        {items.length > 3 && <div className="text-[11px] text-slate-500">+{items.length - 3} mais…</div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Lateral: Dia selecionado */}
          <Card>
            <div className="p-5 border-b border-slate-200">
              <div className="text-sm text-slate-500">Dia selecionado</div>
              <div className="mt-1 text-xl font-semibold text-slate-900">
                {selectedDate.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
              </div>
            </div>
            <div className="p-5">
              {dayBookings.length === 0 ? (
                <div className="text-slate-500 text-sm">Sem agendamentos. <button className="underline hover:text-slate-800" onClick={()=>openNewBooking(selectedDate)}>Criar agora</button>.</div>
              ) : (
                <div className="space-y-3">
                  {dayBookings.map((b) => {
                    const person = users.find((u) => u.id === b.personId);
                    const canCancel = currentUser.role === "admin" || b.createdBy === currentUser.id || b.personId === currentUser.id;
                    return (
                      <div key={b.id} className="rounded-xl border border-slate-200 p-3 bg-white">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{b.title}</div>
                            <div className="text-xs text-slate-500">{b.start}–{b.end}</div>
                            {person && <div className="mt-1 text-xs text-slate-600">{person.name}{person.email ? ` • ${person.email}` : ""}</div>}
                          </div>
                          <Button variant={canCancel ? "danger" : "outline"} disabled={!canCancel} onClick={()=>canCancel && cancelBooking(b.id)}>Cancelar</Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Rodapé */}
        <div className="mt-6 text-xs text-slate-400">* Dados e sessões salvos no seu navegador (localStorage). Período ativo: {MIN_YEAR}–{MAX_YEAR}.</div>
      </div>

      {/* Modal: Novo Agendamento */}
      <Modal
        open={isNewBookingOpen}
        onClose={()=>setIsNewBookingOpen(false)}
        title="Novo agendamento"
        actions={[
          <Button key="cancel" variant="outline" onClick={()=>setIsNewBookingOpen(false)}>Fechar</Button>,
          <Button key="save" onClick={createBooking}>Salvar</Button>,
        ]}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><label className="text-sm text-slate-600">Título</label><Input value={form.title} onChange={(e)=>setForm(f=>({...f,title:e.target.value}))} placeholder="Ex.: Reunião Comercial" /></div>
          {currentUser.role === "admin" ? (
            <div><label className="text-sm text-slate-600">Pessoa</label>
              <Select value={form.personId} onChange={(e)=>setForm(f=>({...f,personId:e.target.value}))}>
                {users.map((u)=> <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            </div>
          ) : (
            <div><label className="text-sm text-slate-600">Pessoa</label><Input value={users.find(u=>u.id===currentUser.id)?.name || ""} disabled /></div>
          )}
          <div>
            <label className="text-sm text-slate-600">Data</label>
            <Input type="date" min={`${MIN_YEAR}-01-01`} max={`${MAX_YEAR}-12-31`} value={form.date} onChange={(e)=>setForm(f=>({...f,date:e.target.value}))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-sm text-slate-600">Início</label>
              <Select value={form.start} onChange={(e)=>setForm(f=>({...f,start:e.target.value}))}>
                {TIME_OPTS.slice(0,-1).map((t)=> <option key={t} value={t}>{t}</option>)}
              </Select>
            </div>
            <div><label className="text-sm text-slate-600">Fim</label>
              <Select value={form.end} onChange={(e)=>setForm(f=>({...f,end:e.target.value}))}>
                {TIME_OPTS.slice(1).map((t)=> <option key={t} value={t}>{t}</option>)}
              </Select>
            </div>
          </div>
        </div>
        {formError && <div className="mt-3 text-sm text-red-600">{formError}</div>}
      </Modal>

      {/* Modal: Pessoas (somente admin) */}
      <Modal
        open={isManageUsersOpen}
        onClose={()=>setIsManageUsersOpen(false)}
        title="Gerenciar Pessoas"
        actions={[<Button key="close" variant="outline" onClick={()=>setIsManageUsersOpen(false)}>Fechar</Button>]}
      >
        {currentUser.role !== "admin" ? (
          <div className="text-sm text-slate-600">Apenas administradores podem gerenciar pessoas.</div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <div className="md:col-span-2"><label className="text-sm text-slate-600">Nome</label><Input value={newUser.name} onChange={(e)=>setNewUser(u=>({...u,name:e.target.value}))} placeholder="Ex.: Ana Silva" /></div>
              <div><label className="text-sm text-slate-600">E-mail</label><Input type="email" value={newUser.email} onChange={(e)=>setNewUser(u=>({...u,email:e.target.value}))} placeholder="[email protected]" /></div>
              <div><label className="text-sm text-slate-600">Senha</label><Input type="password" value={newUser.password} onChange={(e)=>setNewUser(u=>({...u,password:e.target.value}))} placeholder="••••••••" /></div>
              <div><label className="text-sm text-slate-600">Perfil</label>
                <Select value={newUser.role} onChange={(e)=>setNewUser(u=>({...u,role:e.target.value}))}>
                  <option value="user">Usuário</option>
                  <option value="admin">Administrador</option>
                </Select>
              </div>
            </div>
            <div className="flex justify-end"><Button onClick={addUser}>Adicionar pessoa</Button></div>

            <div className="border-t border-slate-200 pt-4">
              {users.length === 0 ? (
                <div className="text-sm text-slate-500">Nenhuma pessoa cadastrada.</div>
              ) : (
                <div className="space-y-2">
                  {users.map((u)=> (
                    <div key={u.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                      <div>
                        <div className="text-sm font-medium text-slate-900">{u.name} <span className="text-xs text-slate-500">• {u.role}</span></div>
                        {u.email && <div className="text-xs text-slate-500">{u.email}</div>}
                      </div>
                      <div className="flex gap-2">
                        <Button variant="outline" onClick={()=>toggleRole(u.id)}>{u.role === "admin" ? "Rebaixar p/ usuário" : "Promover p/ admin"}</Button>
                        <Button variant="outline" onClick={()=>generateResetCode(u.id)}>Gerar código de reset</Button>
                        <Button variant="outline" onClick={()=>removeUser(u.id)}>Remover</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="text-xs text-slate-400">* Senhas e códigos são guardados localmente e sem criptografia (DEMO). Em produção, use backend, hash e e-mail.</div>
          </div>
        )}
      </Modal>
    </div>
  );
}
