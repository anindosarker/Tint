// The Tint panel in the right sidebar (an HTML panel, module 1.6.9). It connects the page and
// `orca.plugin` to the view in src/panel-view.ts, which builds the markup and decides what each
// press does. Every change goes through the worker (src/worker.ts), so the panel and the
// commands always agree. It also reports the light or dark mode of Orca's theme to the worker (D27).
import {
  CSS,
  INITIAL,
  MODE_WATCH,
  NOTE_MS,
  THEME_SETTLE_MS,
  TIP_MS,
  answered,
  centerOf,
  clearNote,
  copied,
  customPickerValue,
  failed,
  formPickerValue,
  keptElements,
  markup,
  modeAnswered,
  modeSent,
  modeToSend,
  modeToggled,
  navTarget,
  press,
  rebuilt,
  revealRadius,
  revealed,
  renderPlan,
  revealsFrom,
  schemeOf,
  themeSeen,
  tipMarkup,
  tipPosition,
  withReadout,
  withTint,
  type Action,
  type Keyed,
  type ModeWatch,
  type NavGroup,
  type Origin,
  type Outcome,
  type Shown,
  type ViewState
} from './panel-view'
import type { TintState } from './protocol'

let view: ViewState = { ...INITIAL, mac: /Mac/.test(navigator.userAgent) }
let noteTimer: ReturnType<typeof setTimeout> | undefined
/** What the panel knows of Orca's light or dark mode (D27); the page class gives the first one. */
let watch: ModeWatch = themeSeen(MODE_WATCH, schemeOf(document.documentElement.classList))
let settleTimer: ReturnType<typeof setTimeout> | undefined
/** The markup on the page and the worker state it shows: a render that changes nothing does nothing (D37). */
let shown: Shown = { markup: '', tint: null }
/** The center of the pressed button whose request may bring a new color or mode, until it is answered. */
let pressedAt: Origin | null = null
/** The markup each button was written with, to keep an unchanged button on the next render. */
const written = new WeakMap<HTMLElement, string>()

const reduceMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const style = document.createElement('style')
style.textContent = CSS
document.head.appendChild(style)

const root = document.createElement('div')
document.body.appendChild(root)

/** The one tooltip; it is hidden from screen readers, which get the label and `aria-keyshortcuts`. */
const tip = document.createElement('div')
tip.className = 'tip'
tip.hidden = true
tip.setAttribute('aria-hidden', 'true')
document.body.appendChild(tip)
/** The button the pointer or the focus is on, and the wait before its tooltip shows. */
let tipFor: HTMLElement | null = null
let tipTimer: ReturnType<typeof setTimeout> | undefined
/**
 * The pressed button by its `data-key` and place: its tooltip stays away until the pointer or the
 * focus leaves it. The new color of a press is drawn in a view transition, which takes the pointer
 * from the button and gives it back, so only a move out of `box` counts as leaving.
 */
let tipDone: { key: string | undefined; box: DOMRect } | null = null
/** True while `draw` replaces the buttons, whose focus events mean nothing to the tooltip. */
let drawing = false

function hideTip(): void {
  clearTimeout(tipTimer)
  tip.hidden = true
}

function showTip(button: HTMLElement): void {
  if (!button.isConnected) {
    return
  }
  tip.innerHTML = tipMarkup(button.dataset.tip ?? '', button.dataset.keys)
  // At the left edge first, so that the width it needs is measured.
  tip.style.left = '0px'
  tip.hidden = false
  const size = tip.getBoundingClientRect()
  const page = { width: document.documentElement.clientWidth, height: window.innerHeight }
  const { x, y } = tipPosition(button.getBoundingClientRect(), size, page)
  tip.style.left = `${x}px`
  tip.style.top = `${y}px`
}

/** Shows the tooltip of `button` after `TIP_MS`; null or a button with no tooltip hides it. */
function aimTip(target: Element | null): void {
  const button = target?.closest<HTMLElement>('[data-tip]') ?? null
  if (drawing || button === tipFor) {
    return
  }
  hideTip()
  tipFor = button
  if (button && button.dataset.key !== tipDone?.key) {
    tipDone = null
  }
  if (button && !tipDone) {
    tipTimer = setTimeout(() => showTip(button), TIP_MS)
  }
}

/** Hides the tooltip after a press or Escape, until the pointer or the focus leaves the button. */
function dismissTip(): void {
  hideTip()
  tipDone = tipFor && { key: tipFor.dataset.key, box: tipFor.getBoundingClientRect() }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const byKey = (key: string): HTMLElement | null => root.querySelector<HTMLElement>(`[data-key="${key}"]`)

/** Sets each swatch color and each ink with `element.style` (no inline style attribute). */
function paintColors(): void {
  root.querySelectorAll<HTMLElement>('[data-swatch]').forEach((element) => {
    element.style.backgroundColor = element.dataset.swatch ?? ''
  })
  root.querySelectorAll<HTMLElement>('[data-ink]').forEach((element) => {
    element.style.color = element.dataset.ink ?? ''
  })
}

/** Makes `element` the one Tab stop of its arrow-key group (roving tabindex). */
function makeTabStop(element: HTMLElement): void {
  const group = element.dataset.nav
  if (!group) {
    return
  }
  root.querySelectorAll<HTMLElement>(`[data-nav="${group}"][tabindex="0"]`).forEach((item) => {
    item.tabIndex = -1
  })
  element.tabIndex = 0
}

/** The buttons on the page with their `data-key` and the markup they were written with. */
function keyedButtons(): Keyed<HTMLElement>[] {
  return Array.from(root.querySelectorAll<HTMLElement>('button[data-key]'), (element) => ({
    key: element.dataset.key ?? '',
    html: written.get(element) ?? '',
    element
  }))
}

/**
 * Writes the markup again and keeps the focus, the caret and the scroll position. When the focused
 * control is gone (a closed form, the Reset question, a `×` of an emptied slot), the focus goes to
 * its `data-fallback` control. A button whose markup did not change stays the same element (D37).
 */
function draw(html: string, turned: boolean): void {
  const scroller = document.scrollingElement ?? document.documentElement
  const top = scroller.scrollTop
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const inside = active !== null && root.contains(active)
  const key = inside ? active.dataset.key : undefined
  const fallback = inside ? active.dataset.fallback : undefined
  const caret =
    active instanceof HTMLInputElement && active.type === 'text' ? [active.selectionStart, active.selectionEnd] : null
  const old = keyedButtons()
  drawing = true
  root.innerHTML = html
  const fresh = keyedButtons().map((item) => {
    const source = item.element.outerHTML
    written.set(item.element, source)
    return { ...item, html: source }
  })
  for (const [element, before] of keptElements(old, fresh)) {
    // The roving Tab stop of the new markup wins over the one the arrow keys left on the old button.
    if (element.hasAttribute('tabindex')) {
      before.tabIndex = element.tabIndex
    }
    element.replaceWith(before)
  }
  paintColors()
  if (turned) {
    // The sun turns into the moon, or back (D37); only for a new mode, never on a render that keeps it.
    byKey('toggleMode')?.classList.add('turn')
  }
  const same = key ? byKey(key) : null
  const next = same ?? (fallback ? byKey(fallback) : null)
  if (next) {
    next.focus({ preventScroll: true })
    makeTabStop(next)
    if (caret && same instanceof HTMLInputElement && caret[0] !== null && caret[1] !== null) {
      same.setSelectionRange(caret[0], caret[1])
    }
  }
  scroller.scrollTop = top
  drawing = false
  if (tipFor && !tipFor.isConnected) {
    hideTip()
    tipFor = null
  }
}

/**
 * Shows the panel state. A render that changes nothing on the page does nothing. A new color or
 * mode grows as a circle from the pressed button, or from the top center for a change the panel did
 * not click (D37); with no `startViewTransition` or with reduced motion it shows at once.
 */
function render(): void {
  // A new custom picker: what the old one's color panel sends later is not the person's pick (task 28).
  view = rebuilt(view)
  const next: Shown = { markup: markup(view), tint: view.tint }
  const width = window.innerWidth
  const plan = renderPlan(shown, next, pressedAt, width)
  if (!plan.draw) {
    syncFields(null)
    return
  }
  shown = next
  const update = (): void => draw(next.markup, plan.turned)
  if (plan.origin) {
    revealed(document, update, plan.origin, revealRadius(plan.origin, width, window.innerHeight), reduceMotion())
  } else {
    update()
  }
}

/** Starts the press reaction of `element` again, and the dice turn of Random (D37). */
function pressed(element: HTMLElement): void {
  const names = element.dataset.action === 'random' ? ['pop', 'spin'] : ['pop']
  element.classList.remove(...names)
  void element.offsetWidth
  element.classList.add(...names)
}

/** The class that starts each animation of a button (D37). */
const ANIMATION_CLASS: Readonly<Record<string, string>> = { 'tint-press': 'pop', 'tint-dice': 'spin', 'tint-turn': 'turn' }

root.addEventListener('animationend', (event) => {
  const name = ANIMATION_CLASS[event.animationName]
  const button = event.target instanceof Element ? event.target.closest('button') : null
  if (name && button) {
    // A button kept by the next render is put back in the page; without its class it does not move again.
    button.classList.remove(name)
  }
})

/** Removes the invalid mark of `key` in place when the state has none. */
function unmark(key: string, line: string, invalid: boolean): void {
  if (invalid) {
    return
  }
  const field = byKey(key)
  field?.removeAttribute('aria-invalid')
  field?.removeAttribute('aria-describedby')
  const element = root.querySelector(`#${line}`)
  if (element && element.textContent !== '') {
    element.textContent = ''
  }
}

/** Updates the field values and pickers in place, except `source`, so typing keeps its caret. */
function syncFields(source: EventTarget | null): void {
  const set = (key: string, value: string): void => {
    const element = byKey(key)
    if (element instanceof HTMLInputElement && element !== source && element.value !== value) {
      element.value = value
    }
  }
  set('custom-hex', view.custom)
  set('custom-picker', customPickerValue(view))
  if (view.form) {
    set('form-name', view.form.name)
    set('form-hex', view.form.hex)
    set('form-picker', formPickerValue(view))
    unmark('form-hex', 'tint-form-invalid', view.form.invalid)
  }
  unmark('custom-hex', 'tint-custom-invalid', view.customInvalid)
}

function showNote(ok: boolean, hex: string): void {
  view = copied(view, ok, hex)
  render()
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => {
    view = clearNote(view)
    render()
  }, NOTE_MS)
}

/** Copies `hex` in the page: the clipboard API, else a hidden text area. */
async function copy(hex: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(hex)
    showNote(true, hex)
    return
  } catch {
    // Falls back to the selection below.
  }
  const area = document.createElement('textarea')
  area.value = hex
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  byKey('copy')?.focus({ preventScroll: true })
  showNote(ok, hex)
}

async function send(outcome: Outcome, at: Origin | null): Promise<void> {
  const request = outcome.request
  if (!request) {
    return
  }
  // The light and dark button (D35): Orca's theme events of the toggle's own apply may settle
  // before the answer, so the watch expects the new mode until then and sends no tint.setMode.
  const toggling = request.name === 'tint.toggleMode'
  if (toggling) {
    watch = modeToggled(watch, view.tint)
  }
  try {
    const tint = (await orca.plugin.request(request.name, request.input as never)) as TintState
    view = answered(view, tint, outcome.after)
  } catch (error) {
    view = failed(view, messageOf(error))
  } finally {
    if (toggling) {
      watch = modeAnswered(watch)
    }
  }
  render()
  if (at && pressedAt === at) {
    pressedAt = null
  }
}

/**
 * Runs `action`; `source` is the field the person types in, which keeps its own value, and `from`
 * the control pressed, where a new color or mode starts its circle (D37).
 */
function run(action: Action, source: EventTarget | null = null, from: EventTarget | null = source): void {
  const outcome = press(view, action)
  const at = revealsFrom(outcome.request) && from instanceof Element ? centerOf(from.getBoundingClientRect()) : null
  if (at) {
    pressedAt = at
  }
  view = outcome.state
  if (outcome.render) {
    render()
  } else {
    syncFields(source)
  }
  if (outcome.copy) {
    void copy(outcome.copy)
  }
  void send(outcome, at)
}

/** The action of a button with `data-action`. */
function actionOf(element: HTMLElement): Action | null {
  const type = element.dataset.action
  const slot = Number(element.dataset.slot)
  switch (type) {
    case 'tile':
    case 'emptySlot':
      return { type, slot }
    case 'library':
      return { type, index: Number(element.dataset.index) }
    case 'random':
    case 'darken':
    case 'lighten':
    case 'toggleMode':
    case 'copy':
    case 'clear':
    case 'toggleEdit':
    case 'apply':
    case 'useCurrent':
    case 'save':
    case 'cancel':
    case 'resetAsk':
    case 'resetYes':
    case 'resetNo':
      return { type }
    default:
      return null
  }
}

/** True for the picker of the custom row. */
const isCustomPicker = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && target.dataset.picker === 'custom'

root.addEventListener('click', (event) => {
  dismissTip()
  // A press opens the system color picker: from now on its colors are the person's (task 28).
  if (isCustomPicker(event.target)) {
    run({ type: 'pickerOpen' })
    return
  }
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')
  if (!target || (target instanceof HTMLButtonElement && target.disabled)) {
    return
  }
  const action = actionOf(target)
  if (action) {
    pressed(target)
    run(action, null, target)
  }
})

root.addEventListener('input', (event) => {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) {
    return
  }
  if (target.dataset.picker === 'custom') {
    run({ type: 'pickerInput', value: target.value }, target)
  } else if (target.dataset.picker === 'form') {
    run({ type: 'formPicker', value: target.value }, target)
  } else if (target.dataset.field === 'custom') {
    run({ type: 'customInput', value: target.value }, target)
  } else if (target.dataset.field === 'name' || target.dataset.field === 'hex') {
    run({ type: 'formInput', field: target.dataset.field, value: target.value }, target)
  }
})

root.addEventListener('change', (event) => {
  const target = event.target
  if (isCustomPicker(target)) {
    run({ type: 'pickerChange', value: target.value }, target)
  }
})

root.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement
  if (event.key === 'Escape') {
    dismissTip()
    // Before the arrow keys, so Escape on a favorite tile also closes the form.
    if (view.confirmReset && target.closest('[data-form="reset"]')) {
      event.preventDefault()
      run({ type: 'resetNo' })
    } else if (view.form && target.closest('.favorites')) {
      event.preventDefault()
      run({ type: 'cancel' })
    }
    return
  }
  const group = target.dataset.nav as NavGroup | undefined
  if (group) {
    if ((event.key === 'Delete' || event.key === 'Backspace') && group === 'favorites' && view.editing) {
      event.preventDefault()
      run({ type: 'emptySlot', slot: Number(target.dataset.index) })
      return
    }
    const next = navTarget(group, Number(target.dataset.index), event.key)
    if (next !== null) {
      event.preventDefault()
      const element = root.querySelector<HTMLElement>(`[data-nav="${group}"][data-index="${next}"]`)
      if (element) {
        makeTabStop(element)
        element.focus()
      }
    }
    return
  }
  if ((event.key === 'Enter' || event.key === ' ') && isCustomPicker(target)) {
    // The keys that open the system color picker, as a press does.
    run({ type: 'pickerOpen' })
    return
  }
  if (event.key === 'Enter' && target instanceof HTMLInputElement && target.type === 'text') {
    event.preventDefault()
    run({ type: target.dataset.field === 'custom' ? 'apply' : 'save' }, null, target)
    return
  }
})

/** Shows the name of a library color in the Library header on hover or focus. */
function readout(text: string): void {
  if (view.readout === text) {
    return
  }
  view = withReadout(view, text)
  const element = root.querySelector('.readout')
  if (element) {
    element.textContent = text
  }
}

const readoutOf = (target: EventTarget | null): string =>
  target instanceof HTMLElement ? (target.closest<HTMLElement>('[data-readout]')?.dataset.readout ?? '') : ''

root.addEventListener('mouseover', (event) => readout(readoutOf(event.target) || readoutOf(document.activeElement)))
root.addEventListener('mouseleave', () => readout(readoutOf(document.activeElement)))
root.addEventListener('focusin', (event) => readout(readoutOf(event.target)))
root.addEventListener('focusout', (event) => readout(readoutOf(event.relatedTarget)))

root.addEventListener('mouseover', (event) => aimTip(event.target instanceof Element ? event.target : null))
root.addEventListener('mouseleave', () => aimTip(null))
root.addEventListener('focusin', (event) => {
  if (event.target instanceof Element && event.target.matches(':focus-visible')) {
    aimTip(event.target)
  }
})
root.addEventListener('focusout', () => {
  aimTip(null)
  if (!drawing) {
    tipDone = null
  }
})
document.addEventListener('mousemove', ({ clientX: x, clientY: y }) => {
  const box = tipDone?.box
  if (box && (x < box.left || x > box.right || y < box.top || y > box.bottom)) {
    tipDone = null
  }
})
window.addEventListener('scroll', hideTip, { passive: true })
window.addEventListener('blur', hideTip)

orca.plugin.on('tint.changed', (state) => {
  view = withTint(view, state)
  render()
})

/**
 * Tells the worker the mode of Orca's theme when it differs from the stored mode (D27). The panel
 * page asks to stay loaded while hidden (`whenHidden: keep`), so it hears the changes of Orca's
 * mode until Orca closes it.
 */
function checkMode(): void {
  const mode = modeToSend(watch, view.tint)
  if (!mode) {
    return
  }
  watch = modeSent(watch, mode)
  orca.plugin
    .request('tint.setMode', { mode })
    .then((state) => {
      view = withTint(view, state)
      render()
    })
    .catch((error: unknown) => {
      view = failed(view, messageOf(error))
      render()
    })
    .finally(() => {
      // No new check here: a refused or other answer would send the same mode again and again.
      // The next `theme` event (or the next panel load) compares again.
      watch = modeAnswered(watch)
    })
}

/** Compares the mode once the theme events were quiet for THEME_SETTLE_MS. */
function settleMode(): void {
  clearTimeout(settleTimer)
  settleTimer = setTimeout(checkMode, THEME_SETTLE_MS)
}

orca.on('theme', (theme) => {
  watch = themeSeen(watch, theme.colorScheme)
  settleMode()
})

render()
orca.plugin
  .request('tint.state')
  .then((state) => {
    view = withTint(view, state)
    render()
    settleMode()
  })
  .catch((error: unknown) => {
    view = { ...view, error: `Tint could not read the workspace color: ${messageOf(error)}` }
    render()
  })
