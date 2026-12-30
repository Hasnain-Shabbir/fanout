import { gsap, SplitText } from '../../vendor/interchange.js'

gsap.registerPlugin(SplitText)

export function createType() {
  const beats = [...document.querySelectorAll('.beat')]
  const dots = [...document.querySelectorAll('.progress li')]
  const titles = beats.map((beat) => {
    const title = beat.querySelector('.shine')
    const split = SplitText.create(title, { type: 'words,chars', charsClass: 'char' })
    return { title, chars: split.chars, rest: [...beat.children].filter((el) => el !== title) }
  })
  // Each letter shows its own slice of one gradient.
  const measure = () => titles.forEach(({ chars }) => chars.forEach((c) => c.style.setProperty('--x', `${c.offsetLeft}px`)))
  document.fonts.ready.then(measure)
  addEventListener('resize', measure)
  gsap.fromTo(titles.map((t) => t.title), { '--shine': '-500px' }, { '--shine': '1100px', duration: 5, ease: 'none', repeat: -1 })

  let current = -1
  function show(index, animate) {
    if (index === current) return
    current = index
    dots.forEach((dot, i) => dot.classList.toggle('on', i === index))
    beats.forEach((beat, i) => gsap.set(beat, { visibility: i === index ? 'visible' : 'hidden' }))
    const { chars, rest } = titles[index]
    measure()
    if (!animate) return
    gsap.fromTo(chars, { yPercent: 70, rotateX: -80, opacity: 0 }, { yPercent: 0, rotateX: 0, opacity: 1, duration: 0.8, stagger: 0.025, ease: 'back.out(1.6)', overwrite: true })
    gsap.fromTo(rest, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, delay: 0.25, stagger: 0.1, overwrite: true })
  }
  const pauseShine = (paused) => gsap.globalTimeline.paused(paused)
  return { show, pauseShine }
}
