/**
 * jsdom has no modal <dialog> API and no `inert`. This emulates the parts focus depends on, so UI
 * tests catch focus moved too early:
 * - `showModal()` opens the dialog and focuses its first focusable element, like the browser;
 * - while a dialog is modal, `focus()` on an element outside it does nothing (the page is inert);
 * - `close()` closes it.
 * Every call is appended to `log` ("showModal", "close", "focus blocked"), so a test can assert
 * the order. Call `restore()` after the test (afterEach).
 */
export function emulateModalDialog() {
  const log: string[] = []
  const nativeFocus = HTMLElement.prototype.focus
  const nativeShowModal = HTMLDialogElement.prototype.showModal
  const nativeClose = HTMLDialogElement.prototype.close

  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
    log.push('showModal')
    this.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]')?.focus()
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    log.push('close')
  }
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    const modal = document.querySelector('dialog[open]')
    if (modal && !modal.contains(this)) {
      log.push('focus blocked')
      return
    }
    nativeFocus.call(this, options)
  }

  return {
    log,
    /** Appends "focus <name>" to the log whenever `element` receives focus. */
    trackFocus(element: HTMLElement, name: string) {
      element.addEventListener('focus', () => log.push(`focus ${name}`))
    },
    restore() {
      HTMLElement.prototype.focus = nativeFocus
      HTMLDialogElement.prototype.showModal = nativeShowModal
      HTMLDialogElement.prototype.close = nativeClose
    },
  }
}
