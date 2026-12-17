// -*- mode: js; js-indent-level: 2 -*-
// Make <aside> element horizontally resizable.

import { $aside, $body, $doc } from './shared.js'

/** Functions ****************************************************************/

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function inDragZone(event) {
  return event.clientX >= $aside.getBoundingClientRect().right - 8
}

// Turn on hilite on hover.
function handlePointermove(event) {
  const x = $aside.classList.toggle('hover', inDragZone(event))
}

// Turn off hilite when exiting hover.
function handlePointerleave() {
  $aside.classList.remove('hover')
}

// Dragging.
function handleMenuPointerdown(event) {
  if (!inDragZone(event)) { return }
  event.preventDefault()
  $body.style.userSelect = 'none'
  const startX = event.clientX
  const startW = $aside.offsetWidth
  function move(event) {
    $aside.style.width =
      clamp(startW + event.clientX - startX, 0, window.innerWidth) + 'px'
  }
  function up() {
    $doc.removeEventListener('pointermove', move)
    $doc.removeEventListener('pointerup', up)
    $body.style.userSelect = ''
  }
  $doc.addEventListener('pointermove', move)
  $doc.addEventListener('pointerup', up)
}

/** Main *********************************************************************/

$aside.addEventListener('pointermove', handlePointermove)
$aside.addEventListener('pointerleave', handlePointerleave)
$aside.addEventListener('pointerdown', handleMenuPointerdown)

//EOF
