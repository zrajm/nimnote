// -*- mode: js; js-indent-level: 2; -*-
// Make <aside> element horizontally resizable.

import { $aside, $body, $doc } from './shared.js'

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
const inDragZone = e => e.clientX >= $aside.getBoundingClientRect().right - 8

// Hilite draggable part on hover.
$aside.addEventListener('pointermove', e => {
  $aside.classList.toggle('hover', inDragZone(e))
})
$aside.addEventListener('pointerleave', () => {
  $aside.classList.remove('hover')
})

// Dragging.
$aside.addEventListener('pointerdown', e => {
  if (!inDragZone(e)) { return }
  e.preventDefault()
  $body.style.userSelect = 'none'
  const startX = e.clientX
  const startW = $aside.offsetWidth
  const move = ev => {
    $aside.style.width = clamp(
      startW + ev.clientX - startX, 0, window.innerWidth
    ) + 'px'
  }
  const up = () => {
    $doc.removeEventListener('pointermove', move)
    $doc.removeEventListener('pointerup', up)
    $body.style.userSelect = ''
  }
  $doc.addEventListener('pointermove', move)
  $doc.addEventListener('pointerup', up)
})

//EOF
