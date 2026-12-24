// The organizer's page. Plain DOM; every piece of data goes in as text, never as markup.
const STATUS = { upcoming: '還沒開始', running: '進行中', ended: '已結束', disabled: '已停用' }
const ACTIONS = {
  'create-event': '建立活動',
  'update-event': '修改活動',
  'extend-event': '延長活動',
  'disable-event': '停用活動',
  'create-route': '建立路線',
  'export-qr': '輸出 QR',
}
const ELEMENTS = { fire: '火', water: '水', electric: '電', wood: '木' }
const LANGUAGES = [['zh', '中文'], ['en', '英文'], ['ja', '日文']]
const LIVE_REFRESH_MS = 2000

// The token lives in the fragment so it is never sent in a request line; keep it for reloads only.
if (location.hash.length > 1) sessionStorage.setItem('admin', location.hash.slice(1))
history.replaceState(null, '', location.pathname)
const token = sessionStorage.getItem('admin') ?? ''

const main = document.querySelector('#main')
const dialog = document.querySelector('#dialog')
const message = document.querySelector('#message')
let meta
let tab = 'events'

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key in node && typeof value !== 'string') node[key] = value
    else node.setAttribute(key, value)
  }
  node.append(...children.flat().filter((child) => child !== null && child !== false && child !== undefined))
  return node
}

const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick: () => run(onclick), ...props }, label)

async function request(path, body) {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (response.ok) return response
  const problem = await response.json().catch(() => ({}))
  throw Object.assign(new Error(problem.error ?? `錯誤 ${response.status}`), { status: response.status, field: problem.field })
}

const get = async (path) => (await request(path)).json()

function say(text) {
  message.textContent = text
  message.hidden = !text
  if (text) message.scrollIntoView({ block: 'nearest' })
}

async function run(task) {
  say('')
  try {
    await task()
  } catch (error) {
    say(error instanceof TypeError ? '連不到管理頁的伺服器，請確認它還開著。' : error.message)
  }
}

function openDialog(title, ...children) {
  dialog.replaceChildren(el('h2', { id: 'dialog-title' }, title), ...children.flat().filter(Boolean))
  if (!dialog.open) dialog.showModal()
}

dialog.addEventListener('close', () => {
  dialog.className = ''
  dialog.replaceChildren()
})

/** Resolves true only when the person presses the confirming button. */
function ask(title, detail, yes) {
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true })
    dialog.returnValue = ''
    openDialog(
      title,
      el('p', {}, detail),
      el('div', { class: 'actions' },
        el('button', { type: 'button', onclick: () => dialog.close('no') }, '取消'),
        el('button', { type: 'button', class: 'danger', onclick: () => dialog.close('yes') }, yes),
      ),
    )
  })
}

/** Every change to live data is confirmed once more, by name. */
async function change(path, body, what) {
  if (meta.project) {
    const sure = await ask('要改線上資料嗎？', `${what}。這會立刻影響 ${meta.project} 的玩家。`, '確定，改線上資料')
    if (!sure) return null
  }
  return (await request(path, { ...body, ...(meta.project ? { confirm: meta.project } : {}) })).json()
}

const artCache = new Map()
function art(element, family) {
  const key = `${element}/${family}`
  if (!artCache.has(key)) {
    artCache.set(key, request(`/api/art/${key}`).then((response) => response.blob()).then((blob) => URL.createObjectURL(blob)))
  }
  const image = el('img', { alt: '', width: '48', height: '48', class: 'sprite' })
  artCache.get(key).then((url) => (image.src = url), () => {})
  return image
}

const familyOf = (element, family) => meta.families.find((entry) => entry.element === element && entry.family === family)

/** Picture buttons for every family, event families first. */
function familyPicker(isChosen, toggle) {
  const group = (title, event, open) =>
    el('details', { open },
      el('summary', {}, title),
      Object.entries(ELEMENTS).map(([element, label]) =>
        el('div', { class: 'families', role: 'group', 'aria-label': `${label}屬性` },
          el('h4', {}, `${label}屬性`),
          meta.families.filter((entry) => entry.element === element && entry.event === event).map((entry) => {
            const node = el('button', { type: 'button', class: 'family', 'data-family': `${element}-${entry.family}`, 'aria-pressed': String(isChosen(entry)) },
              art(element, entry.family), el('span', {}, entry.name))
            node.addEventListener('click', () => toggle(entry))
            return node
          }),
        ),
      ),
    )
  return el('div', { class: 'picker' }, group('活動家族', true, true), group('原本的 64 個家族', false, false))
}

function field(name, label, props = {}) {
  const input = el(props.options ? 'select' : 'input', { name, id: `f-${name}`, 'aria-describedby': `e-${name}` })
  for (const [key, value] of Object.entries(props)) if (key !== 'options' && key !== 'value') input.setAttribute(key, value)
  for (const [value, text] of props.options ?? []) input.append(el('option', { value }, text))
  if (props.value !== undefined) input.value = props.value
  return el('div', { class: 'field' }, el('label', { for: `f-${name}` }, label), input, el('small', { id: `e-${name}`, class: 'error' }))
}

function showProblem(form, problem) {
  for (const node of form.querySelectorAll('.error')) node.textContent = ''
  for (const node of form.querySelectorAll('[aria-invalid]')) node.removeAttribute('aria-invalid')
  if (!problem?.error) return
  const target = problem.field && form.querySelector(`#e-${CSS.escape(problem.field)}`)
  if (target) {
    target.textContent = problem.error
    form.querySelector(`[name="${problem.field}"]`)?.setAttribute('aria-invalid', 'true')
  } else {
    form.querySelector('#e-form').textContent = problem.error
  }
}

const names = (source) => LANGUAGES.map(([code, label]) => field(`name-${code}`, `名稱（${label}）`, { maxlength: '40', value: source?.name?.[code === 'zh' ? 'zh-TW' : code] ?? '' }))
const values = (form) => Object.fromEntries(new FormData(form))

function eventForm(source, editing) {
  const spawns = (source?.spawns ?? []).map((spawn) => ({ ...spawn }))
  const chosen = el('ul', { class: 'chosen', 'aria-label': '已選的怪獸' })
  const form = el('form', { novalidate: true, onsubmit: (event) => { event.preventDefault(); run(save) } })

  const body = () => {
    const input = values(form)
    return {
      zh: input['name-zh'], en: input['name-en'], ja: input['name-ja'],
      start: input.start, end: input.end, level: input.level, limit: input.limit,
      rotate: input.rotate === 'on', spawns,
    }
  }

  let timer
  let checking = 0
  const touched = new Set()
  function check(wait = 300) {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const mine = ++checking
      const problem = await (await request('/api/check', body())).json()
      if (mine !== checking || !form.isConnected) return
      // An untouched field is not scolded before the person gets to it.
      showProblem(form, problem.field === null || touched.has(problem.field) ? problem : {})
    }, wait)
  }

  const percent = () => {
    const total = spawns.reduce((sum, spawn) => sum + (Number(spawn.weight) || 0), 0)
    chosen.querySelectorAll('output').forEach((node, index) => {
      node.textContent = total > 0 ? `${Math.round(((Number(spawns[index].weight) || 0) / total) * 100)}%` : '–'
    })
  }
  function drawChosen() {
    chosen.replaceChildren(...spawns.map((spawn) => {
      const entry = familyOf(spawn.element, spawn.family)
      const weight = el('input', { type: 'number', min: '0', step: 'any', value: String(spawn.weight), 'aria-label': `${entry.name}的機率比重` })
      weight.addEventListener('input', () => { spawn.weight = weight.value; touched.add('spawns'); percent(); check() })
      return el('li', {}, art(spawn.element, spawn.family), el('span', {}, `${entry.name}（${ELEMENTS[spawn.element]}）`),
        el('label', {}, '比重 ', weight), el('output', {}))
    }))
    percent()
  }
  const toggle = (entry) => {
    const at = spawns.findIndex((spawn) => spawn.element === entry.element && spawn.family === entry.family)
    if (at >= 0) spawns.splice(at, 1)
    else spawns.push({ element: entry.element, family: entry.family, weight: 1 })
    form.querySelector(`[data-family="${entry.element}-${entry.family}"]`).setAttribute('aria-pressed', String(at < 0))
    touched.add('spawns')
    drawChosen()
    check()
  }

  form.append(
    el('fieldset', {}, el('legend', {}, '名稱'), names(source)),
    el('fieldset', {}, el('legend', {}, '時間（台北時間）'),
      field('start', '開始', { type: 'datetime-local', value: source?.start ?? '' }),
      field('end', '結束', { type: 'datetime-local', value: source?.end ?? '' })),
    el('fieldset', {}, el('legend', {}, '規則'),
      field('limit', '每人最多收服幾隻', { type: 'number', min: '1', max: String(meta.maxLimit), value: String(source?.limit ?? 1) }),
      field('level', '怪獸等級（2 到 50）', { type: 'number', min: '2', max: '50', value: String(source?.level ?? 10) }),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'rotate', checked: source?.rotating ?? false }),
        ' 輪替 QR：每 30 秒換一次，要用螢幕在現場顯示，不能列印')),
    el('fieldset', {}, el('legend', {}, '會遇到的怪獸'),
      el('p', { class: 'hint' }, '點圖片加入或拿掉。比重越大，越常出現。'),
      chosen, el('small', { id: 'e-spawns', class: 'error' }),
      familyPicker((entry) => spawns.some((spawn) => spawn.element === entry.element && spawn.family === entry.family), toggle)),
    el('p', { id: 'e-form', class: 'error', role: 'alert' }),
    el('div', { class: 'actions' },
      button('取消', show),
      el('button', { type: 'submit', class: 'primary' }, editing ? '儲存修改' : '建立活動')),
  )
  form.addEventListener('input', (event) => {
    if (event.target.name) touched.add(event.target.name)
    check()
  })

  async function save() {
    const problem = await (await request('/api/check', body())).json()
    if (problem.error) {
      showProblem(form, problem)
      form.querySelector('[aria-invalid]')?.focus()
      return
    }
    const done = await change(editing ? `/api/events/${source.eventId}` : '/api/events', body(), editing ? '修改活動' : '建立活動')
    if (done) await show()
  }

  drawChosen()
  return el('section', {}, el('h1', {}, editing ? '修改活動' : '新活動'), form)
}

function extendForm(event) {
  const form = el('form', { novalidate: true, onsubmit: (submit) => {
    submit.preventDefault()
    run(async () => {
      showProblem(form, {})
      try {
        if (await change(`/api/events/${event.eventId}`, { end: values(form).end }, `把「${event.name['zh-TW']}」延長`)) await show()
      } catch (error) {
        showProblem(form, { error: error.message, field: error.field })
      }
    })
  } },
    el('p', {}, `「${event.name['zh-TW']}」已經開始，怪獸和次數不能改，只能把結束時間往後延。`),
    field('end', '新的結束時間（台北時間）', { type: 'datetime-local', value: event.end }),
    el('p', { id: 'e-form', class: 'error', role: 'alert' }),
    el('div', { class: 'actions' }, button('取消', show), el('button', { type: 'submit', class: 'primary' }, '延長')),
  )
  return el('section', {}, el('h1', {}, '延長活動'), form)
}

function page(node) {
  main.replaceChildren(node)
  main.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

async function disable(event) {
  if (!(await ask('停用這個活動？', `「${event.name['zh-TW']}」停用後，掃到 QR 的人會看到「已停用」，而且不能再開啟。`, '停用'))) return
  if (await change(`/api/events/${event.eventId}/disable`, {}, `停用「${event.name['zh-TW']}」`)) await show()
}

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  el('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const svgUrl = (svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))

/** One poster per A4 sheet. */
async function print(posters) {
  const area = document.querySelector('#print-area')
  const images = posters.map(({ svg, name }) => el('img', { src: svgUrl(svg), alt: name }))
  area.replaceChildren(...images.map((image) => el('div', { class: 'sheet' }, image)))
  await Promise.all(images.map((image) => image.decode()))
  window.print()
}

async function showQr(event) {
  if (event.rotating) return showLive(event)
  const svg = await (await request(`/api/events/${event.eventId}/qr`, { format: 'svg' })).text()
  openDialog(
    `QR：${event.name['zh-TW']}`,
    el('img', { class: 'poster', src: svgUrl(svg), alt: '活動 QR 海報' }),
    el('div', { class: 'actions' },
      button('下載 PNG', async () => download(await (await request(`/api/events/${event.eventId}/qr`, { format: 'png' })).blob(), `${event.eventId}.png`)),
      button('下載 SVG', () => download(new Blob([svg], { type: 'image/svg+xml' }), `${event.eventId}.svg`)),
      button('列印（A4）', () => print([{ svg, name: event.name['zh-TW'] }])),
      el('button', { type: 'button', onclick: () => dialog.close() }, '關閉')),
  )
}

async function showLive(event) {
  const image = el('img', { class: 'poster', alt: '現場輪替 QR', src: svgUrl(await (await request(`/api/events/${event.eventId}/qr`, { format: 'live' })).text()) })
  const status = el('p', { class: 'error', role: 'status' })
  openDialog(
    '現場輪替畫面',
    image,
    status,
    el('div', { class: 'actions' },
      button('全螢幕', () => dialog.requestFullscreen()),
      el('button', { type: 'button', onclick: () => dialog.close() }, '關閉')),
  )
  dialog.className = 'live'
  const timer = setInterval(async () => {
    try {
      const old = image.src
      image.src = svgUrl(await (await request(`/api/events/${event.eventId}/live`)).text())
      URL.revokeObjectURL(old)
      status.textContent = ''
    } catch (error) {
      // A stale code on the screen would only send people away confused.
      image.removeAttribute('src')
      status.textContent = error instanceof TypeError ? '連不到管理頁的伺服器，QR 暫停顯示。' : error.message
    }
  }, LIVE_REFRESH_MS)
  dialog.addEventListener('close', () => {
    clearInterval(timer)
    if (document.fullscreenElement) document.exitFullscreen()
  }, { once: true })
}

async function showChecklist(event) {
  openDialog('辦活動前檢查', el('p', {}, '檢查中…'))
  const items = await get(`/api/events/${event.eventId}/check`)
  openDialog(
    '辦活動前檢查',
    el('p', {}, event.name['zh-TW']),
    el('ul', { class: 'checklist' }, items.map((item) =>
      el('li', { class: item.ok ? 'ok' : 'bad' }, el('strong', {}, `${item.ok ? '✓ 通過' : '✗ 要處理'}　${item.title}`), el('p', {}, item.detail)))),
    el('div', { class: 'actions' }, el('button', { type: 'button', onclick: () => dialog.close() }, '關閉')),
  )
}

const count = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, String(value)))

function eventCard(event) {
  const over = event.status === 'ended' || event.status === 'disabled'
  return el('li', { class: 'card', 'data-event': event.eventId },
    el('h2', {}, event.name['zh-TW'], ' ', el('span', { class: `status ${event.status}` }, STATUS[event.status])),
    el('p', {}, `${event.start.replace('T', ' ')} 到 ${event.end.replace('T', ' ')}　每人 ${event.limit} 隻${event.rotating ? '　輪替 QR' : ''}`),
    el('div', { class: 'spawns' }, event.spawns.map((spawn) => {
      const image = art(spawn.element, spawn.family)
      image.alt = familyOf(spawn.element, spawn.family).name
      return image
    })),
    el('dl', { class: 'totals' }, count('掃描人次', event.stats.scans), count('參加人數', event.stats.participants), count('收服數', event.stats.captures)),
    el('div', { class: 'actions' },
      !over && meta.canSign && button(event.rotating ? '現場畫面' : 'QR', () => showQr(event)),
      button('檢查', () => showChecklist(event)),
      !event.started && button('修改', () => page(eventForm(event, true))),
      event.started && event.status !== 'disabled' && event.extendable && button('延長', () => page(extendForm(event))),
      button('複製一份', () => page(eventForm(event, false))),
      event.status !== 'disabled' && button('停用', () => disable(event), { class: 'danger' })),
  )
}

async function eventList() {
  const events = await get('/api/events')
  return el('section', {},
    el('div', { class: 'heading' }, el('h1', {}, '活動'),
      el('div', { class: 'actions' }, button('重新整理', show), button('新增活動', () => page(eventForm(null, false)), { class: 'primary' }))),
    events.length === 0 ? el('p', {}, '還沒有活動。按「新增活動」開始。') : el('ul', { class: 'cards' }, events.map(eventCard)),
  )
}

async function routeForm() {
  const events = (await get('/api/events')).filter((event) => event.status !== 'disabled' && event.status !== 'ended')
  const stops = []
  let reward = null
  const rows = el('ol', { class: 'stops' })
  const rewardLabel = el('p', {}, '還沒選')
  const form = el('form', { novalidate: true, onsubmit: (submit) => { submit.preventDefault(); run(save) } })
  const picker = el('select', { id: 'f-stop-add' }, el('option', { value: '' }, '選一個活動…'),
    events.map((event) => el('option', { value: event.eventId }, `${event.name['zh-TW']}（${event.start.slice(0, 10)}）`)))

  function drawStops() {
    rows.replaceChildren(...stops.map((stop, index) => {
      const input = (code, label) => {
        const node = el('input', { value: stop[code], maxlength: '40', 'aria-label': `第 ${index + 1} 站名稱（${label}）`, placeholder: label })
        node.addEventListener('input', () => (stop[code] = node.value))
        return node
      }
      const move = (by) => { stops.splice(index + by, 0, ...stops.splice(index, 1)); drawStops() }
      return el('li', {},
        el('p', {}, `活動：${events.find((event) => event.eventId === stop.eventId).name['zh-TW']}`),
        LANGUAGES.map(([code, label]) => input(code, label)),
        el('div', { class: 'actions' },
          button('上移', () => move(-1), { disabled: index === 0 }),
          button('下移', () => move(1), { disabled: index === stops.length - 1 }),
          button('拿掉', () => { stops.splice(index, 1); drawStops() })))
    }))
  }
  picker.addEventListener('change', () => {
    const event = events.find((entry) => entry.eventId === picker.value)
    picker.value = ''
    if (!event || stops.some((stop) => stop.eventId === event.eventId)) return
    stops.push({ eventId: event.eventId, zh: event.name['zh-TW'], en: event.name.en, ja: event.name.ja })
    drawStops()
  })
  const chooseReward = (entry) => {
    reward = { element: entry.element, family: entry.family }
    for (const node of form.querySelectorAll('[data-family]')) node.setAttribute('aria-pressed', String(node.dataset.family === `${entry.element}-${entry.family}`))
    rewardLabel.textContent = `${entry.name}（${ELEMENTS[entry.element]}）`
  }

  form.append(
    el('fieldset', {}, el('legend', {}, '路線名稱'), names()),
    el('fieldset', {}, el('legend', {}, '走完拿到的稱號'),
      LANGUAGES.map(([code, label]) => field(`title-${code}`, `稱號（${label}）`, { maxlength: '40' }))),
    el('fieldset', {}, el('legend', {}, '時間（台北時間）'), field('start', '開始', { type: 'datetime-local' }), field('end', '結束', { type: 'datetime-local' })),
    el('fieldset', {}, el('legend', {}, '各站（5 到 10 個不同的活動）'),
      el('label', { for: 'f-stop-add' }, '加一站'), picker, rows, el('small', { id: 'e-stops', class: 'error' })),
    el('fieldset', {}, el('legend', {}, '獎勵怪獸'), rewardLabel, el('small', { id: 'e-reward', class: 'error' }),
      familyPicker(() => false, chooseReward)),
    el('p', { id: 'e-form', class: 'error', role: 'alert' }),
    el('div', { class: 'actions' }, button('取消', show), el('button', { type: 'submit', class: 'primary' }, '建立路線')),
  )

  async function save() {
    const input = values(form)
    showProblem(form, {})
    try {
      const done = await change('/api/routes', {
        zh: input['name-zh'], en: input['name-en'], ja: input['name-ja'],
        titleZh: input['title-zh'], titleEn: input['title-en'], titleJa: input['title-ja'],
        start: input.start, end: input.end, stops, reward,
      }, '建立路線')
      if (done) await show()
    } catch (error) {
      showProblem(form, { error: error.message, field: error.field })
      form.querySelector('[aria-invalid]')?.focus()
    }
  }

  return el('section', {}, el('h1', {}, '新路線'), form)
}

function routeCard(route) {
  return el('li', { class: 'card' },
    el('h2', {}, route.name['zh-TW']),
    el('p', {}, `${route.start.replace('T', ' ')} 到 ${route.end.replace('T', ' ')}　稱號：${route.title['zh-TW']}`),
    el('p', { class: 'reward' }, '獎勵：', art(route.reward.element, route.reward.family), familyOf(route.reward.element, route.reward.family).name),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, '站'), el('th', {}, '蓋章數'))),
      el('tbody', {}, route.stops.map((stop, index) =>
        el('tr', {}, el('td', {}, `${index + 1}. ${stop.name['zh-TW']}`), el('td', {}, String(route.stats[stop.eventId] ?? 0)))))),
    el('p', {}, `走完全程：${route.stats.done ?? 0}`),
    meta.canSign && el('div', { class: 'actions' },
      button('列印整條路線', async () => print(await (await request(`/api/routes/${route.routeId}/qr`, {})).json()))),
  )
}

async function routeList() {
  const routes = await get('/api/routes')
  return el('section', {},
    el('div', { class: 'heading' }, el('h1', {}, '路線'),
      el('div', { class: 'actions' }, button('重新整理', show), button('新增路線', async () => page(await routeForm()), { class: 'primary' }))),
    routes.length === 0 ? el('p', {}, '還沒有路線。') : el('ul', { class: 'cards' }, routes.map(routeCard)),
  )
}

async function logList() {
  const entries = await get('/api/log')
  return el('section', {},
    el('h1', {}, '操作紀錄'),
    el('p', {}, '最近 100 筆。'),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, '時間（台北）'), el('th', {}, '動作'), el('th', {}, '編號'))),
      el('tbody', {}, entries.map((entry) =>
        el('tr', {}, el('td', {}, entry.at.replace('T', ' ')), el('td', {}, ACTIONS[entry.action] ?? entry.action), el('td', {}, el('code', {}, entry.targetId)))))),
  )
}

async function show() {
  page(await { events: eventList, routes: routeList, log: logList }[tab]())
}

for (const node of document.querySelectorAll('[data-tab]')) {
  node.addEventListener('click', () => {
    tab = node.dataset.tab
    for (const other of document.querySelectorAll('[data-tab]')) other.toggleAttribute('aria-current', false)
    node.setAttribute('aria-current', 'page')
    run(show)
  })
}

run(async () => {
  const mode = document.querySelector('#mode')
  try {
    meta = await get('/api/meta')
  } catch (error) {
    mode.textContent = '無法開啟'
    throw error
  }
  mode.textContent = meta.project ? `線上　專案 ${meta.project}　改動會立刻影響玩家` : '本機測試　只改這台電腦上的資料'
  document.body.classList.add(meta.project ? 'online' : 'local')
  if (!meta.canSign) document.querySelector('#mode').append('（沒有私鑰，不能產生 QR）')
  await show()
})
