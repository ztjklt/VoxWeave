// A clean audience surface. The only inputs are the packets that have
// already left the production local microphone worker and its RMS meter.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { InfiniteStage } from '../../../src/InfiniteStage.jsx'
import { captionChannel } from '../../../src/fieldVoice.js'
import { drafts } from '../../../src/listen.js'
import { streamProjector } from './projector.js'
import '../../../src/style.css'
import '../../../src/ink.css'
import '../../../src/visuals.css'
import '../../../src/systems.css'
import '../../../src/inkStage.css'

const surface = createRoot(document.getElementById('root'))
const voice = captionChannel()
const screen = streamProjector('whisper-speakers')
voice.configure('capture', true, false)
const partial = drafts(voice, screen.session)
const camera = React.createRef()
function frame(graph) {
  flushSync(() =>
    surface.render(<InfiniteStage graph={graph} apiRef={camera} motion captionSpace voiceChannel={voice} />),
  )
}
frame(screen.opening())
window.audience.subscribe((event) => {
  if (event.level != null) voice.level(event.level)
  else if (event.partial || event.final) {
    partial(event)
    const step = screen.advance(event)
    if (step) frame(step.graph)
  }
})
document.fonts.ready.then(() => window.audience.ready())
