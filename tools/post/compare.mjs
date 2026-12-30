// Run "node tools/post/compare.mjs snapshot" before changing post, then run
// "node tools/post/compare.mjs" with the shared Vite lab already on port 5184.
// Both versions see the same simulation tick, pose, lighting and reflection cube.
import fs from 'node:fs'
import { chromium } from 'playwright'

const out = 'artifacts/post'
if (process.argv.includes('snapshot')) {
  fs.mkdirSync(out, { recursive: true })
  fs.cpSync('src/systems/post', out + '/before', { recursive: true, force: false, errorOnExist: true })
  process.exit()
}
const quick = process.argv.includes('quick')
const low = process.argv.includes('low')
const timingOnly = process.argv.includes('timing')
const browser = await chromium.launch({ channel: 'chromium', headless: true, args: [
  '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-webgl',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
] })
try {
  const page = await browser.newPage({ viewport: { width: 1066, height: 600 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error' || /Local reflections disabled|GL_INVALID/.test(m.text())) errors.push(m.text())
    if (m.text().startsWith('GL ')) console.log(m.text())
  })
  await page.goto('http://127.0.0.1:5184/tools/lab.html?m=evanston' + (low ? '&low=1' : ''))
  await page.waitForFunction(() => window.ready, undefined, { timeout: 48000 })
  const result = await page.evaluate(async ({ quick, low, timingOnly }) => {
    const { ctx, camera, frame } = w
    if (w.city.map.id !== 'evanston' || !w.post.enabled) throw Error('Wrong district or render path')
    const { default: create } = await import('/artifacts/post/before/index.ts')
    const before = create(ctx)
    const reference = create(ctx)
    const { width: W, height: H } = ctx.canvas
    reference.resize(W, H, 2)
    const gl = ctx.renderer.getContext()
    const rgba = new Uint8Array(W * H * 4)
    function read() {
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      const luma = new Float32Array(W * H)
      for (let i = 0; i < luma.length; i++) {
        const j = i * 4
        luma[i] = rgba[j] * .2126 + rgba[j + 1] * .7152 + rgba[j + 2] * .0722
      }
      return luma
    }
    const shots = {}, samples = {}
    let identicalFrames = 0
    const point = new T.Vector3(), transform = new T.Matrix4(), previous = new T.Matrix4()
    // Compare display luma in code values. Project through the camera rotation
    // so that panning a fixed feature across the image does not count as noise.
    function compare(label, bounds, current, last, ref, prevRef) {
      const [x0, y0, x1, y1] = bounds
      const sum = samples[label] ??= { n: 0, diff: 0, sq: 0, grad: 0, refN: 0, ssaa: 0, movingN: 0, moving: 0 }
      for (let y = H - y1; y < H - y0; y++) for (let x = x0; x < x1; x++) {
        point.set((x + .5) * 2 / W - 1, (y + .5) * 2 / H - 1, .5).applyMatrix4(transform)
        const u = (point.x + 1) * W * .5 - .5, v = (point.y + 1) * H * .5 - .5
        const i = y * W + x, j = Math.floor(v) * W + Math.floor(u)
        const a = u - Math.floor(u), b = v - Math.floor(v)
        const old = ((1 - a) * last[j] + a * last[j + 1]) * (1 - b)
                  + ((1 - a) * last[j + W] + a * last[j + W + 1]) * b
        const delta = current[i] - old
        sum.n++
        sum.diff += Math.abs(delta)
        sum.sq += delta * delta
        sum.grad += .5 * (Math.abs(current[i] - current[i - 1]) + Math.abs(current[i] - current[i - W]))
        if (ref) {
          sum.refN++
          const d = current[i] - ref[i]
          sum.ssaa += d * d
          if (prevRef && Math.abs(prevRef[i] - ref[i]) > 25) {
            sum.movingN++
            sum.moving += d * d
          }
        }
      }
    }
    function capture(name) { shots[name] = ctx.canvas.toDataURL().split(',')[1] }
    const after = w.post
    const cut = { kind: 'ui', action: 'mode' }
    const count = timingOnly ? 0 : quick || low ? 8 : 16
    const regions = { sedan: [396, 351, 738, 526], grille: [588, 441, 735, 508], tree: [44, 20, 375, 268] }
    function run(name, boxes, speed, travel = 0) {
      let last, prevRef
      before.onEvent(cut)
      after.onEvent(cut)
      const position = camera.position.clone(), rotation = camera.quaternion.clone()
      const step = speed * 2 / (W * camera.projectionMatrix.elements[0])
      for (let i = -10; i < count; i++) {
        w.update(1 / 60, false)
        camera.position.copy(position)
        camera.quaternion.copy(rotation)
        camera.rotateY((i + 1) * step)
        camera.translateX((i + 1) * travel)
        camera.updateMatrixWorld()
        transform.copy(previous).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
        previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        const pair = {}
        const save = i === 0 || i === count - 1
        before.render()
        if (i >= -1) pair.before = read()
        const lowFrame = low && i >= 0 && rgba.slice()
        if (save) capture(name + '-' + i + '-before')
        w.render()
        if (i >= -1) pair.after = read()
        if (lowFrame && lowFrame.every((v, k) => v === rgba[k])) identicalFrames++
        if (save) capture(name + '-' + i + '-after')
        let ref
        if (!low && i >= -1 && (name === 'traffic' || travel || i % 4 === 0 || i === count - 1)) {
          // Reference renders at twice the width and height with no history.
          // The finish pass samples each 2x2 footprint on the original canvas.
          reference.onEvent(cut)
          reference.render()
          ref = read()
          if (save) capture(name + '-' + i + '-reference')
        }
        if (i >= 0) for (const [subject, box] of Object.entries(boxes)) {
          for (const key of ['before', 'after']) compare(name + '/' + subject + '/' + key, box, pair[key], last[key], ref, prevRef)
        }
        last = pair
        prevRef = ref
      }
    }
    if (!timingOnly) {
      w.street(-1054.2, -306.5, [-1057.1, -300.86])
      for (let i = 0; i < 12; i++) draw(1 / 30)
      run('hold', regions, 0)
      run('pan', regions, .67)
      if (!low) run('walk', regions, 0, -.024)
    }
    w.street(-390.74, 112.25, [-387.36, 118.85])
    if (timingOnly) {
      for (let i = 0; i < 24; ++i) draw(1 / 10)
    } else {
      while (frame.time < 2.55) draw(1 / 30)
      run('traffic', { lane: [8, 330, 425, 560], facade: [50, 30, 540, 293] }, 0)
    }
    reference.dispose()
    const timing = { before: [], after: [] }, postOnly = { before: [], after: [] }
    // Alternate order to spread out scheduling noise. A one-pixel read fences
    // each batch of complete city + post draws. No simulation or readback of
    // the full image in the timed interval.
    function measure(target, pair, pose, clock, batch) {
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      const start = pose.quaternion.clone()
      for (let i = -2; i < (timingOnly ? 30 : 10); i++) {
        for (const key of (i & 1 ? ['before', 'after'] : ['after', 'before'])) {
          pose.quaternion.copy(start)
          sync()
          const t = performance.now()
          for (let k = 0; k < batch; ++k) {
            if (clock) clock.time += 1 / 60
            pose.rotateY(.0012)
            pair[key].render()
          }
          sync()
          if (i >= 0) target[key].push((performance.now() - t) / batch)
        }
      }
      pose.quaternion.copy(start)
      pose.updateMatrixWorld()
    }
    if (!quick) measure(timing, { before, after }, camera, null, 5)
    before.dispose()
    if (!quick && !low) {
      // Give two isolated post instances identical frozen city targets. Only
      // their local renderer adapter skips the city draw after priming. The
      // live renderer, world, camera and reflection system keep their methods.
      const { default: current } = await import('/src/systems/post/index.ts')
      let frozen = false
      function submit(object, lens) {
        if (!frozen || object !== ctx.scene) ctx.renderer.render(object, lens)
      }
      const renderer = new Proxy(ctx.renderer, {
        get(target, prop) { return prop === 'render' ? submit : target[prop] },
      })
      const local = { ...ctx, renderer, frame: { ...frame }, camera: camera.clone() }
      const pair = { before: create(local), after: current(local) }
      pair.before.render()
      pair.after.render()
      frozen = true
      measure(postOnly, pair, local.camera, local.frame, 20)
      pair.before.dispose()
      pair.after.dispose()
    }
    const metrics = {}
    const round = n => Math.round(n * 1000) / 1000
    for (const [label, s] of Object.entries(samples)) {
      // Translation has depth-dependent parallax. Use only the current-pose
      // reference there, as a rotation alone cannot register the two images.
      const walk = label.startsWith('walk/')
      metrics[label] = {
        mae: walk ? null : round(s.diff / s.n), rms: walk ? null : round(Math.sqrt(s.sq / s.n)),
        gradient: round(s.grad / s.n), referenceRms: s.refN ? round(Math.sqrt(s.ssaa / s.refN)) : null,
        changedRms: s.movingN ? round(Math.sqrt(s.moving / s.movingN)) : null, changedPixels: s.movingN,
      }
    }
    return { shots, metrics, timing, postOnly, district: w.city.map.id, tier: ctx.tier, width: W, height: H, count,
      identicalFrames: low ? identicalFrames : undefined }
  }, { quick, low, timingOnly })
  if (errors.length) throw Error(errors.join('\n'))
  const dir = out + (timingOnly ? '/timing' : low ? '/low' : quick ? '/quick' : '/evanston')
  fs.mkdirSync(dir, { recursive: true })
  const { shots, ...report } = result
  for (const [name, png] of Object.entries(shots)) fs.writeFileSync(dir + '/' + name + '.png', Buffer.from(png, 'base64'))
  fs.writeFileSync(dir + '/measurements.json', JSON.stringify(report, null, 2))
  console.log(report.district, report.tier, report.count)
  if (low) console.log('Byte-identical mobile frames', report.identicalFrames, 'of', report.count * 3)
  console.table(report.metrics)
  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b), i = sorted.length / 2
    return ((sorted[i - 1] + sorted[i]) / 2).toFixed(3)
  }
  for (const key of ['timing', 'postOnly']) {
    const data = report[key]
    if (data.before.length) console.log(key, 'median ms before', median(data.before), 'after', median(data.after))
  }
} finally {
  await browser.close()
}
