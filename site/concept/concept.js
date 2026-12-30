import { SKETCHES } from './sketches.js'

const SECTIONS = [
  ['The interchange', 'Many sessions. One view.', 'Code vehicles swerve in from the left, the 3D mark stands in the middle as the junction, three calm lanes leave on the right.', 'Traffic never stops. The mouse tilts the whole diorama.', 'Headline assembles letter by letter, with a light sweep across the gradient.'],
  ['Gridlock', 'Four terminals. One of them is waiting.', 'The camera swoops down into the messy side. Vehicles pile up and the questions you actually ask float above them.', 'Scrolling adds vehicles until the jam locks.', 'Words jitter and knock into each other like the traffic.'],
  ['Through the mark', 'Every worktree gets its own lane.', 'You ride behind one truck into the logo and come out as three lanes, each labelled with a branch.', 'The signature shot: one unbroken camera move driven by scroll.', 'Branch names light up as the camera passes each sign.'],
  ['Control tower', 'Know which one needs you.', 'Signals over each lane. One truck is stopped at an amber barrier while the others keep driving.', 'You press ⌘J or click the barrier: it lifts and the truck leaves. Replaces the flat status list.', '"needs you" turns amber with the signal.'],
  ['Cargo inspection', 'Open it up. See what changed.', 'A truck stops and its container unfolds into red and green crates, then into the real diff screenshot.', 'Scroll scrubs the unfolding, forwards and back.', 'Added and removed words take the diff colours.'],
  ['The island', 'It never leaves your Mac.', 'The camera rises: the whole road system sits on a walled island. No bridge leaves it. The one optional update check is a small boat that only appears if you switch it on.', 'A glass dome closes over the island.', 'Quiet: no effects. The contrast is the point.'],
  ['Top view', 'Run them side by side.', 'The camera goes straight up. Seen from above, the roads are the logo, which settles into the app icon over the download button.', 'Everything parks. The page ends calm.', 'Gradient settles to solid white.'],
]

document.querySelector('#board').innerHTML = SECTIONS.map(([name, headline, see, move, type], i) => `
  <article>
    <svg viewBox="0 0 720 405" role="img" aria-label="Sketch: ${name}">${SKETCHES[i]}</svg>
    <div>
      <p class="eyebrow">0${i + 1} · ${name}</p>
      <h2 class="headline">${headline}</h2>
      <dl><dt>You see</dt><dd>${see}</dd><dt>Movement</dt><dd>${move}</dd><dt>Type</dt><dd>${type}</dd></dl>
    </div>
  </article>`).join('')
