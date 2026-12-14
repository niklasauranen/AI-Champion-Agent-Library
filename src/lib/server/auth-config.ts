import { dev } from '$app/environment'
import { env } from '$env/dynamic/private'

export function parseAuthenticationEnabled(value: string | undefined): boolean {
  return value?.trim().toLowerCase() !== 'false'
}

export function isAuthenticationEnabled(): boolean {
  return parseAuthenticationEnabled(env.AUTH_ENABLED)
}

/**
 * AUTH_DEV_LOGIN_CODES=true: sign in locally without a mail service. The login code is printed in the terminal
 * running `npm run dev` instead of being emailed. Only under the dev server: a production build (`vite build`,
 * the container) has dev=false and ignores the setting, so it cannot open a deployed library.
 */
export function parseDevLoginCodes(value: string | undefined, isDev: boolean): boolean {
  return isDev && value?.trim().toLowerCase() === 'true'
}

export function devLoginCodesEnabled(): boolean {
  return parseDevLoginCodes(env.AUTH_DEV_LOGIN_CODES, dev)
}
