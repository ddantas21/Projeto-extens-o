// script.js — MedIMC Application Logic
 
const SUPABASE_URL = "https://ewffqdywauzjaohhrbsn.supabase.co/rest/v1";
const SUPABASE_KEY = "sb_publishable_iaUe0sUnuwK6UR7aJYpllg_UfJ4JLyP";
 
// ── HTTP helpers ──────────────────────────────────────────────────────────────
 
const headers = (extra = {}) => ({
  'Content-Type':  'application/json',
  'apikey':        SUPABASE_KEY,
  'Authorization': `Bearer ${SUPABASE_KEY}`,
  'Prefer':        'return=representation',
  ...extra
});
 
async function sbGet(table, query = '') {
  const res = await fetch(`${SUPABASE_URL}/${table}?${query}`, { headers: headers() });
  if (!res.ok) throw await res.json();
  return res.json();
}
 
async function sbPost(table, body) {
  const res = await fetch(`${SUPABASE_URL}/${table}`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await res.json();
  return res.json();
}
 
async function sbDelete(table, query) {
  const res = await fetch(`${SUPABASE_URL}/${table}?${query}`, {
    method: 'DELETE',
    headers: headers(),
  });
  if (!res.ok) throw await res.json();
}
 
// ── App State ─────────────────────────────────────────────────────────────────
 
let currentUser  = JSON.parse(sessionStorage.getItem('medimc_user') || 'null');
let currentSala  = null;
let pendingSalaId = null; // for private room password flow
let allSalas     = [];
let salaPacientes = [];
 
// ── Navigation ────────────────────────────────────────────────────────────────
 
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
 
function openModal(id) {
  document.getElementById(id).classList.add('open');
}
 
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}
 
// ── Toast ─────────────────────────────────────────────────────────────────────
 
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}
 
// ── IMC Calculation ───────────────────────────────────────────────────────────
 
function calcIMC(peso, altura) {
  if (!peso || !altura || altura === 0) return null;
  return +(peso / (altura * altura)).toFixed(1);
}
 
function classifyIMC(imc) {
  if (imc < 18.5) return { label: 'Magreza',          cls: 'magro' };
  if (imc < 25)   return { label: 'Normal',            cls: 'normal' };
  if (imc < 30)   return { label: 'Sobrepeso',         cls: 'sobrepeso' };
  if (imc < 35)   return { label: 'Obesidade Grau I',  cls: 'obeso1' };
  if (imc < 40)   return { label: 'Obesidade Grau II', cls: 'obeso2' };
  return           { label: 'Obesidade Grau III',       cls: 'obeso3' };
}
 
// ── Generate room code ────────────────────────────────────────────────────────
 
function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}
 
// ── Auth ──────────────────────────────────────────────────────────────────────
 
async function login(ra, senha) {
  const rows = await sbGet('usuarios', `ra=eq.${encodeURIComponent(ra)}&senha=eq.${encodeURIComponent(senha)}&select=*`);
  if (!rows.length) throw new Error('RA ou senha incorretos.');
  return rows[0];
}
 
async function register({ nome, especialidade, ra, senha }) {
  const exists = await sbGet('usuarios', `ra=eq.${encodeURIComponent(ra)}`);
  if (exists.length) throw new Error('Este RA já está cadastrado.');
  const rows = await sbPost('usuarios', { nome, especialidade, ra, senha });
  return rows[0];
}
 
// ── Salas ─────────────────────────────────────────────────────────────────────
 
async function loadSalas() {
  // Load all rooms
  const salas = await sbGet('salas', 'select=*&order=created_at.desc');
 
  // Load memberships for member counts
  const memberships = await sbGet('sala_membros', 'select=sala_id,usuario_id');
 
  const countMap = {};
  memberships.forEach(m => {
    countMap[m.sala_id] = (countMap[m.sala_id] || 0) + 1;
  });
 
  // Load my memberships
  const myMemberships = await sbGet('sala_membros', `usuario_id=eq.${currentUser.id}&select=sala_id`);
  const mySalaIds = new Set(myMemberships.map(m => m.sala_id));
 
  return salas.map(s => ({ ...s, memberCount: countMap[s.id] || 0, isMember: mySalaIds.has(s.id) }));
}
 
function renderSalaCard(sala) {
  const card = document.createElement('div');
  card.className = 'sala-card';
  card.innerHTML = `
    <div class="sala-card-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>
      </svg>
    </div>
    <span class="sala-badge">Ativa</span>
    <h4>${escHtml(sala.nome)}</h4>
    <p class="sala-profs">${sala.memberCount} profissiona${sala.memberCount === 1 ? 'l' : 'is'}</p>
    <span class="sala-enter">Entrar na sala →</span>
  `;
  card.addEventListener('click', () => handleEnterSala(sala));
  return card;
}
 
function renderLobby(salas) {
  allSalas = salas;
 
  const publicas  = salas.filter(s => s.tipo === 'publica');
  const privadas  = salas.filter(s => s.tipo === 'privada');
  const minhas    = salas.filter(s => s.isMember);
 
  const listaPub = document.getElementById('lista-publicas');
  const listaPri = document.getElementById('lista-privadas');
  const listaMi  = document.getElementById('lista-minhas');
 
  listaPub.innerHTML = '';
  listaPri.innerHTML = '';
  listaMi.innerHTML  = '';
 
  if (!publicas.length) listaPub.innerHTML = '<p class="empty-grid">Nenhuma sala pública disponível.</p>';
  else publicas.forEach(s => listaPub.appendChild(renderSalaCard(s)));
 
  if (!privadas.length) listaPri.innerHTML = '<p class="empty-grid">Nenhuma sala privada disponível.</p>';
  else privadas.forEach(s => listaPri.appendChild(renderSalaCard(s)));
 
  if (!minhas.length) listaMi.innerHTML = '<p class="empty-grid">Você ainda não entrou em nenhuma sala.</p>';
  else minhas.forEach(s => listaMi.appendChild(renderSalaCard(s)));
}
 
async function handleEnterSala(sala) {
  if (sala.tipo === 'privada' && !sala.isMember) {
    pendingSalaId = sala.id;
    document.getElementById('input-senha-sala').value = '';
    document.getElementById('senha-sala-error').textContent = '';
    openModal('modal-senha-sala');
    return;
  }
  await joinAndEnterSala(sala);
}
 
async function joinAndEnterSala(sala) {
  // Show loading feedback on the card
  toast('Entrando na sala...', '');
 
  // Add membership if not exists
  try {
    const exists = await sbGet('sala_membros', `sala_id=eq.${sala.id}&usuario_id=eq.${currentUser.id}`);
    if (!exists.length) {
      await sbPost('sala_membros', { sala_id: sala.id, usuario_id: currentUser.id });
    }
  } catch(e) {
    console.warn('sala_membros insert skipped:', e);
  }
 
  currentSala = sala;
  try {
    await loadSalaScreen(sala);
  } catch(e) {
    console.error('Erro ao carregar sala:', e);
    toast('Erro ao carregar sala. Tente novamente.', 'error');
  }
}
 
async function loadSalaScreen(sala) {
  // Switch screen first so user sees something immediately
  showScreen('screen-sala');
  document.getElementById('sala-titulo').textContent = sala.nome;
  document.getElementById('sala-membros-count').textContent = 'Carregando...';
  document.getElementById('lista-profissionais').innerHTML = '';
  document.getElementById('tbody-pacientes').innerHTML = '';
  document.getElementById('empty-pacientes').style.display = 'none';
 
  // Load members
  let membros = [];
  try {
    membros = await sbGet('sala_membros', `sala_id=eq.${sala.id}&select=usuario_id`);
  } catch(e) { console.warn('membros error:', e); }
 
  document.getElementById('sala-membros-count').textContent =
    `${membros.length} profissiona${membros.length === 1 ? 'l' : 'is'}`;
 
  // Load member details
  const listaProfissionais = document.getElementById('lista-profissionais');
  listaProfissionais.innerHTML = '';
  if (membros.length > 0) {
    try {
      const userIds = membros.map(m => `id=eq.${m.usuario_id}`).join(',');
      const users   = await sbGet('usuarios', `or=(${userIds})&select=id,nome,especialidade`);
      users.forEach(u => {
        const chip = document.createElement('div');
        chip.className = 'prof-chip';
        const isAdmin = u.id === sala.criador_id;
        chip.innerHTML = `
          <div class="prof-chip-avatar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          </div>
          <div class="prof-chip-info">
            <strong>${escHtml(u.nome)}${isAdmin ? '<span class="badge-admin">Admin</span>' : ''}</strong>
            <span>${escHtml(u.especialidade || '')}</span>
          </div>
        `;
        listaProfissionais.appendChild(chip);
      });
    } catch(e) { console.warn('users error:', e); }
  }
 
  // Load patients
  await refreshPacientes(sala.id);
}
 
async function refreshPacientes(salaId) {
  try {
    salaPacientes = await sbGet('pacientes', `sala_id=eq.${salaId}&select=*&order=created_at.desc`);
    renderPacientes(salaPacientes);
  } catch(e) {
    console.error('Erro pacientes:', e);
    salaPacientes = [];
    renderPacientes([]);
  }
}
 
function renderPacientes(list) {
  const tbody  = document.getElementById('tbody-pacientes');
  const empty  = document.getElementById('empty-pacientes');
  const count  = document.getElementById('pacientes-count');
 
  count.textContent = `${list.length} paciente${list.length !== 1 ? 's' : ''}`;
  tbody.innerHTML   = '';
 
  if (!list.length) {
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';
 
  list.forEach(p => {
    const imc = calcIMC(p.peso, p.altura);
    const cls = imc ? classifyIMC(imc) : null;
    const tr  = document.createElement('tr');
    tr.innerHTML = `
      <td>${escHtml(p.nome)}</td>
      <td>${p.idade} anos</td>
      <td>${p.peso} kg</td>
      <td>${p.altura} m</td>
      <td class="imc-num">${imc ?? '—'}</td>
      <td><span class="imc-class ${cls?.cls || ''}">${cls?.label || '—'}</span></td>
      <td>${escHtml(p.registrado_por || '')}</td>
      <td>
        <button class="btn-detail" data-id="${p.id}" title="Ver detalhes">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
 
  document.querySelectorAll('.btn-detail').forEach(btn => {
    btn.addEventListener('click', e => {
      const id = e.currentTarget.dataset.id;
      const p  = salaPacientes.find(x => String(x.id) === String(id));
      if (p) openDetalhe(p);
    });
  });
}
 
function openDetalhe(p) {
  const imc = calcIMC(p.peso, p.altura);
  const cls = imc ? classifyIMC(imc) : null;
  document.getElementById('detalhe-nome-title').textContent = p.nome;
  document.getElementById('detalhe-body').innerHTML = `
    <div class="detalhe-grid">
      <div class="detalhe-item"><label>Nome</label><strong>${escHtml(p.nome)}</strong></div>
      <div class="detalhe-item"><label>Idade</label><strong>${p.idade} anos</strong></div>
      <div class="detalhe-item"><label>Peso</label><strong>${p.peso} kg</strong></div>
      <div class="detalhe-item"><label>Altura</label><strong>${p.altura} m</strong></div>
      <div class="detalhe-item"><label>IMC</label><strong class="imc-class ${cls?.cls || ''}">${imc ?? '—'}</strong></div>
      <div class="detalhe-item"><label>Classificação</label><strong class="imc-class ${cls?.cls || ''}">${cls?.label || '—'}</strong></div>
      <div class="detalhe-item"><label>Registrado por</label><strong>${escHtml(p.registrado_por || '')}</strong></div>
      <div class="detalhe-item"><label>Data</label><strong>${new Date(p.created_at).toLocaleDateString('pt-BR')}</strong></div>
    </div>
    ${p.observacoes ? `<div class="detalhe-obs"><strong>Observações:</strong><br>${escHtml(p.observacoes)}</div>` : ''}
  `;
  document.getElementById('btn-excluir-paciente').dataset.id = p.id;
  openModal('modal-detalhe');
}
 
// ── Search ────────────────────────────────────────────────────────────────────
 
function filterSalas(query) {
  const q = query.toLowerCase().trim();
  if (!q) { renderLobby(allSalas); return; }
  const filtered = allSalas.filter(s => s.nome.toLowerCase().includes(q));
  renderLobby(filtered);
}
 
// ── Utils ─────────────────────────────────────────────────────────────────────
 
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}
 
// ══════════════════════════════════════════════════════════════════════════════
// DOM Ready
// ══════════════════════════════════════════════════════════════════════════════
 
document.addEventListener('DOMContentLoaded', () => {
 
  // Initial screen
  if (currentUser) {
    initLobby();
  } else {
    showScreen('screen-login');
  }
 
  // ── Login ──────────────────────────────────────────────────────────────────
 
  document.getElementById('btn-login').addEventListener('click', async () => {
    const ra    = document.getElementById('login-ra').value.trim();
    const senha = document.getElementById('login-senha').value.trim();
    const errEl = document.getElementById('login-error');
    errEl.textContent = '';
    if (!ra || !senha) { errEl.textContent = 'Preencha todos os campos.'; return; }
    try {
      const btn = document.getElementById('btn-login');
      btn.innerHTML = '<span class="loading-spinner"></span>Entrando...';
      btn.disabled = true;
      currentUser = await login(ra, senha);
      sessionStorage.setItem('medimc_user', JSON.stringify(currentUser));
      btn.innerHTML = 'Entrar';
      btn.disabled = false;
      initLobby();
    } catch(e) {
      document.getElementById('btn-login').innerHTML = 'Entrar';
      document.getElementById('btn-login').disabled = false;
      errEl.textContent = e.message || 'Erro ao entrar. Tente novamente.';
    }
  });
 
  // Enter on login fields
  ['login-ra','login-senha'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') document.getElementById('btn-login').click();
    });
  });
 
  document.getElementById('link-to-register').addEventListener('click', e => {
    e.preventDefault(); showScreen('screen-register');
  });
 
  // ── Register ───────────────────────────────────────────────────────────────
 
  document.getElementById('btn-register').addEventListener('click', async () => {
    const nome        = document.getElementById('reg-nome').value.trim();
    const especialidade = document.getElementById('reg-especialidade').value.trim();
    const ra          = document.getElementById('reg-ra').value.trim();
    const senha       = document.getElementById('reg-senha').value.trim();
    const confirmar   = document.getElementById('reg-confirmar').value.trim();
    const errEl       = document.getElementById('register-error');
    errEl.textContent = '';
 
    if (!nome || !ra || !senha) { errEl.textContent = 'Preencha todos os campos obrigatórios.'; return; }
    if (senha.length < 6)       { errEl.textContent = 'Senha deve ter no mínimo 6 caracteres.'; return; }
    if (senha !== confirmar)    { errEl.textContent = 'As senhas não coincidem.'; return; }
 
    try {
      const btn = document.getElementById('btn-register');
      btn.innerHTML = '<span class="loading-spinner"></span>Criando...';
      btn.disabled = true;
      currentUser = await register({ nome, especialidade, ra, senha });
      sessionStorage.setItem('medimc_user', JSON.stringify(currentUser));
      btn.innerHTML = 'Criar Conta';
      btn.disabled = false;
      toast('Conta criada com sucesso!', 'success');
      initLobby();
    } catch(e) {
      document.getElementById('btn-register').innerHTML = 'Criar Conta';
      document.getElementById('btn-register').disabled = false;
      errEl.textContent = e.message || 'Erro ao criar conta.';
    }
  });
 
  document.getElementById('link-to-login').addEventListener('click', e => {
    e.preventDefault(); showScreen('screen-login');
  });
 
  // ── Logout ─────────────────────────────────────────────────────────────────
 
  document.getElementById('btn-logout').addEventListener('click', () => {
    currentUser = null;
    currentSala = null;
    sessionStorage.removeItem('medimc_user');
    showScreen('screen-login');
    toast('Você saiu da conta.');
  });
 
  // ── Lobby ──────────────────────────────────────────────────────────────────
 
  async function initLobby() {
    document.getElementById('header-nome').textContent = currentUser.nome;
    document.getElementById('header-especialidade').textContent = currentUser.especialidade || '';
    document.getElementById('lobby-welcome').textContent = `Bem-vindo, Dr(a). ${currentUser.nome.split(' ')[0]}!`;
    showScreen('screen-lobby');
 
    try {
      const salas = await loadSalas();
      renderLobby(salas);
    } catch(e) {
      toast('Erro ao carregar salas.', 'error');
    }
  }
 
  document.getElementById('busca-salas').addEventListener('input', e => filterSalas(e.target.value));
 
  // ── Join by code ───────────────────────────────────────────────────────────
 
  document.getElementById('btn-join-code').addEventListener('click', async () => {
    const code = document.getElementById('join-code').value.trim().toUpperCase();
    if (code.length !== 6) { toast('Código inválido. Use 6 caracteres.', 'error'); return; }
    try {
      const rows = await sbGet('salas', `codigo=eq.${code}&select=*`);
      if (!rows.length) { toast('Sala não encontrada.', 'error'); return; }
      const sala = rows[0];
      // Merge member count
      const membros = await sbGet('sala_membros', `sala_id=eq.${sala.id}&select=usuario_id`);
      sala.memberCount = membros.length;
      const mySala = await sbGet('sala_membros', `sala_id=eq.${sala.id}&usuario_id=eq.${currentUser.id}`);
      sala.isMember = mySala.length > 0;
      document.getElementById('join-code').value = '';
      handleEnterSala(sala);
    } catch(e) {
      toast('Erro ao buscar sala.', 'error');
    }
  });
 
  document.getElementById('join-code').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btn-join-code').click();
  });
 
  // ── Criar Sala ─────────────────────────────────────────────────────────────
 
  document.getElementById('btn-criar-sala').addEventListener('click', () => {
    showScreen('screen-criar');
    document.getElementById('criar-error').textContent = '';
  });
  document.getElementById('btn-back-criar').addEventListener('click', () => {
    showScreen('screen-lobby');
  });
 
  let tipoSala = 'publica';
  document.getElementById('tipo-publica').addEventListener('click', () => {
    tipoSala = 'publica';
    document.getElementById('tipo-publica').classList.add('active');
    document.getElementById('tipo-privada').classList.remove('active');
    document.getElementById('group-senha-sala').style.display = 'none';
  });
  document.getElementById('tipo-privada').addEventListener('click', () => {
    tipoSala = 'privada';
    document.getElementById('tipo-privada').classList.add('active');
    document.getElementById('tipo-publica').classList.remove('active');
    document.getElementById('group-senha-sala').style.display = 'block';
  });
 
  document.getElementById('btn-confirmar-criar').addEventListener('click', async () => {
    const nome  = document.getElementById('criar-nome').value.trim();
    const desc  = document.getElementById('criar-desc').value.trim();
    const senha = document.getElementById('criar-senha').value.trim();
    const errEl = document.getElementById('criar-error');
    errEl.textContent = '';
 
    if (!nome) { errEl.textContent = 'Informe o nome da sala.'; return; }
    if (tipoSala === 'privada' && !senha) { errEl.textContent = 'Informe a senha para sala privada.'; return; }
 
    try {
      const btn = document.getElementById('btn-confirmar-criar');
      btn.innerHTML = '<span class="loading-spinner"></span>Criando...';
      btn.disabled = true;
 
      const codigo = generateCode();
      const rows = await sbPost('salas', {
        nome,
        descricao: desc,
        tipo: tipoSala,
        senha: tipoSala === 'privada' ? senha : null,
        codigo,
        criador_id: currentUser.id,
      });
      const sala = rows[0];
 
      // Add creator as member
      await sbPost('sala_membros', { sala_id: sala.id, usuario_id: currentUser.id });
 
      btn.innerHTML = 'Criar Sala';
      btn.disabled = false;
 
      toast(`Sala "${nome}" criada!`, 'success');
 
      // Reset form
      document.getElementById('criar-nome').value = '';
      document.getElementById('criar-desc').value = '';
      document.getElementById('criar-senha').value = '';
      tipoSala = 'publica';
      document.getElementById('tipo-publica').classList.add('active');
      document.getElementById('tipo-privada').classList.remove('active');
      document.getElementById('group-senha-sala').style.display = 'none';
 
      // Enter the new room
      sala.memberCount = 1;
      sala.isMember    = true;
      currentSala = sala;
      await loadSalaScreen(sala);
    } catch(e) {
      document.getElementById('btn-confirmar-criar').innerHTML = 'Criar Sala';
      document.getElementById('btn-confirmar-criar').disabled = false;
      errEl.textContent = e.message || 'Erro ao criar sala.';
    }
  });
 
  // ── Private room password ──────────────────────────────────────────────────
 
  document.getElementById('confirm-senha-sala').addEventListener('click', async () => {
    const senha = document.getElementById('input-senha-sala').value.trim();
    const errEl = document.getElementById('senha-sala-error');
    errEl.textContent = '';
    if (!senha) { errEl.textContent = 'Digite a senha.'; return; }
 
    try {
      const rows = await sbGet('salas', `id=eq.${pendingSalaId}&select=*`);
      if (!rows.length) throw new Error('Sala não encontrada.');
      const sala = rows[0];
      if (sala.senha !== senha) { errEl.textContent = 'Senha incorreta.'; return; }
 
      const membros = await sbGet('sala_membros', `sala_id=eq.${sala.id}&select=usuario_id`);
      sala.memberCount = membros.length;
      sala.isMember    = false;
 
      closeModal('modal-senha-sala');
      pendingSalaId = null;
      await joinAndEnterSala(sala);
    } catch(e) {
      errEl.textContent = e.message || 'Erro ao verificar senha.';
    }
  });
 
  document.getElementById('cancel-senha-sala').addEventListener('click', () => {
    closeModal('modal-senha-sala');
    pendingSalaId = null;
  });
  document.getElementById('close-modal-senha').addEventListener('click', () => {
    closeModal('modal-senha-sala');
    pendingSalaId = null;
  });
 
  // ── Sala Screen ────────────────────────────────────────────────────────────
 
  document.getElementById('btn-back-sala').addEventListener('click', async () => {
    currentSala = null;
    showScreen('screen-lobby');
    try {
      const salas = await loadSalas();
      renderLobby(salas);
    } catch(e) {}
  });
 
  // ── Convidar ───────────────────────────────────────────────────────────────
 
  document.getElementById('btn-convidar').addEventListener('click', () => {
    document.getElementById('invite-code').textContent = currentSala.codigo;
    openModal('modal-convidar');
  });
  document.getElementById('close-modal-convidar').addEventListener('click', () => closeModal('modal-convidar'));
  document.getElementById('close-convidar-btn').addEventListener('click', () => closeModal('modal-convidar'));
 
  document.getElementById('btn-copy-code').addEventListener('click', () => {
    navigator.clipboard.writeText(currentSala.codigo).then(() => toast('Código copiado!', 'success'));
  });
 
  // ── Novo Paciente ──────────────────────────────────────────────────────────
 
  document.getElementById('btn-novo-paciente').addEventListener('click', () => {
    // Clear form
    ['pac-nome','pac-idade','pac-peso','pac-altura','pac-obs'].forEach(id => {
      document.getElementById(id).value = '';
    });
    document.getElementById('imc-preview').style.display = 'none';
    document.getElementById('pac-error').textContent = '';
    openModal('modal-paciente');
  });
 
  document.getElementById('close-modal-paciente').addEventListener('click', () => closeModal('modal-paciente'));
  document.getElementById('cancel-paciente').addEventListener('click', () => closeModal('modal-paciente'));
 
  // Live IMC preview
  ['pac-peso','pac-altura'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      const peso   = parseFloat(document.getElementById('pac-peso').value);
      const altura = parseFloat(document.getElementById('pac-altura').value);
      const imc    = calcIMC(peso, altura);
      const prev   = document.getElementById('imc-preview');
      if (imc) {
        const cls = classifyIMC(imc);
        document.getElementById('imc-valor').textContent = imc;
        const badge = document.getElementById('imc-class');
        badge.textContent  = cls.label;
        badge.className    = `imc-badge imc-class ${cls.cls}`;
        prev.style.display = 'flex';
      } else {
        prev.style.display = 'none';
      }
    });
  });
 
  document.getElementById('btn-salvar-paciente').addEventListener('click', async () => {
    const nome   = document.getElementById('pac-nome').value.trim();
    const idade  = parseInt(document.getElementById('pac-idade').value);
    const peso   = parseFloat(document.getElementById('pac-peso').value);
    const altura = parseFloat(document.getElementById('pac-altura').value);
    const obs    = document.getElementById('pac-obs').value.trim();
    const errEl  = document.getElementById('pac-error');
    errEl.textContent = '';
 
    if (!nome)            { errEl.textContent = 'Informe o nome do paciente.'; return; }
    if (!idade || idade < 0) { errEl.textContent = 'Informe a idade.'; return; }
    if (!peso || peso <= 0)  { errEl.textContent = 'Informe o peso.'; return; }
    if (!altura || altura <= 0) { errEl.textContent = 'Informe a altura.'; return; }
 
    const imc = calcIMC(peso, altura);
 
    try {
      const btn = document.getElementById('btn-salvar-paciente');
      btn.innerHTML = '<span class="loading-spinner"></span>Salvando...';
      btn.disabled = true;
 
      await sbPost('pacientes', {
        sala_id: currentSala.id,
        nome,
        idade,
        peso,
        altura,
        imc,
        classificacao: imc ? classifyIMC(imc).label : null,
        observacoes: obs,
        registrado_por: currentUser.nome,
        registrado_por_id: currentUser.id,
      });
 
      btn.innerHTML = 'Registrar Paciente';
      btn.disabled = false;
      closeModal('modal-paciente');
      toast(`Paciente ${nome} registrado!`, 'success');
      await refreshPacientes(currentSala.id);
    } catch(e) {
      document.getElementById('btn-salvar-paciente').innerHTML = 'Registrar Paciente';
      document.getElementById('btn-salvar-paciente').disabled = false;
      errEl.textContent = e.message || 'Erro ao salvar paciente.';
    }
  });
 
  // ── Detalhe / Excluir ──────────────────────────────────────────────────────
 
  document.getElementById('close-modal-detalhe').addEventListener('click', () => closeModal('modal-detalhe'));
  document.getElementById('close-detalhe-btn').addEventListener('click', () => closeModal('modal-detalhe'));
 
  document.getElementById('btn-excluir-paciente').addEventListener('click', async () => {
    const id = document.getElementById('btn-excluir-paciente').dataset.id;
    if (!confirm('Tem certeza que deseja excluir este registro?')) return;
    try {
      await sbDelete('pacientes', `id=eq.${id}`);
      closeModal('modal-detalhe');
      toast('Registro excluído.', 'success');
      await refreshPacientes(currentSala.id);
    } catch(e) {
      toast('Erro ao excluir.', 'error');
    }
  });
 
  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) overlay.classList.remove('open');
    });
  });
 
}); // DOMContentLoaded
