import { check, isServer } from './engine.js'

const $ = (selector) => document.querySelector(selector)
const number = (n) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
const many = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`

/** Builds an element. Text always goes in as text, because it comes out of the user's file. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) key in node ? (node[key] = value) : node.setAttribute(key, value)
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined))
  return node
}

/** One bar for each slice of rows: level when fine, a spike for trouble, flat where values are missing. */
function pulse(strip) {
  return el('span', { className: 'pulse' }, strip.map(([rows, missing, trouble]) => {
    const bar = el('i', { className: trouble ? 'trouble' : '' })
    bar.style.height = `${trouble ? 62 + 38 * Math.min(1, trouble / rows / 0.5) : 8 + 30 * (1 - missing / rows)}%`
    return bar
  }))
}

function bars(data) {
  const most = Math.max(...data.map(([, value]) => value))
  return el('table', { className: 'bars' }, el('tbody', {}, data.map(([label, value]) => {
    const bar = el('i')
    bar.style.width = `${(Math.max(0, value) / most) * 100}%`
    return el('tr', {}, el('th', { scope: 'row' }, label), el('td', {}, bar, el('span', {}, number(value))))
  })))
}

function dots(points, [across, up]) {
  const range = (values) => [Math.min(...values), Math.max(...values)]
  const [x0, x1] = range(points.map((p) => p[0]))
  const [y0, y1] = range(points.map((p) => p[1]))
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 400 200')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', `${up} against ${across}, one dot for each row`)
  for (const [x, y] of points) {
    const dot = document.createElementNS(NS, 'circle')
    dot.setAttribute('cx', 6 + (388 * (x - x0)) / (x1 - x0))
    dot.setAttribute('cy', 194 - (188 * (y - y0)) / (y1 - y0))
    dot.setAttribute('r', 3.5)
    svg.append(dot)
  }
  return el('div', { className: 'dots' },
    el('span', {}, `${up}, ${number(y0)} to ${number(y1)}`), svg, el('span', {}, `${across}, ${number(x0)} to ${number(x1)}`))
}

function problemsPart(problems) {
  if (!problems.length) return el('p', {}, 'No problems found. The file is ready to use.')
  return el('ol', { className: 'problems' }, problems.map((p) => el('li', {},
    el('b', {}, p.count ? number(p.count) : ''),
    el('div', {}, el('p', {}, p.text),
      p.lines.length ? el('p', { className: 'small' }, `${p.count === 1 ? 'Row' : 'Rows'} ${p.lines.map(number).join(', ')}${p.count > p.lines.length ? ' and others' : ''}`) : null),
    el('span', { className: p.fixed ? 'fixed' : 'open' }, p.fixed ? 'Repaired in the copy' : p.count ? 'Needs you' : 'Good to know'))))
}

function columnPart(column) {
  const stats = Object.entries(column.stats ?? {}).map(([name, value]) =>
    [name, Array.isArray(value) ? value.map(number).join(' and ') : typeof value === 'number' ? number(value) : value])
  const facts = [
    column.missing ? `${number(column.missing)} missing` : null,
    column.trouble ? `${number(column.trouble)} to look at` : null,
  ].filter(Boolean).join(', ') || 'No problems'
  return el('details', {},
    el('summary', {}, el('span', { className: 'name' }, el('strong', {}, column.name), el('small', {}, column.kind)),
      pulse(column.strip), el('span', { className: 'facts' }, facts)),
    el('div', { className: 'more' },
      el('dl', {}, [['Different values', number(column.different)], ...stats].map(([name, value]) => [el('dt', {}, name), el('dd', {}, value)])),
      column.bars?.length ? el('div', {}, el('p', { className: 'small' }, column.kind === 'number' ? 'Rows in each range, without far-away values' : column.kind === 'date' ? 'Rows in each month' : 'Rows with each value'), bars(column.bars)) : null))
}

function show(name, { report, changes, csv }) {
  const ready = Math.floor(report.ready * 1000) / 10
  const save = () => {
    const link = el('a', { href: URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv' })), download: name.replace(/\.\w+$/, '') + '-repaired.csv' })
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  $('#report').replaceChildren(
    el('div', { className: 'top' },
      el('div', {}, el('h1', { tabIndex: -1 }, name),
        el('p', { className: 'lead' }, `${many(report.rows, 'row')} and ${many(report.columns.length, 'column')}. ${ready}% of the cells are ready to use.`)),
      el('div', { className: 'actions' }, el('button', { className: 'main', onclick: save }, 'Download the repaired copy'), el('button', { onclick: restart }, 'Check another file'))),
    el('section', {}, el('h2', {}, 'Problems'), problemsPart(report.problems)),
    el('section', {}, el('h2', {}, 'Columns'),
      el('p', { className: 'key' }, 'Each line runs from the first row to the last. ', el('i', { className: 'fine' }), ' fine ', el('i', { className: 'gap' }), ' missing ', el('i', { className: 'trouble' }), ' needs a look. Open a column for details.'),
      el('div', { className: 'columns' }, report.columns.map(columnPart))),
    report.findings.length ? el('section', {}, el('h2', {}, 'What stands out'),
      el('p', { className: 'small' }, 'Patterns in this file. They do not prove that one thing causes the other.'),
      el('div', { className: 'findings' }, report.findings.map((f) => el('figure', {}, el('h3', {}, f.text), f.points ? dots(f.points, f.axes) : bars(f.bars), el('figcaption', { className: 'small' }, f.note))))) : null,
    el('section', {}, el('h2', {}, 'In the repaired copy'),
      changes.length ? el('table', { className: 'changes' }, el('tbody', {}, changes.map((c) => el('tr', {}, el('th', { scope: 'row' }, c.what), el('td', {}, number(c.count)))))) : el('p', {}, 'Nothing had to change.'),
      el('p', { className: 'small' }, 'Values that would need a guess stay as they are.')),
  )
  $('#start').hidden = true
  $('#report').hidden = false
  scrollTo(0, 0)
  $('#report h1').focus()
}

function restart() {
  $('#report').hidden = true
  $('#start').hidden = false
  $('#file').value = ''
  $('#file').focus()
}

let busy = false
async function open(file) {
  if (!file || busy) return
  busy = true
  const status = $('#status')
  status.className = 'busy'
  status.textContent = isServer ? 'Checking the file' : 'Checking the file. The first time, Python has to load, which can take some seconds.'
  try {
    show(file.name, await check(file))
    status.textContent = ''
  } catch (error) {
    status.className = 'error'
    status.textContent = error.message
  }
  $('#file').value = ''
  busy = false
}

const sample = fetch('sample.json').then((response) => response.json())
sample.then(({ report }) => $('#preview').append(...report.columns.map((c) => el('div', {}, el('span', {}, c.name), pulse(c.strip))))).catch(() => {})

$('#privacy').textContent = isServer ? 'The file is checked in memory and not saved.' : 'The check runs in your browser. The file is not uploaded.'
$('#file').onchange = (event) => open(event.target.files[0])
$('#sample').onclick = async () => show('sample.csv', await sample)
const drop = $('#drop')
addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('over') })
addEventListener('dragleave', (event) => event.relatedTarget ?? drop.classList.remove('over'))
addEventListener('drop', (event) => { event.preventDefault(); drop.classList.remove('over'); if (!$('#start').hidden) open(event.dataTransfer.files[0]) })
