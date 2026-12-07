import { useEffect, useRef } from 'react'

const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789'
const SIZE = 16
const FRAME_MS = 90
// The trail is dimmer than the head, which stands out as in the film.
const TRAIL_ALPHA = 0.55
// Steps drawn at once for the still frame shown under reduced motion.
const STILL_STEPS = 40

const glyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]

// Falling glyphs behind the content of its parent: a bright head, and a trail in the canvas's
// own colour.
export function DigitalRain() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const context = canvas.getContext('2d')
    if (!context) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let drops: { row: number; glyph: string }[] = []
    let width = 0
    let height = 0
    let trail = ''
    let head = ''

    const step = () => {
      // Fades what is drawn towards transparent, so the parent's background shows through.
      context.globalCompositeOperation = 'destination-out'
      context.fillStyle = 'rgba(0, 0, 0, 0.12)'
      context.fillRect(0, 0, width, height)
      context.globalCompositeOperation = 'source-over'
      // The cell each head leaves is redrawn in the trail colour, then every head moves on.
      context.fillStyle = trail
      context.globalAlpha = TRAIL_ALPHA
      drops.forEach((drop, column) => {
        context.clearRect(column * SIZE, drop.row * SIZE, SIZE, SIZE)
        context.fillText(drop.glyph, column * SIZE, drop.row * SIZE)
        drop.row = drop.row * SIZE > height && Math.random() > 0.95 ? 0 : drop.row + 1
        drop.glyph = glyph()
      })
      context.fillStyle = head
      context.globalAlpha = 1
      drops.forEach((drop, column) => context.fillText(drop.glyph, column * SIZE, drop.row * SIZE))
    }

    // A new size clears the canvas.
    const resize = () => {
      const ratio = Math.min(devicePixelRatio, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      // Mirrored, as in the film: the whole canvas is flipped, so each glyph is too.
      context.setTransform(-ratio, 0, 0, ratio, canvas.width, 0)
      context.font = `${SIZE}px monospace`
      context.textBaseline = 'top'
      const style = getComputedStyle(canvas)
      trail = style.color
      head = style.getPropertyValue('--bs-emphasis-color')
      drops = Array.from({ length: Math.ceil(width / SIZE) }, () => ({
        row: Math.floor(Math.random() * -30),
        glyph: glyph(),
      }))
      if (still) for (let i = 0; i < STILL_STEPS; i++) step()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    if (still) return () => observer.disconnect()

    // Animation frames stop while the tab is hidden; the rain draws on every few of them.
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < FRAME_MS) return
      last = now
      step()
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])

  return <canvas ref={ref} className="ws-rain" aria-hidden="true" />
}
