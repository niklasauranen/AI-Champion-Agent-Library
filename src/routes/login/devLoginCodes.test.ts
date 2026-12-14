// @vitest-environment jsdom
// The login page says where the code is when AUTH_DEV_LOGIN_CODES is on under npm run dev.
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/svelte'
import Page from './+page.svelte'

describe('login page, development sign-in note', () => {
  it('is shown only when the server says dev login codes are on', () => {
    const on = render(Page, { props: { data: { next: '/catalog', devLoginCodes: true }, form: null } as never })
    expect(on.getByTestId('dev-login-codes').textContent).toContain('printed in the terminal running npm run dev')
    on.unmount()
    const off = render(Page, { props: { data: { next: '/catalog', devLoginCodes: false }, form: null } as never })
    expect(off.queryByTestId('dev-login-codes')).toBeNull()
  })
})
