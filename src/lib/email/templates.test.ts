import { describe, expect, it } from 'vitest'

import { escapeHtml, passwordLinkEmail } from './templates'

const URL = 'https://clinica.example/nueva-contrasena?token=abc'

describe('passwordLinkEmail', () => {
  it('invites a new user to create their password, with the link in both versions', () => {
    const email = passwordLinkEmail('invite', { name: 'Ana', url: URL, expiresInHours: 48 })

    expect(email.subject).toBe('Te damos acceso a Clínica Veterinaria UES')
    expect(email.text).toContain('Hola, Ana:')
    expect(email.text).toContain(URL)
    expect(email.text).toContain('48 horas')
    expect(email.html).toContain(`<a href="${URL}">Crear mi contraseña</a>`)
  })

  it('tells a user with a password that the current one still works until they change it', () => {
    const email = passwordLinkEmail('reset', { name: 'Ana', url: URL, expiresInHours: 48 })

    expect(email.subject).toBe('Restablece tu contraseña de Clínica Veterinaria UES')
    expect(email.text).toContain('Tu contraseña actual sigue funcionando')
  })

  it('escapes the name in the HTML version', () => {
    const email = passwordLinkEmail('invite', { name: '<b>Ana</b> & "Co"', url: URL, expiresInHours: 48 })

    expect(email.html).not.toContain('<b>Ana</b>')
    expect(email.html).toContain('&lt;b&gt;Ana&lt;/b&gt; &amp; &quot;Co&quot;')
  })
})

describe('escapeHtml', () => {
  it('escapes the characters that can break out of text or a quoted attribute', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;')
  })
})
