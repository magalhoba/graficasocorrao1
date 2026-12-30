const catalog = {
  "materials": [],
  "sectors": [
    "ACOLHIMENTO",
    "AGÊNCIA TRANSFUSIONAL",
    "ALMOXARIFADO",
    "ARQUIVO",
    "AUDITÓRIO",
    "CARDIOLOGIA",
    "CCIH",
    "CENTRO CIRURGICO",
    "CIHDOTT",
    "CLASSIFICAÇÃO DE RISCO",
    "CLINICA CIRÚRGICA",
    "CME",
    "COOFIC",
    "COORDENAÇÃO PS",
    "CURATIVO",
    "DIREÇÃO ADMINISTRATIVA DAF",
    "DIREÇÃO DE ENFERMAGEM",
    "DIREÇÃO GERAL",
    "DIREÇÃO TÉCNICA",
    "DSG",
    "ENDOSCOPIA",
    "ENTERAL",
    "FARMACIA",
    "FATURAMENTO",
    "HEMODIÁLISE",
    "INTERNAÇÃO",
    "JURÍDICO",
    "LABORATÓRIO",
    "LICITAÇÃO E COMPRAS",
    "MANUTENÇÃO DE EQUIPAMENTOS",
    "MANUTENÇÃO PREDIAL",
    "NEP",
    "NEUROCIRURGIA",
    "NIR",
    "NQS",
    "NUTRIÇÃO",
    "ORGANIZAÇÃO DE PRONTUÁRIOS",
    "OUVIDORIA",
    "PATRIMÔNIO",
    "PAULO RAMOS - RIV",
    "PLANEJAMENTO",
    "POSTO DE ENFERMAGEM",
    "PRESCRIÇÃO CLINICA MÉDICA",
    "PROTOCOLO",
    "RAIO X",
    "RECEPÇÃO",
    "REDE SENTINELA",
    "RESIDUOS",
    "RETAGUARDA 1",
    "RETAGUARDA 2",
    "RH",
    "SADT",
    "SALA 01 - CLINICA MÉDICA",
    "SALA 03 - PEQUENAS CIRURGIAS",
    "SALA 04 - ESPECIALIDADES",
    "SALA LARANJA",
    "SALA MULTI",
    "SALA PICS",
    "SALA VERMELHA",
    "SAME",
    "SANTA CASA - FARMACIA",
    "SANTA CASA - PRESCRIÇÃO",
    "SANTA CASA VASCULAR - ADM",
    "SDM",
    "SERVIÇO SOCIAL",
    "SESMT",
    "SESMT - MEDICINA DO TRABALHO",
    "SUPERVISÃO GERAL",
    "TOMOGRAFIA",
    "TRANSIÇÃO",
    "TRANSPORTE",
    "UCC - AGENCIA / LAB",
    "UCC - CAF",
    "UCC - CME",
    "UCC - ENFERMARIA",
    "UCC - ESTABILIZAÇÃO",
    "UCC - FARMACIA SATELITE",
    "UCC - NUTRIÇÃO",
    "UCC - PRESCRIÇÃO",
    "UCC - SERVIÇO SOCIAL",
    "UCC - SUPERVISÃO",
    "UCC- POSTO DE ENFERMAGEM",
    "UCI",
    "ULTRASSONOGRAFIA",
    "UPR",
    "UTI 1",
    "UTI 2",
    "VIGILANCIA EPIDEMIOLÓGICA"
  ]
};
const $ = (id) => document.getElementById(id);
// "Em análise" saiu do fluxo; continua aqui só para exibir e avançar pedidos antigos.
const states = ['Recebido','Aguardando ajuste','Em produção','Pronto para retirada','Entregue'];
const transitions = {
  'Recebido': ['Em produção','Aguardando ajuste'],
  'Em análise': ['Em produção','Aguardando ajuste'],
  'Aguardando ajuste': ['Em produção'],
  'Em produção': ['Aguardando ajuste','Pronto para retirada'],
  'Pronto para retirada': ['Entregue'],
  'Entregue': []
};
let orders = [];
let authorization = '';
let staffUser = null;
const date = (value) => value ? value.split('-').reverse().join('/') : 'A definir';
const stamp = (value) => new Intl.DateTimeFormat('pt-BR', {dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value));
function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
function notice(text) { $('notice').textContent = text; }

async function api(path, {data, staff = false} = {}) {
  const headers = {};
  if (staff) headers.Authorization = authorization;
  if (data) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method: data ? 'POST' : 'GET', headers,
    body: data ? JSON.stringify(data) : undefined, cache: 'no-store'
  });
  const isJson = response.headers.get('content-type')?.includes('application/json');
  if (!isJson) {
    const message = response.status === 404
      ? 'A API da gráfica não está disponível neste endereço.'
      : 'O servidor da gráfica retornou uma resposta inesperada.';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Não foi possível concluir a operação.');
    error.status = response.status;
    throw error;
  }
  return result;
}
function report(error) {
  notice(error.status ? error.message : 'Não foi possível comunicar com o servidor. Tente novamente.');
}
async function endSession() {
  if (authorization) {
    try { await api('/api/logout', {staff:true,data:{logout:true}}); }
    catch (error) { /* A sessão local ainda será encerrada. */ }
  }
  authorization = '';
  staffUser = null;
  $('catalog-admin').hidden = true;
  $('catalog-admin-list').replaceChildren();
  stopWatching();
  orders = [];
  $('staff-workspace').hidden = true;
  $('staff-access').hidden = false;
  $('staff-login').value = '';
  $('staff-password').value = '';
  $('staff-name').textContent = '';
  $('orders').replaceChildren();
  document.body.classList.remove('staff-mode');
}
const pageHashes = {new:'#novo', track:'#acompanhar', catalog:'#catalogo', queue:'#fila'};
const protocolPattern = /^GRA-[A-F0-9]{16}$/;
let successfulPublicAction = false;
async function show(id, remember = true) {
  if (remember && (location.hash !== pageHashes[id] || location.search)) history.pushState(null, '', location.pathname + pageHashes[id]);
  if (id !== 'queue' && authorization) await endSession();
  document.body.classList.toggle('login-mode', id === 'queue' && !authorization);
  $('queue-title').textContent = authorization ? 'Fila de produção' : 'Acesso da gráfica';
  $('login-intro').hidden = Boolean(authorization);
  for (const button of document.querySelectorAll('[data-view]')) {
    const active = button.dataset.view === id;
    button.setAttribute('aria-pressed', String(active));
    $(button.dataset.view).hidden = !active;
  }
  $('queue').hidden = id !== 'queue';
  $('internal-access').setAttribute('aria-pressed', String(id === 'queue'));
  renderInstallOffer();
  notice('');
  if (id === 'queue' && authorization) refreshQueue().catch(report);
  if (id === 'catalog') loadCatalog().catch(report);
}
$('theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  $('theme-toggle').setAttribute('aria-pressed', String(next === 'dark'));
  try { localStorage.setItem('grafica-tema', next); } catch (error) { /* Preferência só nesta visita. */ }
});
$('theme-toggle').setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark'));
$('internal-access').addEventListener('click', () => show('queue'));
for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click', () => show(button.dataset.view).catch(report));
function sectorMatch(value) {
  if (catalog.sectors.includes(value)) return value;
  const term = normalizeSearch(value);
  const matches = term ? catalog.sectors.filter(name => normalizeSearch(name) === term) : [];
  return matches.length === 1 ? matches[0] : '';
}
function setupSectorPicker() {
  const input = $('sector');
  const list = $('sector-options');
  const toggle = $('sector-toggle');
  const feedback = $('sector-feedback');
  let active = -1;
  let matching = [];
  const options = () => [...list.querySelectorAll('[role="option"]')];
  const validate = () => {
    const match = sectorMatch(input.value);
    input.setCustomValidity(input.value && !match ? 'Selecione um setor cadastrado na lista.' : '');
    return match;
  };
  const close = () => {
    list.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    toggle.setAttribute('aria-expanded', 'false');
    feedback.textContent = '';
  };
  const choose = (name) => {
    input.value = name;
    validate();
    close();
  };
  const open = (all = false) => {
    const terms = all ? [] : normalizeSearch(input.value).split(/\s+/).filter(Boolean);
    matching = catalog.sectors.filter(name => terms.every(term => normalizeSearch(name).includes(term)));
    active = -1;
    input.removeAttribute('aria-activedescendant');
    list.replaceChildren(...matching.map((name, index) => {
      const item = element('li', name);
      item.id = 'sector-option-' + index;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.addEventListener('click', () => choose(name));
      return item;
    }));
    if (!matching.length) {
      const empty = element('li', 'Nenhum setor encontrado.');
      empty.setAttribute('role', 'presentation');
      list.append(empty);
    }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-expanded', 'true');
    feedback.textContent = matching.length + ' setor(es) encontrado(s).';
    list.scrollTop = 0;
  };
  const highlight = (index) => {
    const items = options();
    if (!items.length) return;
    active = (index + items.length) % items.length;
    items.forEach((item, i) => item.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', items[active].id);
    items[active].scrollIntoView({block:'nearest'});
  };
  list.addEventListener('mousedown', event => event.preventDefault());
  toggle.addEventListener('mousedown', event => event.preventDefault());
  toggle.addEventListener('click', () => {
    const wasOpen = !list.hidden;
    input.focus();
    if (wasOpen) close(); else open(true);
  });
  input.addEventListener('focus', () => open(!!sectorMatch(input.value)));
  input.addEventListener('click', () => { if (list.hidden) open(!!sectorMatch(input.value)); });
  input.addEventListener('input', () => { validate(); open(); });
  input.addEventListener('blur', () => {
    const match = validate();
    if (match) input.value = match;
    close();
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.hidden) open(!!sectorMatch(input.value));
      highlight(active < 0 ? (event.key === 'ArrowDown' ? 0 : matching.length - 1) : active + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' && !list.hidden) {
      event.preventDefault();
      const match = active >= 0 ? matching[active] : validate();
      if (match) choose(match);
    } else if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      close();
    }
  });
  return () => { validate(); close(); };
}
const renderSectors = setupSectorPicker();
renderSectors();
for (const material of catalog.materials) $('materials').append(element('option', material));
// Filtros dos cards de contagem: "Aguardando" (tudo antes da produção) e "Sem recebimento".
const cardFilters = {waiting:'Aguardando (antes da produção)', unreceived:'Sem recebimento'};
for (const [value, label] of Object.entries(cardFilters)) { const option = element('option', label); option.value = value; $('filter').append(option); }
for (const state of states) $('filter').append(element('option', state));
function normalizeSearch(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();
}
function renderCatalog() {
  const words = normalizeSearch($('catalog-search').value).split(/\s+/);
  const matching = catalog.materials.filter((material) => words.every((word) => normalizeSearch(material).includes(word)));
  $('catalog-count').textContent = matching.length === 1 ? '1 impresso' : matching.length + ' impressos';
  $('catalog-list').replaceChildren(...matching.map((material) => {
    const row = element('li', '');
    const choose = element('button', material);
    choose.type = 'button';
    choose.addEventListener('click', () => {
      show('new');
      const first = $('request-items').querySelector('.item-material');
      const target = first.value ? addItemRow() : first;
      target.value = material;
      target.dispatchEvent(new Event('input'));
      target.focus();
    });
    row.append(choose);
    return row;
  }));
}
// Lista de sugestões própria (a lista nativa do navegador abre da largura do
// campo e corta os nomes): ocupa a largura do cartão do item e quebra linha.
let suggestionCount = 0;
function materialSuggestions(row, input) {
  const list = element('ul', '', 'material-suggestions');
  list.id = 'material-suggestions-' + (++suggestionCount);
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  input.autocomplete = 'off';
  let active = -1;
  const options = () => [...list.children];
  const close = () => { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const highlight = (index) => {
    const items = options();
    if (!items.length) return;
    active = (index + items.length) % items.length;
    items.forEach((item, i) => item.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', items[active].id);
    items[active].scrollIntoView({block: 'nearest'});
  };
  const choose = (name) => {
    input.value = name;
    close();
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    const quantity = row.querySelector(isMapMaterial(name) ? '.map-covers' : '.item-quantity');
    if (quantity && !quantity.value) quantity.focus();
  };
  const open = () => {
    const words = normalizeSearch(input.value).split(/\s+/).filter(Boolean);
    const matching = catalog.materials.filter((name) => words.every((word) => normalizeSearch(name).includes(word)));
    if (!matching.length || (matching.length === 1 && matching[0] === input.value)) { close(); return; }
    list.replaceChildren(...matching.map((name, index) => {
      const item = element('li', name);
      item.id = list.id + '-' + index;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.addEventListener('click', () => choose(name));
      return item;
    }));
    list.style.top = (input.offsetTop + input.offsetHeight + 4) + 'px';
    list.hidden = false;
    active = -1;
    input.setAttribute('aria-expanded', 'true');
    list.scrollTop = 0;
  };
  // Impede que o clique na lista tire o foco do campo antes de escolher.
  list.addEventListener('mousedown', (event) => event.preventDefault());
  input.addEventListener('focus', open);
  input.addEventListener('click', () => { if (list.hidden) open(); });
  input.addEventListener('input', (event) => { if (event.isTrusted) open(); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.hidden) open();
      highlight(active + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' && !list.hidden && active >= 0) {
      event.preventDefault();
      choose(options()[active].textContent);
    } else if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      close();
    }
  });
  return list;
}
const mapNumber = new Intl.NumberFormat('pt-BR');
function isMapMaterial(material) {
  return /^MAPAS?(?:$|[^\p{L}\p{N}_])/iu.test(material.trim());
}
function countInput(min, max, value = '') {
  const input = element('input', '');
  input.type = 'number'; input.min = String(min); input.max = String(max); input.step = '1';
  input.inputMode = 'numeric'; input.value = String(value); input.defaultValue = input.value;
  return input;
}
function inputCount(input) { return input.value === '' ? NaN : Number(input.value); }
function validCount(input) {
  const value = inputCount(input);
  return Number.isInteger(value) && value >= Number(input.min) && value <= Number(input.max);
}
function requestItem(row) {
  const material = row.querySelector('.item-material').value.trim();
  if (!isMapMaterial(material)) return {material, quantity:inputCount(row.querySelector('.item-quantity'))};
  return {material, covers:inputCount(row.querySelector('.map-covers')),
    sheetsPerCover:inputCount(row.querySelector('.map-sheets-per-cover'))};
}
function validRequestItem(item) {
  if (!item.material) return false;
  if (!isMapMaterial(item.material)) return Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 1000000;
  return [item.covers, item.sheetsPerCover].every(n => Number.isInteger(n) && n >= 1)
    && item.covers * (1 + item.sheetsPerCover) <= 1000000;
}
function mapParts(parts) {
  return mapNumber.format(parts.covers) + ' capas + ' + mapNumber.format(parts.sheets) + ' folhas internas' +
    (Number.isInteger(parts.sheetsPerCover) ? ' (' + mapNumber.format(parts.sheetsPerCover) + ' por capa)' : '');
}
function productionInput(item) {
  const total = Number.isInteger(item.printed) ? item.printed : item.quantity;
  if (!item.map) {
    const i = countInput(0, item.quantity, total);
    return {node:field('Vai imprimir · ' + item.material + ' (solicitado ' + mapNumber.format(item.quantity) + ')', i),
      fields:[i], read:() => inputCount(i), total:() => inputCount(i)};
  }
  const current = item.printedMap || item.map;
  const covers = countInput(0, item.map.covers, current.covers);
  const sheets = countInput(0, item.map.sheets, current.sheets);
  const group = element('fieldset', '', 'map-production');
  group.append(element('legend', item.material), element('p', 'Solicitado: ' + mapParts(item.map), 'muted'),
    field('Capas a imprimir', covers), field('Folhas internas a imprimir (total)', sheets));
  return {node:group, fields:[covers,sheets], read:() => ({covers:inputCount(covers),sheets:inputCount(sheets)}),
    total:() => inputCount(covers) + inputCount(sheets)};
}
function addItemRow() {
  const row = element('div', '', 'request-item');
  const material = element('input', '');
  material.className = 'item-material';
  material.type = 'text';
  material.placeholder = 'Nome do impresso';
  material.maxLength = 160;
  material.required = true;
  const quantity = element('input', '');
  quantity.className = 'item-quantity';
  quantity.type = 'number';
  quantity.min = '1'; quantity.max = '1000000'; quantity.step = '1';
  quantity.placeholder = 'Qtd.'; quantity.required = true; quantity.inputMode = 'numeric';
  const remove = element('button', 'Remover');
  remove.type = 'button'; remove.className = 'remove-item';
  remove.addEventListener('click', () => {
    if ($('request-items').children.length > 1) row.remove();
    for (const button of $('request-items').querySelectorAll('.remove-item')) button.hidden = $('request-items').children.length === 1;
  });
  // Nomes longos não cabem numa linha: mostra o nome completo logo abaixo do campo.
  const fullName = element('small', '', 'item-full-name');
  fullName.hidden = true;
  const showFullName = () => {
    material.title = material.value;
    fullName.textContent = material.value;
    fullName.hidden = !material.value || material.scrollWidth <= material.clientWidth;
  };
  material.addEventListener('input', showFullName);
  material.addEventListener('change', showFullName);
  const materialField = field('Impresso', material);
  materialField.append(fullName);
  const quantityField = field('Quantidade', quantity);
  const covers = countInput(1, 1000000);
  const sheets = countInput(1, 1000000);
  covers.className = 'map-covers';
  sheets.className = 'map-sheets-per-cover';
  const mapFields = element('div', '', 'map-request-fields');
  const total = element('p', '', 'muted');
  total.setAttribute('aria-live', 'polite');
  mapFields.append(field('Quantidade de capas', covers), field('Folhas internas por capa', sheets), total);
  function updateMapTotal() {
    const item = {material:material.value,covers:inputCount(covers),sheetsPerCover:inputCount(sheets)};
    const map = isMapMaterial(material.value);
    total.textContent = map && validRequestItem(item) ? mapNumber.format(item.covers * (1 + item.sheetsPerCover)) +
      ' impressos no total: ' + mapParts({...item,sheets:item.covers * item.sheetsPerCover}) + '.' : '';
    sheets.setCustomValidity(map && validCount(covers) && validCount(sheets) && !validRequestItem(item)
      ? 'O total de capas e folhas internas não pode ultrapassar 1.000.000.' : '');
  }
  function updateItemType() {
    const map = isMapMaterial(material.value);
    row.classList.toggle('is-map', map);
    quantityField.hidden = map; quantity.disabled = map; quantity.required = !map;
    mapFields.hidden = !map;
    covers.disabled = sheets.disabled = !map;
    covers.required = sheets.required = map;
    updateMapTotal();
  }
  material.addEventListener('input', updateItemType);
  material.addEventListener('change', updateItemType);
  covers.addEventListener('input', updateMapTotal);
  sheets.addEventListener('input', updateMapTotal);
  row.append(materialField, quantityField, mapFields, remove, materialSuggestions(row, material));
  updateItemType();
  $('request-items').append(row);
  remove.hidden = $('request-items').children.length === 1;
  for (const button of $('request-items').querySelectorAll('.remove-item')) button.hidden = $('request-items').children.length === 1;
  return material;
}
$('add-item').addEventListener('click', () => addItemRow().focus());
addItemRow();
$('catalog-search').addEventListener('input', renderCatalog);
$('urgent').addEventListener('change', () => {
  $('reasonLabel').hidden = !$('urgent').checked;
  $('reason').required = $('urgent').checked;
});
const LIMITE_PDF = 3 * 1024 * 1024;
const fileSize = (bytes) => bytes >= 1048576 ? (bytes / 1048576).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
function pdfProblem(file) {
  if (!file) return 'Escolha o arquivo em PDF ou desmarque a opção de enviar arquivo.';
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return 'O arquivo precisa estar em PDF.';
  if (file.size > LIMITE_PDF) return 'O PDF tem ' + fileSize(file.size) + '. O limite é 3 MB; envie um arquivo menor.';
  return '';
}
$('send-pdf').addEventListener('change', () => {
  $('pdf-box').hidden = !$('send-pdf').checked;
  $('pdf-file').required = $('send-pdf').checked;
  if (!$('send-pdf').checked) { $('pdf-file').value = ''; $('pdf-chosen').hidden = true; }
});
$('pdf-file').addEventListener('change', () => {
  const file = $('pdf-file').files[0];
  const problem = file && pdfProblem(file);
  $('pdf-chosen').hidden = !file;
  $('pdf-chosen').textContent = file ? (problem || 'Arquivo escolhido: ' + file.name + ' (' + fileSize(file.size) + ')') : '';
  if (problem) notice(problem);
});
function readPdf(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Não foi possível ler o PDF.'));
    reader.readAsDataURL(file);
  });
}
$('request').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  for (const key of ['sector','requester','specs','reason']) data[key] = data[key].trim();
  data.items = [...$('request-items').children].map(requestItem);
  data.sector = sectorMatch(data.sector);
  if (!data.sector || !data.requester || data.items.some(item => !validRequestItem(item)) || (data.urgent && !data.reason)) {
    notice('Preencha setor, solicitante, impresso e, se houver urgência, a justificativa.');
    return;
  }
  const pdfFile = $('send-pdf').checked ? $('pdf-file').files[0] : null;
  if ($('send-pdf').checked && pdfProblem(pdfFile)) {
    notice(pdfProblem(pdfFile));
    return;
  }
  const form = event.currentTarget;
  const submit = event.submitter || form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    if (pdfFile) data.pdf = {name: pdfFile.name, data: await readPdf(pdfFile)};
    const order = await api('/api/orders', {data: {...data, urgent:Boolean(data.urgent)}});
    form.reset();
    renderSectors();
    successfulPublicAction = true;
    $('request-items').replaceChildren();
    addItemRow();
    $('urgent').dispatchEvent(new Event('change'));
    $('send-pdf').dispatchEvent(new Event('change'));
    show('track');
    $('protocol').value = order.id;
    $('result').replaceChildren(followPanel(order), orderCard(order, false));
    notice('Pedido registrado. Seu protocolo é ' + order.id + '.');
  } catch (error) {
    report(error);
  } finally {
    submit.disabled = false;
  }
});
function orderField(label, value) {
  const item = element('div', '', 'order-field');
  item.append(element('span', label, 'order-label'), element('strong', value || 'Não informado'));
  return item;
}
function orderMilestones(order) {
  const summary = element('section', '', 'order-milestones');
  summary.setAttribute('aria-label', 'Etapas principais do pedido');
  // O fallback usa o histórico público já recebido se a versão anterior da API
  // ainda estiver ativa durante a atualização.
  const firstProduction = order.history?.find(event => event.state === 'Em produção');
  const production = order.productionStart || (firstProduction
    ? {time:firstProduction.time, name:firstProduction.actor?.name} : null);
  const milestones = [
    ['Recebimento confirmado', order.receivedAt, order.receivedBy?.name, 'Aguardando confirmação pela gráfica'],
    ['Início da produção', production?.time, production?.name, 'Produção ainda não iniciada']
  ];
  for (const [label, time, name, pending] of milestones) {
    const card = element('div', '', 'order-milestone');
    if (time) card.classList.add('order-receipt');
    card.append(element('span', label, 'order-label'));
    if (time) card.append(element('strong', stamp(time)));
    else if (name) card.append(element('p', 'Horário não informado', 'muted'));
    if (name) card.append(element('p', 'Por ' + name));
    else if (!time) card.append(element('p', pending, 'muted'));
    else card.append(element('p', 'Responsável não informado', 'muted'));
    summary.append(card);
  }
  return summary;
}
function chatPanel(order, staff) {
  const box = element('details', '', 'chat');
  box.open = Boolean(order.chatKey);
  box.append(element('summary', 'Conversa e PDF do pedido'));
  const key = element('input', '');
  key.type = order.chatKey ? 'text' : 'password';
  key.value = order.chatKey || '';
  key.autocomplete = 'off';
  if (!staff) box.append(field(order.chatKey ? 'Guarde a chave privada agora. Ela só aparece uma vez.' : 'Chave privada recebida no cadastro', key));
  const log = element('div', '');
  log.setAttribute('aria-live','polite');
  const compose = element('div', '');
  compose.hidden = true;
  const message = element('textarea', '');
  message.maxLength = 800;
  const actions = element('div', '', 'actions');
  function action(label, task, parent=actions) {
    const button = element('button', label);
    button.type = 'button';
    button.onclick = async () => {
      button.disabled = true;
      try { await task(); } catch(error) { log.replaceChildren(element('p',error.message)); }
      finally { button.disabled = false; }
    };
    parent.append(button);
  }
  async function load(extra={}) {
    const data = {id:order.id, ...extra};
    if (!staff) data.key = key.value.trim();
    const result = await api('/api/chat', {staff,data});
    log.replaceChildren();
    if (result.pdf) {
      const link = element('a','Abrir PDF autorizado');
      link.href = result.pdf;
      link.target = '_blank';
      link.rel = 'noreferrer';
      log.append(link);
    }
    if (!result.messages.length) log.append(element('p','Nenhuma mensagem.'));
    for (const m of result.messages) {
      const line = element('p',m.text);
      line.prepend(element('strong',(m.private?'Privada · ':'')+m.author+' · '+stamp(m.time)+' — '));
      log.append(line);
    }
    compose.hidden = false;
    if (extra.message) message.value = '';
  }
  action('Abrir / atualizar conversa',()=>load(),box);
  compose.append(field('Mensagem · não inclua dados de pacientes',message),actions);
  action(staff?'Enviar ao setor':'Enviar à gráfica',()=>load({message:message.value}));
  if (staff) action('Salvar nota privada',()=>load({message:message.value,private:true}));
  else if (pushSupported()) for (const stop of [false,true]) {
    action(stop?'Desativar avisos do chat':'Ativar avisos do chat',async()=>{
      if (!stop && await Notification.requestPermission() !== 'granted') throw Error('Permita notificações no navegador.');
      const sub = await pushSubscription(!stop);
      if (sub) await load({subscription:sub.toJSON(),stop});
      notice(stop?'Avisos do chat desligados.':'Avisos do chat ligados.');
    });
  }
  box.append(log,compose);
  return box;
}

function orderCard(order, staff) {
  const card = element('article', '', 'order');
  if (staff) card.dataset.orderId = order.id;
  const heading = element('div', '', 'order-head');
  const title = element('div', '', 'order-title');
  const protocol = element('span', order.id, 'order-protocol');
  if (!staff && navigator.clipboard) {
    const copy = element('button', 'Copiar', 'copy-protocol');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copiar protocolo ' + order.id);
    copy.addEventListener('click', () => navigator.clipboard.writeText(order.id).then(() => { copy.textContent = 'Copiado'; }, () => {}));
    const copyLink = element('button', 'Copiar link', 'copy-protocol');
    copyLink.type = 'button';
    copyLink.setAttribute('aria-label', 'Copiar link de acompanhamento');
    copyLink.addEventListener('click', async () => {
      if (!protocolPattern.test(order.id)) return;
      const link = new URL(location.pathname, location.origin);
      link.hash = 'protocolo=' + order.id;
      try { await navigator.clipboard.writeText(link.href); notice('Link copiado. Envie apenas para quem precisa acompanhar este pedido.'); }
      catch { notice('Não foi possível copiar. Você pode compartilhar o protocolo diretamente.'); }
    });
    protocol.append(copy, copyLink);
  }
  title.append(protocol, element('h3', (order.items?.length || 1) + ((order.items?.length || 1) === 1 ? ' impresso solicitado' : ' impressos solicitados')));
  const badges = element('div', '', 'order-badges');
  const shownState = displayState(order);
  const stateBadge = element('span', shownState, 'badge');
  stateBadge.dataset.state = shownState;
  badges.append(stateBadge);
  if (order.urgent) badges.append(element('span', 'Urgente', 'badge urgent'));
  if (staff && arrivedSerials.has(order.serial) && !order.receivedBy) {
    badges.prepend(element('span', 'Novo', 'badge new'));
    card.classList.add('is-new');
  }
  heading.append(title, badges);
  card.append(heading, progress(shownState));
  if (!staff) card.append(orderMilestones(order));
  const facts = element('div', '', 'order-facts');
  const sectorFact = orderField('Setor solicitante', order.sector);
  const requesterFact = orderField('Solicitante', order.requester);
  const quantityFact = orderField('Quantidade total', order.quantity.toLocaleString('pt-BR') + ' unidades');
  if (staff) {
    sectorFact.classList.add('order-field-key');
    requesterFact.classList.add('order-field-key');
    quantityFact.classList.add('order-field-key', 'order-field-quantity');
  }
  facts.append(
    sectorFact,
    requesterFact,
    quantityFact,
    orderField('Pedido enviado em', order.history?.[0]?.time ? stamp(order.history[0].time) : ''),
    orderField('Data necessária', date(order.needed)),
    orderField('Previsão da gráfica', date(order.estimate))
  );
  card.append(facts);
  const itemList = element('div', '', 'order-items');
  itemList.append(element('h4', 'Impressos deste pedido'));
  for (const item of order.items || [{material:order.material,quantity:order.quantity}]) {
    const line = element('div', '', 'order-item-line');
    const amount = element('strong', item.quantity.toLocaleString('pt-BR') + ' un.');
    if (Number.isInteger(item.printed)) {
      const done = ['Pronto para retirada','Entregue'].includes(order.state);
      amount.replaceChildren(element('span', 'Solicitado ' + item.quantity.toLocaleString('pt-BR') + ' un.'), element('span', (done ? 'Impresso ' : 'Gráfica vai imprimir ') + item.printed.toLocaleString('pt-BR') + ' un.'));
      amount.classList.add('printed-info');
      if (item.printed < item.quantity) amount.classList.add('printed-short');
    }
    const detail = element('div', '');
    detail.append(element('span', item.material));
    if (item.map) detail.append(element('small', 'Solicitado: ' + mapParts(item.map), 'muted map-breakdown'));
    if (item.printedMap) detail.append(element('small', 'Produção: ' + mapParts(item.printedMap), 'muted map-breakdown'));
    line.append(detail, amount);
    itemList.append(line);
  }
  card.append(itemList);
  if (order.specs || order.reason) {
    const notes = element('div', '', 'order-notes');
    if (order.specs) notes.append(orderField('Especificações', order.specs));
    if (order.reason) notes.append(orderField('Justificativa da urgência', order.reason));
    card.append(notes);
  }
  if (order.attachment) {
    const pdf = element('div', '', 'order-pdf');
    pdf.append(orderField('Arquivo PDF enviado pelo setor', order.attachment.name + ' · ' + fileSize(order.attachment.size)));
    if (staff && order.attachment.url) {
      const open = element('a', 'Abrir PDF', 'open-pdf');
      open.href = order.attachment.url;
      open.target = '_blank';
      open.rel = 'noopener';
      open.setAttribute('aria-label', 'Abrir o PDF ' + order.attachment.name + ' em nova aba');
      pdf.append(open);
    }
    card.append(pdf);
  }
  if (order.delivery) card.append(orderField('Entrega', order.delivery.quantity + ' unidades para ' + order.delivery.recipient));
  if (staff) {
    const receipt = element('p', order.receivedBy ? 'Recebido pela gráfica por ' + (order.receivedBy.historyName || order.receivedBy.name) + ' em ' + stamp(order.receivedAt) : 'Aguardando confirmação de recebimento pela gráfica.', 'order-receipt');
    card.append(receipt);
  }
  const history = element('details', '');
  const list = element('ol', '');
  order.history.forEach((event, index) => list.append(historyLine(order, event, index)));
  history.append(element('summary', 'Histórico do pedido'), list);
  card.append(history);
  if (staff && !order.receivedBy && order.state !== 'Entregue') {
    const receive = element('button', 'Confirmar recebimento', 'primary');
    receive.type = 'button';
    receive.addEventListener('click', async () => {
      receive.disabled = true;
      try {
        const changed = await api('/api/orders/' + order.id + '/status', {staff:true, data:{version:order.version, state:order.state, estimate:order.estimate, confirm:true}});
        showUpdatedOrder(order, changed);
        notice('Recebimento confirmado em seu nome.');
      } catch (error) { report(error); } finally { receive.disabled = false; }
    });
    card.append(receive);
  }
  if (staff && order.receivedBy && order.state !== 'Entregue') card.append(quickAction(order), editor(order));
  card.append(chatPanel(order,staff));
  return card;
}
// Cada linha do histórico diz o que aconteceu, quando e quem fez (quem confirmou, produziu, entregou...).
function historyLine(order, event, index) {
  const first = index === 0 && event.state === 'Recebido' && !event.actor;
  let note = event.note || '';
  let label = first ? 'Pedido enviado' : event.state;
  const confirmPrefix = 'Recebimento confirmado pela gráfica.';
  if (note.startsWith(confirmPrefix)) { label = 'Recebimento confirmado'; note = note.slice(confirmPrefix.length).trim(); }
  const who = event.actor?.historyName || event.actor?.name || (first ? order.requester + (order.sector ? ' (' + order.sector + ')' : '') : '');
  const line = element('li', '');
  line.append(element('strong', label), document.createTextNode(' · ' + stamp(event.time)));
  if (event.state === 'Entregue') {
    if (who) line.append(document.createTextNode(' · Entregue por: '), element('strong', who, 'history-actor'));
    const recipient = order.delivery?.recipient;
    if (recipient) line.append(document.createTextNode(' · Recebido por: '), element('strong', recipient, 'history-actor'));
  } else if (who) {
    line.append(document.createTextNode(' · por '), element('strong', who, 'history-actor'));
  }
  if (note) line.append(document.createTextNode(' · ' + note));
  return line;
}
// "Recebido" só aparece depois que a equipe confirma o recebimento; antes disso o pedido está "Novo pedido".
function displayState(order) {
  return order.state === 'Recebido' && !order.receivedBy ? 'Novo pedido' : order.state;
}
function progress(current) {
  const steps = ['Novo pedido','Recebido','Em produção','Pronto para retirada','Entregue'];
  // Pedidos antigos em "Em análise" aparecem entre Recebido e Em produção.
  const paused = current === 'Aguardando ajuste' || current === 'Em análise';
  const position = paused ? 2 : steps.indexOf(current);
  const box = element('div', '', 'order-progress');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'Etapa atual: ' + current);
  const list = element('ol', '');
  steps.forEach((step, index) => {
    const item = element('li', '', index < position ? 'done' : index === position ? 'current' : '');
    item.append(element('span', paused && index === position ? (current === 'Em análise' ? 'Análise' : 'Ajuste') : step === 'Pronto para retirada' ? 'Pronto' : step));
    list.append(item);
  });
  if (current === 'Aguardando ajuste') box.classList.add('paused');
  box.append(list);
  return box;
}
function field(label, control) {
  const wrapper = element('label', label);
  wrapper.append(control);
  return wrapper;
}
// Próxima etapa de cada pedido, com um botão direto no card (sem abrir "Mais opções").
const nextStep = {
  'Recebido': ['Em produção', 'Iniciar produção'],
  'Em análise': ['Em produção', 'Iniciar produção'],
  'Aguardando ajuste': ['Em produção', 'Retomar produção'],
  'Em produção': ['Pronto para retirada', 'Marcar como pronto'],
  'Pronto para retirada': ['Entregue', 'Registrar entrega']
};
function quickAction(order) {
  const box = element('div', '', 'quick-action');
  const step = nextStep[order.state];
  if (!step) return box;
  const [target, label] = step;
  const items = order.items || [{material:order.material,quantity:order.quantity}];
  const button = element('button', label, 'primary');
  button.type = 'button';
  box.append(button);
  async function send(extra, confirmButton) {
    button.disabled = true;
    if (confirmButton) confirmButton.disabled = true;
    try {
      const changed = await api('/api/orders/' + order.id + '/status', {staff:true, data:{state:target, estimate:order.estimate, version:order.version, ...extra}});
      showUpdatedOrder(order, changed);
      notice(order.id + ' · ' + target + '.');
    } catch (error) {
      if (error.status === 409) {
        try { await refreshQueue(); } catch { /* Mantém a mensagem do conflito. */ }
      }
      report(error);
    } finally {
      button.disabled = false;
      if (confirmButton) confirmButton.disabled = false;
    }
  }
  // "Marcar como pronto" é um clique só. Produção e entrega pedem só as quantidades, já preenchidas.
  if (target === 'Pronto para retirada') {
    button.addEventListener('click', () => send({}));
    return box;
  }
  const form = element('form', '', 'quick-form');
  form.hidden = true;
  const producing = target === 'Em produção';
  const production = producing ? items.map(productionInput) : [];
  const inputs = producing ? production.flatMap(control => control.fields) : items.map(item =>
    countInput(0, Number.isInteger(item.printed) ? item.printed : item.quantity,
      Number.isInteger(item.printed) ? item.printed : item.quantity));
  inputs.forEach(input => { input.required = true; });
  const recipient = element('input', '');
  recipient.maxLength = 100; recipient.placeholder = 'Nome de quem recebeu';
  recipient.autocomplete = 'off';
  form.append(element('p', producing ? 'Quanto a gráfica vai imprimir? Já vem com o solicitado; diminua se faltar papel.' : 'Confira as quantidades entregues e quem recebeu.', 'muted'));
  if (!producing) { recipient.required = true; form.append(field('Recebido por', recipient)); }
  if (producing) form.append(...production.map(control => control.node));
  else items.forEach((item, index) => form.append(field('Entregue · ' + item.material, inputs[index])));
  const confirm = element('button', producing ? 'Confirmar produção' : 'Confirmar entrega', 'primary');
  confirm.type = 'submit';
  const cancel = element('button', 'Cancelar');
  cancel.type = 'button';
  const actions = element('div', '', 'actions');
  actions.append(confirm, cancel);
  form.append(actions);
  box.append(form);
  button.addEventListener('click', () => {
    form.hidden = false; button.hidden = true;
    (producing ? inputs[0] : recipient).focus();
  });
  cancel.addEventListener('click', () => { form.hidden = true; button.hidden = false; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = producing ? production.map(control => control.read()) : inputs.map(inputCount);
    if (inputs.some(input => !validCount(input))) {
      notice(producing ? 'Informe quanto vai imprimir de cada impresso: de 0 até a quantidade solicitada.' : 'Confira as quantidades entregues.');
      return;
    }
    if (producing) { send({printedItems: values}, confirm); return; }
    if (!recipient.value.trim()) { notice('Informe quem recebeu os impressos.'); recipient.focus(); return; }
    if (!values.some(Boolean)) { notice('Informe pelo menos uma quantidade entregue.'); return; }
    send({recipient: recipient.value.trim(), deliveredItems: values}, confirm);
  });
  return box;
}
function editor(order) {
  const details = element('details', '');
  details.append(element('summary','Mais opções (ajuste, previsão, observação)'));
  const form = element('form', '', 'grid');
  const state = element('select', '');
  for (const option of [order.state, ...transitions[order.state]]) state.append(element('option', option));
  const estimate = element('input', '');
  estimate.type = 'date';
  estimate.value = order.estimate;
  const note = element('input', '');
  note.maxLength = 400;
  const recipient = element('input', '');
  recipient.maxLength = 100;
  const deliveryItems = order.items || [{material:order.material,quantity:order.quantity}];
  // Ao colocar em produção, a gráfica define quantas unidades vai imprimir (igual ou menor que o solicitado).
  const printedFields = deliveryItems.map(productionInput);
  const printedBox = element('fieldset', '', 'printed-box wide');
  printedBox.append(element('legend', 'Quantidade que a gráfica vai imprimir'), element('p', 'Já vem com a quantidade solicitada. Diminua se não for possível imprimir tudo (por exemplo, por falta de papel). O setor verá solicitado × impresso.', 'muted'), ...printedFields.map(control => control.node));
  const deliveryFields = deliveryItems.map(item => {
    const input = element('input', '');
    const limit = Number.isInteger(item.printed) ? item.printed : item.quantity;
    input.type = 'number'; input.min = '0'; input.max = String(limit);
    input.value = String(limit); input.required = true;
    return field('Entregue · ' + item.material, input);
  });
  // Ao informar a quantidade impressa, a entrega passa a ter esse limite.
  printedFields.forEach((control, index) => control.fields.forEach(input => input.addEventListener('input', () => {
    const combined = control.total();
    const value = Number.isInteger(combined) ? combined : deliveryItems[index].quantity;
    const delivered = deliveryFields[index].querySelector('input');
    delivered.max = String(value);
    if (Number(delivered.value) > value || delivered.value === delivered.defaultValue) { delivered.value = String(value); delivered.defaultValue = String(value); }
  })));
  const recipientLabel = field('Recebido por', recipient);
  const noteLabel = field('Observação para o setor', note);
  noteLabel.className = 'wide';
  form.append(field('Etapa', state),field('Previsão de atendimento',estimate),printedBox,noteLabel,recipientLabel,...deliveryFields);
  const save = element('button', 'Salvar atualização', 'primary');
  save.type='submit';
  const actions = element('div', '', 'actions wide');
  actions.append(save);
  form.append(actions);
  function toggleFields() {
    const delivering = state.value === 'Entregue';
    recipientLabel.hidden = !delivering;
    for (const item of deliveryFields) item.hidden = !delivering;
    recipient.required = delivering;
    // O bloco aparece ao colocar em produção e continua editável até a entrega.
    const producing = ['Em produção','Pronto para retirada','Entregue'].includes(state.value);
    printedBox.hidden = !producing;
    // Campos ocultos não devem bloquear o salvamento de outras etapas.
    for (const control of printedFields) for (const input of control.fields) {
      input.required = producing; input.disabled = !producing;
    }
    for (const label of deliveryFields) label.querySelector('input').disabled = !delivering;
    note.required = state.value === 'Aguardando ajuste' && state.value !== order.state;
  }
  state.addEventListener('change', toggleFields);
  toggleFields();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if ((recipient.required && !recipient.value.trim()) || (note.required && !note.value.trim())) {
      notice('Preencha os campos obrigatórios da atualização.');
      return;
    }
    const printedItems = printedBox.hidden ? null : printedFields.map(control => control.read());
    if (printedItems && printedFields.some(control => control.fields.some(input => !validCount(input)))) {
      notice('Informe quanto vai imprimir de cada impresso: de 0 até a quantidade solicitada.');
      return;
    }
    save.disabled = true;
    try {
      const changed = await api('/api/orders/' + order.id + '/status', {
        staff:true,
        data:{state:state.value, estimate:estimate.value, note:note.value.trim(),
          recipient:recipient.value.trim(), deliveredItems:deliveryFields.map(item => Number(item.querySelector("input").value)),
          printedItems, version:order.version}
      });
      showUpdatedOrder(order, changed);
      notice(order.id + ' atualizado.');
    } catch (error) {
      if (error.status === 409) {
        try { await refreshQueue(); } catch { /* Mantém a mensagem do conflito. */ }
      }
      report(error);
    } finally {
      save.disabled = false;
    }
  });
  details.append(form);
  return details;
}
async function lookup() {
  const id = $('protocol').value.trim().toUpperCase();
  $('result').replaceChildren();
  if (!id) return;
  if (!protocolPattern.test(id)) throw new Error('Informe um protocolo válido no formato GRA-.');
  const order = await api('/api/consult', {data:{id}});
  if ($('protocol').value.trim().toUpperCase() === id) {
    $('result').append(followPanel(order), orderCard(order, false));
    successfulPublicAction = true;
    renderInstallOffer();
  }
}
$('lookup').addEventListener('submit', (event) => {
  event.preventDefault();
  notice('');
  lookup().catch(report);
});
function matchesQueueSearch(order, phrase) {
  return [order.id, order.sector, ...(order.items || [{material:order.material}]).map(item => item.material)]
    .some(value => normalizeSearch(value).includes(phrase));
}
const deliveryCalendar = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Fortaleza', year:'numeric', month:'2-digit', day:'2-digit'});
function deliveryDay(time) {
  if (!Number.isFinite(time) || !Number.isFinite(new Date(time).getTime())) return '';
  const parts = Object.fromEntries(deliveryCalendar.formatToParts(new Date(time)).map(part => [part.type,part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}
function recentDeliveryDates(now = Date.now()) {
  const end = deliveryDay(now);
  // Subtrai 14 datas inteiras de calendário; hoje conta como o 15º dia.
  const start = new Date(Date.parse(end + 'T00:00:00Z') - 14 * 86400000).toISOString().slice(0,10);
  return {start,end};
}
function requestedDeliveryDates(mode, month, from, to, now = Date.now()) {
  if (mode === 'month') {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
    const start = month + '-01';
    const [y,m] = month.split('-').map(Number);
    const end = new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
    if (!end.startsWith(month + '-')) return null;
    return {start,end};
  }
  if (mode === 'range') {
    return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to
      ? {start:from,end:to} : null;
  }
  return recentDeliveryDates(now);
}
function deliveredDay(order) {
  if (order.state !== 'Entregue') return '';
  const event = (order.history || []).findLast(item => item.state === 'Entregue');
  return deliveryDay(event?.time);
}
function matchesDelivery(order, dates) {
  if (!dates) return false;
  const day = deliveredDay(order);
  return Boolean(day) && day >= dates.start && day <= dates.end;
}
const deliveryMonthFormat = new Intl.DateTimeFormat('pt-BR', {timeZone:'UTC', month:'long', year:'numeric'});
function deliveryMonths(list, now = Date.now()) {
  const [year,month] = deliveryDay(now).split('-').map(Number);
  // Mês atual e os 11 anteriores, mais qualquer mês com entrega no histórico.
  const months = new Set(Array.from({length:12}, (_,i) =>
    new Date(Date.UTC(year,month-1-i,1)).toISOString().slice(0,7)));
  for (const order of list) {
    const day = deliveredDay(order);
    if (day) months.add(day.slice(0,7));
  }
  return [...months].sort().reverse();
}
function updateDeliveryMonths() {
  const select = $('delivery-month');
  const months = [...new Set([...deliveryMonths(orders), ...knownDeliveryMonths])].sort().reverse();
  const values = Array.from(select.options).slice(1).map(option => option.value);
  if (months.length === values.length && months.every((value,i) => value === values[i])) return;
  const selected = select.value;
  const options = months.map(value => {
    const label = deliveryMonthFormat.format(new Date(value + '-01T00:00:00Z'));
    const option = element('option', label.charAt(0).toUpperCase() + label.slice(1));
    option.value = value;
    return option;
  });
  select.replaceChildren(select.options[0], ...options);
  select.value = months.includes(selected) ? selected : '';
}
function chosenDeliveryDates() {
  const mode = $('delivery-mode').value;
  if (mode === 'month') updateDeliveryMonths();
  return requestedDeliveryDates(mode, $('delivery-month').value, $('delivery-from').value, $('delivery-to').value);
}
function showDeliveryPeriod(active, dates) {
  $('delivery-period').hidden = !active;
  if (!active) return;
  const mode = $('delivery-mode').value;
  $('delivery-month-label').hidden = mode !== 'month';
  $('delivery-from-label').hidden = $('delivery-to-label').hidden = mode !== 'range';
  const local = date => date.split('-').reverse().join('/');
  $('delivery-period-hint').textContent = dates ? 'De ' + local(dates.start) + ' a ' + local(dates.end) + ' (inclusive).'
    : mode === 'month' ? 'Selecione o mês e o ano da entrega.'
    : 'Escolha as duas datas. A data inicial não pode ser posterior à final.';
}
function showUpdatedOrder(previous, changed) {
  const moved = previous.state !== changed.state || Boolean(previous.receivedBy) !== Boolean(changed.receivedBy);
  if (moved) {
    $('filter').value = isWaiting(changed) ? 'waiting' : changed.state;
    if (changed.state === 'Entregue' && !matchesDelivery(changed, chosenDeliveryDates())) $('delivery-mode').value = 'recent';
    if (!matchesQueueSearch(changed, normalizeSearch($('search').value))) $('search').value = '';
  }
  if (moved) queuePosition = {};
  loadQueue({focus:moved ? changed.id : ''}).catch(report);
}
let autosetSerial = 0;
let queueSequence = 0;
let queuePosition = {};
let knownDeliveryMonths = [];
function queue() {
  queuePosition = {};
  return loadQueue().catch(report);
}
async function loadQueue({focus = '', keepEdit = false} = {}) {
  if (!authorization) return;
  const credential = authorization;
  const iteration = ++queueSequence;
  const step = $('filter').value;
  const deliveredView = step === 'Entregue';
  const dates = deliveredView ? chosenDeliveryDates() : recentDeliveryDates();
  showDeliveryPeriod(deliveredView, dates);
  const params = new URLSearchParams({
    step, q:$('search').value, start:dates?.start || '', end:dates?.end || '', ...queuePosition, focus
  });
  const data = await api('/api/queue?' + params, {staff:true});
  if (credential !== authorization || iteration !== queueSequence) return;
  knownDeliveryMonths = data.months;
  if (deliveredView && $('delivery-mode').value === 'month') updateDeliveryMonths();
  autosetSerial = data.maxSerial;
  renderMetrics(data.counts, dates);
  if (keepEdit && busyEditing()) return;
  const sameOrders = JSON.stringify(orders.map(order => [order.id, order.version, arrivedSerials.has(order.serial)])) ===
    JSON.stringify(data.orders.map(order => [order.id, order.version, arrivedSerials.has(order.serial)]));
  orders = data.orders;
  if (!keepEdit || !sameOrders) $('orders').replaceChildren(...orders.map(order => orderCard(order, true)));
  $('count').textContent = (data.total ? orders.length + ' nesta página · ' + data.total + ' no filtro'
    : deliveredView ? (!dates ? '' : 'Nenhuma entrega no período selecionado.') : 'Nenhum pedido nesta fila.') +
    (data.hiddenDelivered ? ' · Consulte os pedidos já entregues por período em "Entregue".' : '');
  $('queue-pages').hidden = !data.previous && !data.next;
  $('queue-prev').disabled = !data.previous;
  $('queue-next').disabled = !data.next;
  $('queue-prev').onclick = () => { queuePosition = {before:data.previous}; loadQueue().catch(report); };
  $('queue-next').onclick = () => { queuePosition = {after:data.next}; loadQueue().catch(report); };
  if (focus) {
    const card = Array.from($('orders').children).find(item => item.dataset.orderId === focus);
    if (card) {
      card.tabIndex = -1;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'nearest'});
    }
  }
}
function isWaiting(order) {
  return Boolean(order.receivedBy) && ['Recebido', 'Aguardando ajuste', 'Em análise'].includes(order.state);
}
function inStep(order, step) {
  if (!step) return order.state !== 'Entregue';
  if (step === 'waiting') return isWaiting(order);
  if (step === 'unreceived') return order.state !== 'Entregue' && !order.receivedBy;
  // O filtro deve seguir a etapa exibida: um pedido novo ainda não foi confirmado.
  return displayState(order) === step;
}
// Os cards usam os mesmos critérios da fila.
// "Aguardando" reúne pedidos recebidos que esperam início ou retomada da produção.
// Pedidos ainda não confirmados ficam em "Sem recebimento".
function renderMetrics(counts, dates) {
  const {unreceived, waiting, 'Em produção':producing, 'Pronto para retirada':ready, Entregue:delivered} = counts;
  const current = $('filter').value;
  $('metrics').replaceChildren(...[
    [unreceived, 'sem recebimento', 'unreceived'],
    [waiting, 'aguardando', 'waiting'],
    [producing, 'em produção', 'Em produção'],
    [ready, ready === 1 ? 'pronto' : 'prontos', 'Pronto para retirada'],
    [delivered, delivered === 1 ? 'entregue' : 'entregues', 'Entregue']
  ].map(([value, text, step]) => {
    const tile = element('button', '');
    tile.type = 'button';
    tile.dataset.step = step;
    tile.setAttribute('aria-pressed', String(current === step));
    tile.title = current === step ? 'Mostrar todos de novo' : 'Mostrar só estes pedidos';
    tile.append(element('strong', String(value)), document.createTextNode(' ' + text));
    if (step === 'Entregue') tile.append(element('small',
      current === step && $('delivery-mode').value !== 'recent' ? 'Período escolhido' : 'Últimos 15 dias', 'metric-period'));
    return tile;
  }));
}
let searchQueueTimer;
$('search').addEventListener('input', () => { clearTimeout(searchQueueTimer); searchQueueTimer = setTimeout(queue, 200); });
$('filter').addEventListener('change', queue);
for (const id of ['delivery-mode','delivery-month','delivery-from','delivery-to']) $(id).addEventListener('change', queue);
// Tocar num card filtra a fila por ele; tocar de novo no card ativo volta para "Todas, exceto entregues".
$('metrics').addEventListener('click', (event) => {
  const tile = event.target.closest('button[data-step]');
  if (!tile) return;
  $('filter').value = $('filter').value === tile.dataset.step ? '' : tile.dataset.step;
  queue();
});
async function refreshQueue() {
  queuePosition = {};
  await loadQueue();
  lastSerial = Math.max(lastSerial, autosetSerial);
  clearUnseen();
}
// Avisos de novos pedidos: enquanto a área da equipe está aberta, a fila é
// conferida periodicamente. Pedido novo aparece em destaque, conta no título da
// aba, toca um som e, se permitido, gera uma notificação do navegador.
const WATCH_INTERVAL = 30000;
const baseTitle = document.title;
let lastSerial = 0, unseen = 0, watchTimer = null, audioContext = null, swRegistration = null;
const arrivedSerials = new Set();
function highestSerial(list) { return list.reduce((top, order) => Math.max(top, Number(order.serial) || 0), 0); }
function readSetting(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } }
function saveSetting(key, value) { try { localStorage.setItem(key, value); } catch { /* Preferência só nesta visita. */ } }
function soundOn() { return readSetting('grafica-som', '1') === '1'; }
function notificationsSupported() { return 'Notification' in window; }
function busyEditing() {
  const list = $('orders');
  return list.contains(document.activeElement) || Boolean(list.querySelector('details[open], .quick-form:not([hidden])'));
}
function unlockAudio() {
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
  } catch { audioContext = null; }
}
function playAlert() {
  if (!soundOn() || !audioContext) return;
  try {
    if (audioContext.state === 'suspended') audioContext.resume();
    const start = audioContext.currentTime + .05;
    [[880, 0], [1175, .22], [880, .6], [1175, .82]].forEach(([frequency, offset]) => {
      const tone = audioContext.createOscillator(), volume = audioContext.createGain();
      tone.type = 'sine'; tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, start + offset);
      volume.gain.linearRampToValueAtTime(.25, start + offset + .02);
      volume.gain.exponentialRampToValueAtTime(.001, start + offset + .2);
      tone.connect(volume).connect(audioContext.destination);
      tone.start(start + offset); tone.stop(start + offset + .21);
    });
  } catch { /* Sem som neste navegador. */ }
}
async function registerWorker() {
  if (swRegistration || !('serviceWorker' in navigator)) return swRegistration;
  try { swRegistration = await navigator.serviceWorker.register('/sw.js'); } catch { swRegistration = null; }
  return swRegistration;
}
async function systemNotification(title, body) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const options = {body, tag:'grafica-novo-pedido', renotify:true, requireInteraction:true};
  try {
    const registration = await registerWorker();
    if (registration) { await registration.showNotification(title, options); return; }
  } catch { /* Tenta a notificação simples abaixo. */ }
  try {
    const shown = new Notification(title, options);
    shown.onclick = () => { window.focus(); shown.close(); };
  } catch { /* Navegador sem notificação de sistema. */ }
}
function describe(order) {
  const items = order.items || [{material:order.material, quantity:order.quantity}];
  const first = items[0]?.material || 'impresso';
  return (order.urgent ? 'URGENTE · ' : '') + (order.sector || 'Setor') + ': ' + first + (items.length > 1 ? ' e mais ' + (items.length - 1) : '');
}
function updateUnseen() {
  document.title = unseen ? '(' + unseen + ') Pedido novo · ' + baseTitle : baseTitle;
  const tab = $('tab-requests');
  tab.querySelector('.tab-count')?.remove();
  if (unseen) {
    const count = element('span', String(unseen), 'tab-count');
    count.setAttribute('aria-label', unseen + (unseen === 1 ? ' pedido novo' : ' pedidos novos'));
    tab.append(count);
  }
  const banner = $('new-orders');
  banner.hidden = !unseen;
  banner.textContent = unseen === 1 ? '🔔 Chegou 1 pedido novo · Ver agora' : '🔔 Chegaram ' + unseen + ' pedidos novos · Ver agora';
}
function clearUnseen() { unseen = 0; updateUnseen(); }
function announce(fresh) {
  unseen += fresh.length;
  updateUnseen();
  playAlert();
  try { navigator.vibrate?.([250, 120, 250]); } catch { /* Sem vibração. */ }
  const title = fresh.length === 1 ? 'Novo pedido na gráfica' : fresh.length + ' novos pedidos na gráfica';
  const body = fresh.slice(0, 3).map(describe).join('\n') + (fresh.length > 3 ? '\n…' : '');
  // Com o push ligado, o próprio servidor já manda a notificação do sistema.
  if (!teamPushOn && (document.hidden || !document.hasFocus())) systemNotification(title, body);
}
async function watchOrders() {
  if (!authorization) return;
  const credential = authorization;
  let data;
  try { data = await api('/api/queue?since=' + lastSerial, {staff:true}); }
  catch (error) {
    if (error.status === 401 && authorization === credential) {
      stopWatching();
      notice('Sua sessão expirou e os avisos de novos pedidos pararam. Saia e entre novamente.');
    }
    return;
  }
  if (authorization !== credential) return;
  const fresh = data.arrivals.filter(order => order.serial > lastSerial);
  lastSerial = Math.max(lastSerial, data.maxSerial);
  for (const order of fresh) arrivedSerials.add(order.serial);
  // Não redesenha a lista enquanto alguém edita, mas atualiza os contadores.
  try { await loadQueue({keepEdit:true}); } catch { /* Nova tentativa no próximo ciclo. */ }
  if (fresh.length) announce(fresh);
}
function startWatching() {
  stopWatching();
  lastSerial = autosetSerial;
  watchTimer = setInterval(watchOrders, WATCH_INTERVAL);
  if (notificationsSupported() && Notification.permission === 'granted') registerWorker();
  renderAlertSettings();
  syncTeamPush();
}
function stopWatching() {
  clearInterval(watchTimer);
  watchTimer = null;
  lastSerial = 0;
  arrivedSerials.clear();
  clearUnseen();
}
function renderAlertSettings() {
  const supported = notificationsSupported();
  const permission = supported ? Notification.permission : 'unsupported';
  $('alert-sound').checked = soundOn();
  $('enable-alerts').hidden = !(permission === 'default' || (permission === 'granted' && pushSupported() && !teamPushOn));
  $('disable-alerts').hidden = !teamPushOn;
  $('alert-status').textContent = permission === 'granted' && !teamPushOn && pushSupported()
    ? 'As notificações estão permitidas, mas este aparelho não recebe avisos com o app fechado. Toque em "Ativar notificações".'
    : !supported && needsInstall()
    ? 'No iPhone e no iPad, adicione o site à Tela de Início (botão Compartilhar, depois "Adicionar à Tela de Início") e abra o app por lá para receber notificações.'
    : {
    granted: 'Notificações ativadas neste aparelho. Você será avisado de pedido novo mesmo com o app fechado.',
    denied: 'As notificações foram bloqueadas neste navegador. Para liberar, toque no cadeado ao lado do endereço do site e permita notificações. O aviso continua aparecendo na tela, no título da aba e com som.',
    default: 'Notificações ainda não ativadas neste aparelho. Toque em "Ativar notificações" e depois em Permitir.',
    unsupported: 'Este navegador não mostra notificações do sistema (no iPhone, só funciona com o site adicionado à Tela de Início). Mantenha a página aberta: o aviso aparece na tela, no título da aba e com som.'
  }[permission];
  $('alert-offer').hidden = !(supported && permission === 'default' && readSetting('grafica-avisos-oferta', '') !== 'dispensada');
}
async function enableAlerts() {
  unlockAudio();
  if (notificationsSupported() && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* Navegadores antigos usam callback. */ }
    if (Notification.permission === 'granted') await registerWorker();
  }
  let pushOk = false;
  if (notificationsSupported() && Notification.permission === 'granted' && pushSupported()) {
    saveSetting('grafica-push-equipe', '1');
    pushOk = await syncTeamPush();
  }
  renderAlertSettings();
  notice(pushOk
    ? 'Avisos ativados. Este aparelho será notificado de pedido novo mesmo com o app fechado.'
    : notificationsSupported() && Notification.permission === 'granted'
    ? 'Avisos ativados enquanto a página estiver aberta. Os avisos com o app fechado não foram ligados: ' + (pushProblem || 'este navegador não permitiu.')
    : 'Os avisos aparecerão na tela, no título da aba e com som enquanto a página estiver aberta.');
}
$('offer-enable').addEventListener('click', enableAlerts);
$('offer-dismiss').addEventListener('click', () => { saveSetting('grafica-avisos-oferta', 'dispensada'); renderAlertSettings(); });
$('enable-alerts').addEventListener('click', enableAlerts);
$('disable-alerts').addEventListener('click', async () => {
  saveSetting('grafica-push-equipe', '0');
  const subscription = await pushSubscription(false).catch(() => null);
  if (subscription) {
    try { await api('/api/push/stop', {data:{endpoint:subscription.endpoint, team:true}}); } catch (error) { report(error); return; }
  }
  teamPushOn = false;
  renderAlertSettings();
  notice('Avisos de pedido novo desligados neste aparelho.');
});
$('alert-sound').addEventListener('change', (event) => { saveSetting('grafica-som', event.target.checked ? '1' : '0'); if (event.target.checked) unlockAudio(); });
$('test-alert').addEventListener('click', () => {
  unlockAudio();
  playAlert();
  try { navigator.vibrate?.([250, 120, 250]); } catch { /* Sem vibração. */ }
  if (teamPushOn) {
    pushSubscription(false)
      .then(subscription => api('/api/push/test', {staff:true, data:{endpoint:subscription.endpoint}}))
      .then(() => notice('Aviso de teste enviado pelo servidor. Ele também chegaria com o app fechado.'))
      .catch(report);
    return;
  }
  systemNotification('Teste de aviso da gráfica', 'Assim você será avisado quando chegar um pedido novo.');
  notice(notificationsSupported() && Notification.permission === 'granted' ? 'Aviso de teste enviado.' : 'Som de teste tocado. Ative as notificações para receber avisos com a página em segundo plano.');
});
$('new-orders').addEventListener('click', async () => {
  selectStaffTab('requests');
  $('search').value = ''; $('filter').value = '';
  try { await refreshQueue(); } catch (error) { report(error); }
  document.querySelector('#orders .order.is-new')?.scrollIntoView({behavior:'smooth', block:'center'});
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && watchTimer) watchOrders(); });
$('staff-access').addEventListener('submit', async (event) => {
  event.preventDefault();
  const password = $('staff-password');
  const button = event.submitter || event.currentTarget.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  try {
    staffUser = await api('/api/login', {data:{login:$('staff-login').value, password:password.value}});
    authorization = 'Bearer ' + staffUser.token;
    $('staff-name').textContent = 'Olá, ' + staffUser.name;
    $('user-panel').hidden = !staffUser.admin;
    $('catalog-admin').hidden = !(staffUser.admin || staffUser.manageCatalog);
    $('tab-reports').hidden = !staffUser.admin;
    unlockAudio();
    await refreshQueue();
    startWatching();
    $('staff-access').hidden = true;
    $('staff-workspace').hidden = false;
    selectStaffTab('requests');
    document.body.classList.remove('login-mode');
    document.body.classList.add('staff-mode');
    $('queue-title').textContent = 'Fila de produção';
    $('login-intro').hidden = true;
    notice('');
  } catch (error) {
    authorization = '';
    report(error);
  } finally {
    password.value = '';
    button.disabled = false;
  }
});
async function selectStaffTab(tab) {
  if (tab === 'reports' && !staffUser?.admin) return;
  for (const name of ['requests', 'settings', 'reports']) {
    $('staff-' + name).hidden = tab !== name;
    $('tab-' + name).setAttribute('aria-selected', String(tab === name));
  }
  $('queue-title').textContent = {requests:'Solicitações',settings:'Ajustes',reports:'Relatórios'}[tab];
  if (tab === 'settings' && staffUser?.admin) loadTeam().catch(report);
  if (tab === 'settings' && (staffUser?.admin || staffUser?.manageCatalog)) loadCatalog().catch(report);
  if (tab === 'reports') {
    try {
      reportData = await api('/api/reports', {staff:true});
      prepareReportFilters();
      renderReport();
    } catch (error) { report(error); }
  }
}
let reportData = null;
const monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
function deliveryDate(item) {
  if (!item.time) return null;
  const parts = new Intl.DateTimeFormat('en-US', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(item.time));
  return Object.fromEntries(parts.map(part => [part.type,part.value]));
}
function deliveryShift(parts) {
  const hour = Number(parts.hour);
  return hour < 12 ? 'Manhã' : hour < 18 ? 'Tarde' : 'Noite';
}
function prepareReportFilters() {
  $('report-month').replaceChildren(element('option','Todos'));
  $('report-month').firstChild.value = '';
  monthNames.forEach((month,index) => {const option=element('option',month);option.value=String(index+1).padStart(2,'0');$('report-month').append(option);});
  $('report-year').replaceChildren(element('option','Todos'));
  $('report-year').firstChild.value = '';
  for (const year of [...new Set([...reportData.requests,...reportData.deliveries].map(item => deliveryDate(item)?.year).filter(Boolean))].sort().reverse()) $('report-year').append(element('option',year));
  $('report-sector').replaceChildren(element('option','Todos'));
  $('report-sector').firstChild.value = '';
  for (const sector of [...new Set([...reportData.requests,...reportData.deliveries].map(item => item.sector))].sort((a,b)=>a.localeCompare(b,'pt-BR'))) $('report-sector').append(element('option',sector));
}
function reportBars(id, rows) {
  const max = Math.max(1,...rows.map(row => row[1]));
  $(id).replaceChildren(...rows.slice(0,8).map(([label,value]) => {
    const item = element('div','','report-bar');
    const caption = element('div','','report-bar-caption');
    caption.append(element('span',label),element('strong',value.toLocaleString('pt-BR')));
    const track = element('div','','report-bar-track');
    const fill = element('div','','report-bar-fill');
    fill.style.width = (100*value/max)+'%';
    track.append(fill);item.append(caption,track);return item;
  }));
  if (!rows.length) $(id).append(element('p','Sem entregas para os filtros selecionados.','muted'));
}
function reportIndicators(rows) {
  const orders = new Map();
  const csv = [['Protocolo','Setor','Impresso','Solicitado','Planejado em aberto','Produzido','Entregue','Necessidade','Previsão','Pronto em','Recebimento (min)','Fila (min)','Produção (min)','Retirada (min)','Retornos à produção']];
  const minutes = (a,b) => a && b && b>=a ? Math.round((b-a)/60000) : null;
  function day(time) {
    const d = deliveryDate({time});
    return d ? [d.year,d.month,d.day].join('-') : '';
  }
  let planned=0, produced=0, delivered=0;
  for (const r of rows) {
    const first = state => r.steps.find(([s])=>s===state)?.[1];
    const start = first('Em produção'), ready = first('Pronto para retirada'), end = first('Entregue');
    const done = ['Pronto para retirada','Entregue'].includes(r.state);
    const returns = r.steps.filter(([s],i,a)=>s==='Em produção' && a[i-1]?.[0]!==s).length;
    const times = [minutes(r.time,r.receivedAt),minutes(r.receivedAt,start),minutes(start,ready),minutes(ready,end)];
    const rework = Math.max(0,returns-1);
    orders.set(r.id,{times,rework,deadline:r.estimate,ready:day(ready),done});
    planned += done ? 0 : r.printed ?? 0;
    produced += done ? r.printed ?? 0 : 0;
    delivered += r.deliveredUnits ?? 0;
    csv.push([r.id,r.sector,r.material,r.quantity,done?null:r.printed,done?r.printed:null,r.deliveredUnits,
      r.needed,r.estimate,day(ready),...times,rework]);
  }
  $('report-csv').onclick = () => {
    function quote(value) {
      const safe = String(value ?? '').replace(/^\s*[=+@-]/,"'$&");
      return '"' + safe.replaceAll('"','""') + '"';
    }
    const content = csv.map(row=>row.map(quote).join(';')).join('\r\n');
    const link = element('a','');
    link.href = URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}));
    link.download = 'solicitacoes.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  };
  const all = [...orders.values()], today = day(Date.now());
  const averages = ['Recebimento','Fila','Produção com pausas','Retirada'].map((label,i)=>{
    const values = all.map(o=>o.times[i]).filter(Number.isFinite);
    return [label+' · média em min',values.length?Math.round(values.reduce((a,b)=>a+b)/values.length):'—'];
  });
  return [['Planejadas em aberto',planned],['Produzidas',produced],['Entregues dos pedidos selecionados',delivered],
    ['Retornos à produção',all.reduce((n,o)=>n+o.rework,0)],
    ['Prontos até a previsão',all.filter(o=>o.ready && o.deadline && o.ready<=o.deadline).length],
    ['Prontos com atraso',all.filter(o=>o.ready && o.deadline && o.ready>o.deadline).length],
    ['Abertos em atraso',all.filter(o=>!o.done && o.deadline && today>o.deadline).length],...averages];
}

function renderReport() {
  if (!reportData) return;
  const selected = reportData.deliveries.map(item => ({...item,parts:deliveryDate(item)})).filter(item => item.parts &&
    (!$('report-month').value || item.parts.month === $('report-month').value) &&
    (!$('report-year').value || item.parts.year === $('report-year').value) &&
    (!$('report-sector').value || item.sector === $('report-sector').value) &&
    (!$('report-shift').value || deliveryShift(item.parts) === $('report-shift').value));
  const requests = reportData.requests.map(item => ({...item,parts:deliveryDate(item)})).filter(item => item.parts &&
    (!$('report-month').value || item.parts.month === $('report-month').value) &&
    (!$('report-year').value || item.parts.year === $('report-year').value) &&
    (!$('report-sector').value || item.sector === $('report-sector').value) &&
    (!$('report-shift').value || deliveryShift(item.parts) === $('report-shift').value));
  const total = selected.reduce((sum,item) => sum+item.quantity,0);
  const requestedTotal = requests.reduce((sum,item) => sum+item.quantity,0);
  const requestCount = new Set(requests.map(item=>item.id)).size;
  $('report-metrics').replaceChildren(...[['Pedidos',requestCount],['Unidades solicitadas',requestedTotal],...reportIndicators(requests),['Unidades por data de entrega',total],['Pedidos urgentes',new Set(requests.filter(item=>item.urgent).map(item=>item.id)).size],['Aguardando recebimento',new Set(requests.filter(item=>!item.receivedBy).map(item=>item.id)).size],['Entregas',new Set(selected.map(item=>item.id)).size]].map(([label,value])=>{
    const item=element('div','','report-stat');item.append(element('strong',value.toLocaleString('pt-BR')),element('span',label));return item;
  }));
  function grouped(items,key) {
    const values=new Map();for(const item of items)values.set(key(item),(values.get(key(item))||0)+item.quantity);
    return [...values].sort((a,b)=>b[1]-a[1]);
  }
  reportBars('report-request-sectors',grouped(requests,item=>item.sector));
  reportBars('report-request-materials',grouped(requests,item=>item.material));
  reportBars('report-sectors',grouped(selected,item=>item.sector));
  reportBars('report-materials',grouped(selected,item=>item.material));
  reportBars('report-shifts',grouped(selected,item=>deliveryShift(item.parts)));
  reportBars('report-months',monthNames.map((name,index)=>[name,selected.filter(item=>Number(item.parts.month)===index+1).reduce((sum,item)=>sum+item.quantity,0)]));
  $('report-request-rows').replaceChildren(...requests.sort((a,b)=>b.time-a.time).slice(0,100).map(item=>{
    const row=element('tr','');
    for(const value of [stamp(item.time),item.id,item.sector,item.requester,item.material,item.quantity.toLocaleString('pt-BR')+(item.map?' · '+mapParts(item.map):''),Number.isInteger(item.printed)?(['Pronto para retirada','Entregue'].includes(item.state)?'Produzido · ':'Plano · ')+item.printed.toLocaleString('pt-BR')+(item.printedMap?' · '+mapParts(item.printedMap):''):'—',item.state==='Recebido'&&!item.receivedBy?'Novo pedido':item.state,item.receivedBy||'Aguardando'])row.append(element('td',value));
    return row;
  }));
  $('report-rows').replaceChildren(...selected.sort((a,b)=>b.time-a.time).slice(0,100).map(item=>{
    const row=element('tr','');
    for(const value of [stamp(item.time),item.sector,item.material,deliveryShift(item.parts),item.staff||'Não informado',item.quantity.toLocaleString('pt-BR')])row.append(element('td',value));
    return row;
  }));
}
for(const id of ['report-month','report-year','report-sector','report-shift'])$(id).addEventListener('change',renderReport);
$('tab-requests').addEventListener('click', () => selectStaffTab('requests'));
$('tab-settings').addEventListener('click', () => selectStaffTab('settings'));
$('tab-reports').addEventListener('click', () => selectStaffTab('reports'));
$('refresh').addEventListener('click', () => refreshQueue().catch(report));
$('logout').addEventListener('click', async () => {
  await endSession();
  await show('new');
  notice('Acesso da equipe encerrado.');
});

async function loadCatalog() {
  // O catálogo vem todo do servidor: o que o administrador edita ou apaga vale para todos.
  catalog.materials = (await api('/api/catalog')).sort((a,b) => a.localeCompare(b, 'pt-BR'));
  $('materials').replaceChildren(...catalog.materials.map(name => element('option', name)));
  renderCatalog();
  renderCatalogAdmin();
}
// Gestão de impressos usa uma permissão própria, também conferida pela API.
function renderCatalogAdmin() {
  if (!(staffUser?.admin || staffUser?.manageCatalog)) { $('catalog-admin-list').replaceChildren(); return; }
  const words = normalizeSearch($('catalog-admin-search').value).split(/\s+/);
  const matching = catalog.materials.filter((name) => words.every((word) => normalizeSearch(name).includes(word)));
  $('catalog-admin-count').textContent = matching.length === 1 ? '1 impresso' : matching.length + ' impressos';
  $('catalog-admin-list').replaceChildren(...matching.map(catalogAdminItem));
}
function catalogAdminItem(name) {
  const card = element('div','','team-member');
  const header = element('div','','member-head');
  header.append(element('strong', name));
  const actions = element('div','','actions');
  const edit = element('button','Editar');
  edit.type = 'button';
  const remove = element('button','Apagar','danger');
  remove.type = 'button';
  actions.append(edit, remove);
  const form = element('form','');
  form.hidden = true;
  const input = element('input','');
  Object.assign(input, {required:true, maxLength:160, value:name});
  input.setAttribute('aria-label','Novo nome de ' + name);
  const save = element('button','Salvar nome','primary');
  const cancel = element('button','Cancelar');
  cancel.type = 'button';
  form.append(input, save, cancel);
  card.append(header, actions, form);
  edit.addEventListener('click', () => { form.hidden = !form.hidden; if (!form.hidden) { input.value = name; input.focus(); } });
  cancel.addEventListener('click', () => { form.hidden = true; });
  async function send(path, data, message) {
    for (const button of card.querySelectorAll('button')) button.disabled = true;
    try {
      await api(path, {staff:true,data});
      notice(message);
      await loadCatalog();
    } catch (error) {
      report(error);
      for (const button of card.querySelectorAll('button')) button.disabled = false;
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const novo = input.value.trim().toLocaleUpperCase('pt-BR');
    if (!novo || novo === name) { form.hidden = true; return; }
    send('/api/catalog/edit', {name, newName:novo}, 'Impresso renomeado para "' + novo + '".');
  });
  remove.addEventListener('click', () => {
    if (!confirm('Apagar "' + name + '" do catálogo? Ele deixa de aparecer para os setores. Pedidos já feitos com esse impresso não mudam.')) return;
    send('/api/catalog/delete', {name}, 'Impresso "' + name + '" apagado do catálogo.');
  });
  return card;
}
$('catalog-admin-search').addEventListener('input', renderCatalogAdmin);
for (const [id, path] of [['add-material','/api/catalog'], ['add-user','/api/users']]) {
  $(id).addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      if (id === 'add-material' && catalog.materials.some(name => normalizeSearch(name) === normalizeSearch(data.name))) throw new Error('Este impresso já existe no catálogo.');
      const result = await api(path, {staff:true,data});
      form.reset();
      if (id === 'add-material') await loadCatalog();
      if (result.initialAccessClosed) {
        await endSession();
        await show('queue');
        notice('Administrador cadastrado. A senha geral de acesso inicial foi desativada. Entre agora com a nova conta individual.');
        return;
      }
      if (id === 'add-user') await loadTeam();
      notice(id === 'add-material' ? 'Impresso adicionado ao catálogo de todos os setores.' : 'Integrante cadastrado. Já pode entrar com sua conta individual.');
    } catch (error) { notice(error.message); } finally { button.disabled = false; }
  });
}
async function loadTeam() {
  const members = await api('/api/users', {staff:true});
  $('team-list').replaceChildren(...members.map(teamMember));
  if (!members.length) $('team-list').append(element('p','Nenhum integrante cadastrado.','muted'));
}
function teamMember(member) {
  const card = element('div','','team-member' + (member.active ? '' : ' inactive'));
  const header = element('div','','member-head');
  const title = element('span','');
  title.append(element('strong',member.name), document.createTextNode(' · ' + member.login));
  const status = (member.role === 'admin' ? 'Administrador' : 'Equipe da gráfica') + ' · ' + (member.active ? 'Ativo' : 'Desativado');
  if (member.historyName) title.append(element('small',' · No histórico: ' + member.historyName,'muted'));
  header.append(title, element('span',status,'badge'));
  const actions = element('div','','actions');
  const isSelf = staffUser?.login === member.login;
  const toggle = element('button', member.active ? 'Desativar' : 'Reativar');
  toggle.type = 'button';
  toggle.disabled = isSelf && member.active;
  if (toggle.disabled) toggle.title = 'Você não pode desativar a própria conta.';
  const edit = element('button','Editar');
  edit.type = 'button';
  edit.setAttribute('aria-label','Editar cadastro de ' + member.name);
  edit.setAttribute('aria-expanded','false');
  const editForm = element('form','','edit-member');
  editForm.hidden = true;
  const nameInput = element('input','');
  Object.assign(nameInput, {type:'text', required:true, maxLength:100, autocomplete:'off', value:member.name});
  const shortInput = element('input','');
  Object.assign(shortInput, {type:'text', maxLength:60, autocomplete:'off', value:member.historyName || '', placeholder:'Ex.: Maria Silva'});
  const shortField = field('Nome abreviado (opcional)', shortInput);
  shortField.append(element('small','Aparece no histórico. Deixe em branco para usar o nome completo.','muted'));
  const saveName = element('button','Salvar alterações','primary');
  saveName.type = 'submit';
  const cancelName = element('button','Cancelar');
  cancelName.type = 'button';
  const editActions = element('div','','actions');
  editActions.append(saveName, cancelName);
  editForm.append(field('Nome completo', nameInput), shortField, editActions);
  const change = element('button','Trocar senha');
  change.type = 'button';
  const form = element('form','');
  form.hidden = true;
  const input = element('input','');
  Object.assign(input, {type:'password', required:true, minLength:6, maxLength:10, pattern:'[A-Za-z0-9]{6,10}', autocomplete:'new-password', placeholder:'Nova senha (6 a 10 caracteres)', title:'De 6 a 10 letras (A–Z) e/ou números, sem espaços ou símbolos'});
  input.setAttribute('aria-label','Nova senha de ' + member.name);
  const save = element('button','Salvar senha','primary');
  form.append(input, save);
  actions.append(edit, change, toggle);
  if (member.role !== 'admin') {
    const catalogAccess = element('button', member.manageCatalog ? 'Remover gestão de impressos' : 'Permitir gestão de impressos');
    catalogAccess.type = 'button';
    catalogAccess.setAttribute('aria-label', catalogAccess.textContent + ' para ' + member.name);
    catalogAccess.addEventListener('click', () => update({manageCatalog:!member.manageCatalog},
      member.manageCatalog ? 'Permissão de catálogo removida de ' + member.name + '.' :
        member.name + ' já pode editar e apagar impressos. Peça para sair e entrar de novo para aparecerem os controles.'));
    actions.append(catalogAccess);
  }
  card.append(header, actions, editForm, form);
  function showEdit(open) {
    editForm.hidden = !open;
    edit.setAttribute('aria-expanded', String(open));
    if (open) {
      form.hidden = true;
      nameInput.value = member.name;
      shortInput.value = member.historyName || '';
      nameInput.focus();
    }
  }
  edit.addEventListener('click', () => showEdit(editForm.hidden));
  cancelName.addEventListener('click', () => { showEdit(false); edit.focus(); });
  editForm.addEventListener('submit', event => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!name) { notice('Preencha o nome completo.'); nameInput.focus(); return; }
    const historyName = shortInput.value.trim();
    const data = {};
    if (name !== member.name) data.name = name;
    if (historyName !== (member.historyName || '')) data.historyName = historyName;
    if (Object.keys(data).length === 0) { showEdit(false); edit.focus(); return; }
    update(data, 'Cadastro do integrante atualizado.');
  });
  change.addEventListener('click', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) { showEdit(false); input.focus(); }
  });
  async function update(data, message) {
    const buttons = Array.from(card.querySelectorAll('button')).filter(button => !button.disabled);
    for (const button of buttons) button.disabled = true;
    try {
      const updated = await api('/api/users/' + encodeURIComponent(member.login), {staff:true,data});
      if (isSelf && data.name) {
        staffUser.name = updated.name;
        $('staff-name').textContent = 'Olá, ' + updated.name;
      }
      notice(message);
      await loadTeam();
    } catch (error) {
      report(error);
      for (const button of buttons) button.disabled = false;
    }
  }
  toggle.addEventListener('click', () => {
    if (member.active && !confirm('Desativar a conta de ' + member.name + '? A pessoa não conseguirá mais entrar.')) return;
    update({active:!member.active}, member.active ? member.name + ' foi desativado(a) e saiu do sistema.' : member.name + ' pode entrar novamente.');
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    update({password:input.value}, 'Senha de ' + member.name + ' alterada. Avise a pessoa da nova senha.');
  });
  return card;
}
// ---------- App instalável (PWA) e notificações push ----------
// O service worker recebe as notificações do servidor mesmo com o app fechado.
// Equipe: aviso de pedido novo. Setor: aviso quando o pedido muda de etapa.
let teamPushOn = false, installPrompt = null, pushProblem = '';
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function needsInstall() { return isApple() && !standalone(); }
function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && notificationsSupported(); }
function base64Key(text) {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function pushSubscription(create) {
  if (!pushSupported()) return null;
  const registration = await registerWorker();
  if (!registration) return null;
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription && create) {
    const {publicKey} = await api('/api/push/key');
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('O serviço de notificações do navegador não respondeu. Tente novamente em instantes.')), 20000); });
    try {
      subscription = await Promise.race([registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:base64Key(publicKey)}), timeout]);
    } catch (error) {
      if (error.status || error.message.startsWith('O serviço')) throw error;
      throw new Error(error.name === 'NotAllowedError'
        ? 'O navegador não permitiu as notificações. Confira se o site tem permissão (no modo anônimo elas não funcionam).'
        : 'Este navegador não conseguiu ativar as notificações.');
    } finally { clearTimeout(timer); }
  }
  return subscription;
}
async function askPermission() {
  if (!notificationsSupported()) return false;
  if (Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* Navegadores antigos usam callback. */ }
  }
  return Notification.permission === 'granted';
}
// Liga o push da equipe neste aparelho, se a pessoa já permitiu e não desligou.
async function syncTeamPush() {
  teamPushOn = false;
  pushProblem = '';
  if (!authorization || !pushSupported() || Notification.permission !== 'granted' || readSetting('grafica-push-equipe', '1') !== '1') {
    renderAlertSettings();
    return false;
  }
  try {
    const subscription = await pushSubscription(true);
    if (subscription) {
      await api('/api/push/team', {staff:true, data:{subscription:subscription.toJSON()}});
      teamPushOn = true;
    }
  } catch (error) { teamPushOn = false; pushProblem = error.message || ''; }
  renderAlertSettings();
  return teamPushOn;
}
function followPanel(order) {
  const box = element('div', '', 'alert-strip follow-strip');
  if (order.state === 'Entregue') { box.hidden = true; return box; }
  const text = element('p', '');
  const actions = element('div', '', 'actions');
  const button = element('button', '', 'primary');
  button.type = 'button';
  box.append(text, actions);
  function render(following) {
    actions.replaceChildren();
    if (order.state === 'Pronto para retirada') {
      text.textContent = 'Seu pedido está pronto. Já pode retirar os impressos na gráfica.';
      return;
    }
    if (!pushSupported()) {
      text.textContent = needsInstall()
        ? 'Para receber avisos deste pedido no iPhone, adicione o site à Tela de Início (Compartilhar, depois "Adicionar à Tela de Início"), abra o app e consulte o protocolo por lá.'
        : 'Este navegador não recebe notificações. Guarde o protocolo e consulte aqui o andamento.';
      return;
    }
    if (Notification.permission === 'denied') {
      text.textContent = 'As notificações estão bloqueadas neste navegador. Para receber avisos, libere as notificações nas configurações do site.';
      return;
    }
    text.textContent = following
      ? '🔔 Avisos ativados. Você receberá neste aparelho um aviso quando o pedido estiver pronto para retirada.'
      : 'Ative os avisos para saber quando seu pedido estiver pronto para retirada.';
    button.textContent = following ? 'Parar avisos' : 'Avisar-me quando estiver pronto';
    button.className = following ? '' : 'primary';
    actions.append(button);
  }
  let following = false;
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      if (following) {
        const subscription = await pushSubscription(false);
        if (subscription) await api('/api/push/stop', {data:{endpoint:subscription.endpoint, id:order.id}});
        following = false;
        notice('Avisos deste pedido desligados neste aparelho.');
      } else {
        if (!(await askPermission())) { render(false); notice('Permita as notificações para receber os avisos do pedido.'); return; }
        const subscription = await pushSubscription(true);
        if (!subscription) throw new Error('Este navegador não conseguiu ativar as notificações.');
        const status = await api('/api/push/follow', {data:{id:order.id, subscription:subscription.toJSON()}});
        following = status.protocols.includes(order.id);
        notice(following ? 'Pronto. Você receberá um aviso quando o pedido ' + order.id + ' mudar de etapa.' : '');
      }
      render(following);
    } catch (error) {
      notice(error.message || 'Não foi possível ativar os avisos. Tente novamente.');
    } finally { button.disabled = false; }
  });
  render(false);
  // Confere se este aparelho já acompanha o pedido.
  if (pushSupported() && Notification.permission === 'granted') {
    pushSubscription(false).then(subscription => subscription && api('/api/push/status', {data:{endpoint:subscription.endpoint}}))
      .then(status => { if (status) { following = status.protocols.includes(order.id); render(following); } })
      .catch(() => {});
  }
  return box;
}
// Abre a tela indicada no endereço (atalhos do app e cliques nas notificações).
async function openFromUrl(url) {
  const address = new URL(url, location.href);
  if (address.origin !== location.origin) return;
  const params = address.searchParams;
  const fragment = address.hash.slice(1);
  const protocol = (params.get('protocolo') || new URLSearchParams(fragment).get('protocolo') || '').trim().toUpperCase();
  if (protocol) {
    if (!protocolPattern.test(protocol)) { await show('track', false); notice('O protocolo no link não é válido.'); return; }
    if (authorization) { notice('Pedido ' + protocol + ' atualizado.'); return; }
    await show('track', false);
    $('protocol').value = protocol;
    await lookup();
  } else if (params.has('fila') || fragment === 'fila') {
    if (authorization) { selectStaffTab('requests'); await refreshQueue(); }
    else await show('queue', false);
  } else {
    const page = params.has('acompanhar') ? 'track' : Object.keys(pageHashes).find(key => pageHashes[key] === address.hash);
    await show(page || 'new', false);
  }
}
window.addEventListener('hashchange', () => openFromUrl(location.href).catch(report));

navigator.serviceWorker?.addEventListener('message', (event) => {
  const message = event.data || {};
  if (message.type === 'grafica-abrir') openFromUrl(message.url).catch(report);
  if (message.type === 'grafica-push') {
    const data = message.data || {};
    if (data.kind === 'team' && watchTimer) watchOrders();
    if (data.kind === 'order' && !$('track').hidden && data.tag && $('protocol').value.trim().toUpperCase() === data.tag) lookup().catch(() => {});
  }
});
function renderInstallOffer() {
  const dismissed = readSetting('grafica-instalar', '') === 'dispensado';
  const appleHint = needsInstall();
  $('install-offer').hidden = !successfulPublicAction || $('track').hidden || dismissed || standalone() || !(installPrompt || appleHint);
  $('install-app').hidden = !installPrompt;
  $('install-text').textContent = installPrompt
    ? 'Instale a Gráfica para abrir mais rápido e receber avisos.'
    : 'No iPhone ou iPad: Compartilhar → Adicionar à Tela de Início.';
}
window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event; renderInstallOffer(); });
window.addEventListener('appinstalled', () => { installPrompt = null; renderInstallOffer(); notice('App da Gráfica instalado.'); });
$('install-app').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch { /* Sem resposta. */ }
  installPrompt = null;
  renderInstallOffer();
});
$('install-dismiss').addEventListener('click', () => { saveSetting('grafica-instalar', 'dispensado'); renderInstallOffer(); });
registerWorker();
renderInstallOffer();
if (location.search || location.hash) {
  const start = location.href;
  if (location.search) {
    const params = new URL(start).searchParams;
    const view = params.has('fila') ? '#fila' : params.has('protocolo') || params.has('acompanhar') ? '#acompanhar' : '';
    history.replaceState(null, '', location.pathname + (location.hash || view));
  }
  openFromUrl(start).catch(report);
}
loadCatalog().catch(report);
