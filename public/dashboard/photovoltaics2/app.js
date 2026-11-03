/* 智慧能源管理平台 · 光伏大屏
 *
 * 复刻自 https://gfgj.aofeine.com/Extend/Overview/photovoltaics2
 * 结构、类名、配色、字体、动效均来自原站真实产物（CSS Modules 原样复用）；
 * 数据优先取原站微服务接口，未登录或接口异常时回落到 data/snapshot.json。
 */
;(function () {
  'use strict'

  /* ============================== 常量与工具 ============================== */

  const DESIGN_W = 1912 // lib-flexible: 1rem = 视口宽/10，设计稿按 1912 计算
  const REM_BASE = 191.2 // 原站 antd-style createStyles({ rootValue: 191.2 })
  const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname)

  const API_ORIGIN =
    (window.__API_ORIGIN__ || localStorage.getItem('dianrui.apiOrigin') || (isLocal ? 'http://localhost:5320' : '')).replace(/\/$/, '')

  const API = {
    realtime: '/api/aofei-statistic/Statistic/PowerGeneration/v2/getRealTimePower',
    provinces: '/api/aofei-online-monitor/onLine_monitor/PowerStation/getStationNumberByProvince',
    totals: '/api/aofei-online-monitor/app/informations/getTotalData',
    energyMonth: '/api/aofei-statistic/Statistic/PowerGeneration/getEnergyMonth',
    powerList: '/api/aofei-diagnostic-analysis/InverterAnalysis/data_GeneratedPowerOfPowerStationList',
  }

  const $ = (sel, root) => (root || document).querySelector(sel)
  const el = (tag, cls, text) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  /** 横向等比缩放（原站 w()） */
  const w = (px) => px * ((window.innerWidth || document.documentElement.clientWidth) / 1920)
  /** 纵向等比缩放（原站 E()） */
  const eh = (px) => px * ((window.innerHeight || document.documentElement.clientHeight) / 911)

  const num = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }

  /** 单位换算：用 1000 进制在给定单位序列中进位（原站 pE） */
  function pE(v, decimals, units, round) {
    const list = units || ['kWh', 'MWh', 'GWh', 'TWh']
    let n = num(v)
    let i = 0
    while (Math.abs(n) >= 1000 && i < list.length - 1) {
      n /= 1000
      i += 1
    }
    const d = decimals === undefined ? 2 : decimals
    const f = Math.pow(10, d)
    const fixed = round ? Math.round(n * f) : Math.trunc(n * f)
    return { value: fixed / f, unit: list[i] }
  }

  function readToken() {
    try {
      const direct = localStorage.getItem('token') || localStorage.getItem('Authorization') || localStorage.getItem('access_token')
      if (direct) return direct
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i)
        if (key && /token|authorization/i.test(key)) {
          const value = localStorage.getItem(key)
          if (value && value.length > 8) return value
        }
      }
      const qs = new URLSearchParams(location.search)
      return qs.get('token') || ''
    } catch (e) {
      return ''
    }
  }

  async function requestJSON(path, params) {
    const url = new URL(API_ORIGIN + path, location.href)
    Object.keys(params || {}).forEach((k) => url.searchParams.set(k, params[k]))
    const token = readToken()
    const res = await fetch(url.toString(), {
      headers: token ? { Authorization: token } : {},
      credentials: 'include',
    })
    return res.json()
  }

  async function fetchStatic(path) {
    const res = await fetch(path + (path.includes('?') ? '&' : '?') + 'timestamp=' + Date.now())
    return res.json()
  }

  /* ============================== 状态 ============================== */

  const state = {
    realtime: { power: 0, grossPowerGeneration: 0, annualPowerGeneration: 0, monthlyPowerGeneration: 0, dailyPowerGeneration: 0 },
    totals: { stationsNum: 0, inverterNum: 0, totalInstallcapacity: 0, day: 0 },
    provinces: [],
    energyMonth: [],
    powerList: [],
    rank: { province: [], city: [], tab: 'province', asc: true },
    overseas: [],
    live: false,
  }

  const charts = {}
  window.__charts = charts

  /* ============================== 面板骨架 ============================== */

  const PANELS_LEFT = [
    { key: 'power', title: '发电功率', desc: '实时功率', chart: 'area', id: 'chartPower', height: '32%' },
    { key: 'energy', title: '发电量历史', chart: 'bar', id: 'chartEnergy', height: '32%' },
    { key: 'overseas', title: '海外电站', table: true, id: 'overseasPanel', height: '32%' },
  ]

  const PANELS_RIGHT = [
    { key: 'overview', title: '电站概览', tiles: true, height: '26.4%' },
    { key: 'rank', title: '年满发小时数排名', rank: true, height: '42.4%' },
    { key: 'honor', title: '社会贡献', honor: true, height: '25%' },
  ]

  function buildPanel(cfg, variant) {
    const wrap = el('div', variant === 'left' ? 'homeMainlItem___mZOet' : 'homeMainrItem___ods7m')
    wrap.style.height = cfg.height
    wrap.dataset.panel = cfg.key

    const body = el('div', 'itemBody___ahMOx')

    const canvas = el('canvas', 'item_animation_canvas___N0qfo')
    canvas.dataset.seq = 'panel'
    body.appendChild(canvas)

    const titleRow = el('div', 'pageTitle___XEKD0')
    titleRow.style.paddingTop = '22px'
    titleRow.style.paddingBottom = '6px'
    const titleBar = el('div', 'pageTitlel___KzILs')
    titleBar.style.backgroundImage = 'url(./media/static/title-bar.png)'
    Array.from(cfg.title).forEach((ch, i) => {
      if (ch === ' ') {
        const sp = el('span')
        sp.style.width = w(3) + 'px'
        titleBar.appendChild(sp)
      } else {
        const p = el('p', 'text___OVDsg', ch)
        p.style.setProperty('--delay', i * 0.1 + 0.5 + 's')
        titleBar.appendChild(p)
      }
    })
    const desc = el('div', 'pageTitleDesc___xAoHC')
    if (cfg.desc) desc.textContent = cfg.desc
    titleRow.appendChild(titleBar)
    titleRow.appendChild(desc)
    body.appendChild(titleRow)

    const main = el('div', 'itemMain___Vkugn')
    main.id = cfg.id || 'panelMain-' + cfg.key
    body.appendChild(main)

    wrap.appendChild(body)
    return wrap
  }

  function buildShell() {
    const left = $('#colLeft')
    const right = $('#colRight')
    PANELS_LEFT.forEach((cfg) => left.appendChild(buildPanel(cfg, 'left')))
    PANELS_RIGHT.forEach((cfg) => right.appendChild(buildPanel(cfg, 'right')))
  }

  /* ============================== KPI ============================== */

  const KPI_DEFS = [
    { name: '总', unitHint: 'kWh', get: () => state.realtime.grossPowerGeneration },
    { name: '年', unitHint: 'kWh', get: () => state.realtime.annualPowerGeneration },
    { name: '月', unitHint: 'kWh', get: () => state.realtime.monthlyPowerGeneration },
    { name: '日', unitHint: 'kWh', get: () => state.realtime.dailyPowerGeneration },
  ]

  function digitColumn(value) {
    const wrap = el('div', 'numberAnimationWrap___arK2L')
    wrap.appendChild(el('div', 'numberAnimationWrapHidden___BEC7T', '0'))
    const col = el('div', 'numberAnimation___s6mNI')
    col.style.top = '0rem'
    for (let d = 0; d < 10; d += 1) col.appendChild(el('div', 'number___vblki', String(d)))
    wrap.appendChild(col)
    requestAnimationFrame(() => {
      col.style.top = (-36 * num(value)) / REM_BASE + 'rem'
    })
    return wrap
  }

  function renderKPI() {
    const row = $('#kpiRow')
    row.innerHTML = ''
    KPI_DEFS.forEach((def) => {
      const item = el('div', 'item____oBuS')
      const box = el('div', 'TPhBox___pe_3j')
      const title = el('div', 'title____7SUK')
      const strong = el('span', null, def.name)
      title.appendChild(strong)
      title.appendChild(document.createTextNode('发电量'))
      box.appendChild(title)

      const values = el('div', 'values___l63qb')
      values.dataset.kpi = def.name
      box.appendChild(values)
      item.appendChild(box)
      row.appendChild(item)
      paintKPI(values, def.get())
    })
  }

  function paintKPI(container, raw) {
    const packed = pE(raw)
    container.innerHTML = ''
    const text = String(packed.value)
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i]
      if (ch === '.') container.appendChild(el('div', 'dot___ksPFi', '.'))
      else if (ch === '-') container.appendChild(el('div', 'dot___ksPFi', '-'))
      else container.appendChild(digitColumn(ch))
    }
    container.appendChild(el('span', 'unit___aj8bL', packed.unit))
  }

  /* ============================== 右侧：电站概览 ============================== */

  const TILES = [
    { key: 'stationsNum', label: '电站数量', img: './media/static/item1.png', unit: '' },
    { key: 'inverterNum', label: '逆变器数量', img: './media/static/item2.png', unit: '' },
    { key: 'totalInstallcapacity', label: '装机容量', img: './media/static/item3.png', unit: 'MWp' },
    { key: 'day', label: '运行天数', img: './media/static/item4.png', unit: '' },
  ]

  function renderOverview() {
    const host = $('[data-panel="overview"] .itemMain___Vkugn')
    host.innerHTML = ''
    const list = el('div', 'list___E1mC0')
    TILES.forEach((tile, i) => {
      const item = el('div', 'listItem___rMS5h')
      item.style.backgroundImage = 'url(' + tile.img + ')'
      const value = el('span', 'realTimeNum___eoiaf')
      value.dataset.tile = tile.key
      value.textContent = formatTile(state.totals[tile.key], tile.key)
      const title = el('div', 'title___Fl5mt')
      title.appendChild(document.createTextNode(tile.label))
      if (tile.unit) {
        const unit = el('span', null, tile.unit)
        title.appendChild(unit)
      }
      item.appendChild(value)
      item.appendChild(title)
      item.style.animationDelay = 0.5 + i * 0.3 + 's'
      list.appendChild(item)
    })
    host.appendChild(list)
  }

  function formatTile(v, key) {
    const n = num(v)
    if (key === 'totalInstallcapacity') return n ? n.toFixed(2) : '0'
    return String(Math.round(n))
  }

  /* ============================== 右侧：排名 ============================== */

  function renderRank() {
    const host = $('[data-panel="rank"] .itemMain___Vkugn')
    host.innerHTML = ''

    const tabs = el('div', 'rankTabs')
    const tabP = el('button', 'rankTab' + (state.rank.tab === 'province' ? ' is-active' : ''), '按省排名')
    const tabC = el('button', 'rankTab' + (state.rank.tab === 'city' ? ' is-active' : ''), '按市排名')
    const sort = el('span', 'rankSort', state.rank.asc ? '⇅' : '⇅')
    sort.title = '切换排序'
    sort.addEventListener('click', () => {
      state.rank.asc = !state.rank.asc
      renderRank()
    })
    tabP.addEventListener('click', () => {
      state.rank.tab = 'province'
      renderRank()
    })
    tabC.addEventListener('click', () => {
      state.rank.tab = 'city'
      renderRank()
    })
    tabs.appendChild(tabP)
    tabs.appendChild(tabC)
    tabs.appendChild(sort)
    host.appendChild(tabs)

    const rows = (state.rank.tab === 'province' ? state.rank.province : state.rank.city).slice()
    rows.sort((a, b) => (state.rank.asc ? num(b.value) - num(a.value) : num(a.value) - num(b.value)))

    const list = el('div', 'rankList___SWGID')
    const max = rows.reduce((m, r) => Math.max(m, num(r.value)), 0)

    rows.forEach((row) => {
      const item = el('div', 'item____oBuS')
      const section = el('div', 'section___kI7Jt')

      const title = el('div', 'powerStationtitle___lHlSq')
      title.textContent = row.rankName + '（容量：' + num(row.installCapacity).toFixed(2) + 'MWp）'

      const progress = el('div', 'progress___hAbez')
      const bar = el('div', 'ant-progress')
      const outer = el('div', 'ant-progress-outer')
      const inner = el('div', 'ant-progress-inner')
      const bg = el('div', 'ant-progress-bg')
      const pct = max > 0 ? Math.max(2, (num(row.value) / max) * 100) : 0
      bg.style.width = '0%'
      requestAnimationFrame(() => {
        bg.style.width = pct.toFixed(1) + '%'
      })
      inner.appendChild(bg)
      outer.appendChild(inner)
      bar.appendChild(outer)

      const value = el('div', 'value___MqlxN')
      const label = el('label', null, String(num(row.value)))
      value.appendChild(label)
      value.appendChild(document.createTextNode('h'))

      progress.appendChild(bar)
      progress.appendChild(value)

      section.appendChild(title)
      section.appendChild(progress)
      item.appendChild(section)
      list.appendChild(item)
    })

    host.appendChild(list)
  }

  /* ============================== 右侧：社会贡献 ============================== */

  const HONOR_SVG =
    '<svg viewBox="0 0 200 200" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">' +
    '<defs><linearGradient id="honorGrad" x1="-60" y1="0" x2="100" y2="0" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0%" stop-color="rgb(53,197,255)" stop-opacity="1"/>' +
    '<stop offset="25%" stop-color="rgb(53,197,255)" stop-opacity="0.5"/>' +
    '<stop offset="50%" stop-color="rgb(53,197,255)" stop-opacity="0"/>' +
    '<stop offset="75%" stop-color="rgb(53,197,255)" stop-opacity="0"/>' +
    '<stop offset="100%" stop-color="rgb(53,197,255)" stop-opacity="0"/></linearGradient></defs>' +
    '<g transform="matrix(1,0,0,1,100,100)"><circle r="65.87" fill="none" stroke="url(#honorGrad)" stroke-width="3"/></g>' +
    '<g transform="matrix(1,0,0,1,100,100)"><circle r="65.87" fill="none" stroke="rgb(24,144,255)" stroke-width="2" stroke-dasharray="140 280"/></g>' +
    '</svg>'

  function renderHonor() {
    const host = $('[data-panel="honor"] .itemMain___Vkugn')
    host.innerHTML = ''
    const total = num(state.realtime.grossPowerGeneration)
    const rows = [
      { icon: 'icon-co', label: 'CO₂ 减排量', value: (total * 0.475) / 1e3 / 1e4, unit: '万吨' },
      { icon: 'icon-meikuang4', label: '节约标准煤', value: (total * 0.4) / 1e3 / 1e4, unit: '万吨' },
      { icon: 'icon-senlin', label: '等效种植树量', value: (total * 0.475) / 18.3 / 40 / 1e4, unit: '万棵' },
    ]

    const box = el('div', 'honor___L78ct')
    rows.forEach((row) => {
      const item = el('div', 'item____oBuS')
      const icon = el('div', 'icon___S5t3_')
      const svgWrap = el('div', 'svg___blwnV')
      svgWrap.innerHTML = HONOR_SVG
      icon.appendChild(svgWrap)
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      use.setAttribute('class', 'honorIcon')
      use.setAttribute('aria-hidden', 'true')
      use.setAttribute('viewBox', '0 0 1024 1024')
      const u = document.createElementNS('http://www.w3.org/2000/svg', 'use')
      u.setAttribute('href', '#' + row.icon)
      u.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#' + row.icon)
      use.appendChild(u)
      icon.appendChild(use)

      const label = el('div', 'label___STsPK', row.label)

      const value = el('div', 'value___MqlxN')
      const strong = el('label', null, row.value.toFixed(2))
      value.appendChild(strong)
      value.appendChild(document.createTextNode(row.unit))

      item.appendChild(icon)
      item.appendChild(label)
      item.appendChild(value)
      box.appendChild(item)
    })
    host.appendChild(box)
  }

  /* ============================== 左侧：海外电站 ============================== */

  function renderOverseas() {
    const host = $('[data-panel="overseas"] .itemMain___Vkugn')
    host.innerHTML = ''
    const box = el('div', 'PowerStation___KWK_0')

    const total = state.overseas.reduce((s, r) => s + num(r.installcapacity), 0)
    const header = el('div', 'PowerStationHeader___p1Ymt')
    header.appendChild(el('div', null, '电站名称'))
    header.appendChild(el('div', null, '装机容量'))

    const desc = $('[data-panel="overseas"] .pageTitleDesc___xAoHC')
    if (desc) desc.textContent = '装机容量 ' + total.toFixed(2) + 'KWp'

    const list = el('div', 'PowerStationList___oAI_S')
    state.overseas.forEach((row) => {
      const item = el('div', 'PowerStationItem___CvNrT')
      const name = el('div', 'ellipsis', row.name)
      const cap = el('div', null, num(row.installcapacity).toFixed(2) + 'kWp')
      item.appendChild(name)
      item.appendChild(cap)
      list.appendChild(item)
    })

    box.appendChild(header)
    box.appendChild(list)
    host.appendChild(box)
  }

  /* ============================== 图表 ============================== */

  const AXIS_COLOR = 'rgba(35, 206, 253, 0.3)'

  function initAreaChart() {
    const node = $('#chartPower')
    if (!node) return
    charts.area = echarts.init(node)
    updateAreaChart()
  }

  function updateAreaChart() {
    const chart = charts.area
    if (!chart) return
    const rows = state.powerList
    const times = rows.map((r) => String(r.time || '').slice(11, 16))
    const values = rows.map((r) => num(r.actualPower))

    chart.setOption(
      {
        animationDuration: 900,
        grid: { left: w(78), right: w(14), top: w(26), bottom: w(28) },
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(3,26,56,.9)', borderColor: 'rgba(35,206,253,.4)', textStyle: { color: '#dff3ff', fontSize: w(12) } },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: times,
          axisLine: { lineStyle: { color: AXIS_COLOR } },
          axisTick: { show: false },
          axisLabel: { color: '#8fc8ef', fontSize: w(11), interval: Math.max(0, Math.round(times.length / 8) - 1), hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: AXIS_COLOR } },
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: '#8fc8ef', fontSize: w(12), formatter: (val) => String(val) },
        },
        series: [
          {
            type: 'line',
            smooth: true,
            showSymbol: false,
            lineStyle: { width: w(1.6), color: 'rgb(35,206,253)' },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(35,206,253,0.55)' },
                { offset: 1, color: 'rgba(22,128,183,0.04)' },
              ]),
            },
            data: values,
          },
        ],
      },
      true,
    )
  }

  function initBarChart() {
    const node = $('#chartEnergy')
    if (!node) return
    charts.bar = echarts.init(node)
    updateBarChart()
  }

  function updateBarChart() {
    const chart = charts.bar
    if (!chart) return
    const rows = state.energyMonth
    const labels = rows.map((_, i) => String(i + 1))
    const values = rows.map((r) => num(r.energyKwh))

    chart.setOption(
      {
        animationDuration: 900,
        grid: { left: w(64), right: w(14), top: w(24), bottom: w(26) },
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(3,26,56,.9)', borderColor: 'rgba(35,206,253,.4)', textStyle: { color: '#dff3ff', fontSize: w(12) } },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: AXIS_COLOR } },
          axisTick: { show: false },
          axisLabel: { color: '#8fc8ef', fontSize: w(12), interval: 1 },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: AXIS_COLOR } },
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: '#8fc8ef', fontSize: w(12), formatter: (val) => String(val) },
        },
        series: [
          {
            type: 'bar',
            barWidth: '52%',
            itemStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgb(35,206,253)' },
                { offset: 1, color: 'rgba(22,128,183,0.35)' },
              ]),
            },
            data: values,
          },
        ],
      },
      true,
    )
  }

  /* ============================== 地图 ============================== */

  async function initMap() {
    const node = $('#centerMap')
    if (!node) return
    const geo = await fetch('./data/china.json').then((r) => r.json())
    echarts.registerMap('地图数据', geo)
    charts.map = echarts.init(node)
    updateMap()
  }

  function updateMap() {
    const chart = charts.map
    if (!chart) return

    const list = state.provinces
    const series = []
    const mapNode = charts.map.getDom()

    // 与原站一致：每个有电站的省份一个 scatter 系列，用 geo 坐标系定位
    const features = (chart.getModel && null) || null
    const source = window.__CHINA_FEATURES__ || []
    source.forEach((feature, index) => {
      const props = feature.properties || {}
      const name = props.name
      const hit = list.find((p) => String(p.province || '').indexOf(name) >= 0)
      if (!hit || num(hit.stationNumber) <= 0) return

      series.push({
        type: 'scatter',
        coordinateSystem: 'geo',
        symbol: 'image://./media/static/marker.png',
        symbolSize: [w(68), w(22)],
        symbolOffset: [0, 0],
        z: 6,
        name: hit.province,
        hoverAnimation: true,
        tooltip: { show: true, formatter: () => hit.province },
        label: {
          show: true,
          position: 'top',
          offset: [w(-2), w(24)],
          color: '#fff',
          formatter: '{num|' + Math.round(num(hit.stationNumber)) + '}\n{name|' + (props.name || '') + '}',
          rich: {
            name: { padding: [0, 0], color: '#FEFEFE', fontSize: w(17), fontWeight: 500, fontFamily: 'YouSheBiaoTiHei' },
            num: {
              padding: [w(2), w(3)],
              color: '#11fffe',
              textBorderWidth: w(2),
              textBorderColor: '#555',
              fontSize: w(22),
              fontWeight: 700,
              textAlign: 'center',
              fontFamily: 'DIN-Bold',
            },
          },
        },
        data: [{ value: props.center, name: props.name, id: index, num: Math.round(num(hit.stationNumber)) }],
      })
    })

    chart.setOption(
      {
        geo: {
          map: '地图数据',
          show: true,
          aspectScale: 1,
          layoutCenter: ['50%', '65%'],
          layoutSize: '120%',
          roam: false,
          zoom: 1,
          itemStyle: {
            normal: { borderColor: 'rgba(147, 235, 248, 0)', borderWidth: 0.5, areaColor: 'rgba(147, 235, 248, 1)', opacity: 0 },
            emphasis: { borderColor: 'rgba(147, 235, 248, 0)', borderWidth: 0.5, areaColor: 'rgba(147, 235, 248, 0)', opacity: 0 },
          },
          z: 0,
          label: { normal: { show: false }, emphasis: { show: false } },
        },
        series: series,
      },
      true,
    )
    void mapNode
  }

  /* ============================== 序列帧动画 ============================== */

  function preload(srcList) {
    return srcList.map((src) => {
      const img = new Image()
      img.src = src
      return img
    })
  }

  function playFrames(canvas, frames, interval) {
    const ctx = canvas.getContext('2d')
    let index = 0
    function tick() {
      const width = canvas.clientWidth || canvas.parentElement.clientWidth
      const height = canvas.clientHeight || canvas.parentElement.clientHeight
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      const img = frames[index]
      if (img && img.complete && img.naturalWidth) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      }
      index = (index + 1) % frames.length
    }
    return setInterval(tick, interval)
  }

  const panelFrames = preload(Array.from({ length: 75 }, (_, i) => './media/seq/' + i + '.png'))
  const screenFrames = preload(Array.from({ length: 90 }, (_, i) => './media/seq1/' + i + '.png'))

  function startSequences() {
    document.querySelectorAll('canvas[data-seq="panel"]').forEach((canvas) => {
      playFrames(canvas, panelFrames, 80)
    })
    const screen = $('#animation_canvas')
    if (screen) playFrames(screen, screenFrames, 80)
  }

  /* ============================== 时钟与用户 ============================== */

  function pad(n) {
    return n < 10 ? '0' + n : String(n)
  }

  function startClock() {
    const dateNode = $('#hDate')
    const timeNode = $('#hTime')
    function tick() {
      const now = new Date()
      dateNode.textContent = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
      timeNode.textContent = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds())
    }
    tick()
    setInterval(tick, 1000)
  }

  function readUserName() {
    try {
      const raw = localStorage.getItem('currentUser') || localStorage.getItem('user')
      if (!raw) return ''
      const user = JSON.parse(raw)
      return user.fullName || user.userName || user.name || ''
    } catch (e) {
      return ''
    }
  }

  /* ============================== 数据 ============================== */

  const DATE = () => {
    const now = new Date()
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
  }

  async function loadSnapshot() {
    const res = await fetch('./data/snapshot.json')
    return res.json()
  }

  function safe(fn, fallback) {
    return Promise.resolve()
      .then(fn)
      .catch(() => fallback)
  }

  async function pullRealtime(snapshot) {
    const body = await safe(() => requestJSON(API.realtime), null)
    if (body && body.code === 200 && body.data) {
      state.live = true
      state.realtime = Object.assign({}, state.realtime, body.data)
    } else if (snapshot) {
      state.realtime = Object.assign({}, state.realtime, snapshot.realtime)
    }
    const power = pE(state.realtime.power, 2, ['W', 'kW', 'MW', 'GW'], true)
    const desc = $('[data-panel="power"] .pageTitleDesc___xAoHC')
    if (desc) desc.textContent = '实时功率 ' + power.value.toFixed(2) + power.unit
    document.querySelectorAll('[data-kpi]').forEach((container) => {
      const name = container.dataset.kpi
      const def = KPI_DEFS.find((k) => k.name === name)
      if (def) paintKPI(container, def.get())
    })
    renderHonor()
  }

  async function pullTotals(snapshot) {
    const body = await safe(() => requestJSON(API.totals), null)
    if (body && body.code === 200 && body.data) {
      state.totals = Object.assign({}, state.totals, body.data)
    } else if (snapshot) {
      state.totals = Object.assign({}, state.totals, snapshot.totals)
    }
    renderOverview()
  }

  async function pullProvinces(snapshot) {
    const body = await safe(() => requestJSON(API.provinces), null)
    if (body && body.code === 200 && Array.isArray(body.data)) {
      state.provinces = body.data
    } else if (snapshot) {
      state.provinces = snapshot.provinces || []
    }
    updateMap()
  }

  async function pullEnergyMonth(snapshot) {
    const body = await safe(() => requestJSON(API.energyMonth, { date: DATE() }), null)
    if (body && body.code === 200 && Array.isArray(body.data)) {
      state.energyMonth = body.data
    } else if (snapshot) {
      state.energyMonth = snapshot.energyMonth || []
    }
    updateBarChart()
  }

  async function pullPowerList(snapshot) {
    const body = await safe(() => requestJSON(API.powerList, { time: DATE() }), null)
    if (body && body.code === 200 && Array.isArray(body.data)) {
      state.powerList = body.data
    } else if (snapshot) {
      state.powerList = snapshot.powerList || []
    }
    updateAreaChart()
  }

  async function loadAll() {
    let snapshot = null
    try {
      snapshot = await loadSnapshot()
    } catch (e) {
      snapshot = null
    }

    // 排名与海外电站：原站读的是 /file/json/*.json 静态文件
    const [rank, overseas] = await Promise.all([
      safe(() => fetchStatic('./data/data.json'), null),
      safe(() => fetchStatic('./data/overseasPowerStation.json'), null),
    ])
    state.rank.province = (rank && rank.provinceData) || (snapshot && snapshot.rank && snapshot.rank.province) || []
    state.rank.city = (rank && rank.cityData) || (snapshot && snapshot.rank && snapshot.rank.city) || []
    state.overseas = (overseas && overseas.data) || (snapshot && snapshot.overseas) || []

    renderRank()
    renderOverseas()

    await Promise.all([pullRealtime(snapshot), pullTotals(snapshot), pullProvinces(snapshot), pullEnergyMonth(snapshot), pullPowerList(snapshot)])

    // 原站节奏：实时功率 2.5 分钟、省份 30 分钟、图表 5 分钟
    setInterval(() => pullRealtime(snapshot), 2.5 * 60 * 1000)
    setInterval(() => pullProvinces(snapshot), 30 * 60 * 1000)
    setInterval(() => {
      pullEnergyMonth(snapshot)
      pullPowerList(snapshot)
    }, 5 * 60 * 1000)
  }

  /* ============================== 初始化 ============================== */

  function refreshRem() {
    document.documentElement.style.fontSize = document.documentElement.clientWidth / 10 + 'px'
  }

  function bindResize() {
    let timer = null
    window.addEventListener('resize', () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        Object.keys(charts).forEach((key) => charts[key] && charts[key].resize())
      }, 200)
    })
  }

  async function boot() {
    $('#home').style.backgroundImage = 'url(./media/static/bg.jpg)'
    refreshRem()
    buildShell()
    renderKPI()
    startClock()
    const name = readUserName()
    if (name) $('#userName').textContent = name

    // 地图点位需要 GeoJSON 的 properties
    const geo = await fetch('./data/china.json')
      .then((r) => r.json())
      .catch(() => null)
    window.__CHINA_FEATURES__ = (geo && geo.features) || []

    initAreaChart()
    initBarChart()
    await initMap()
    startSequences()
    bindResize()

    loadAll()
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()






