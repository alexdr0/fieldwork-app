import { expect, it } from 'vitest'
import { kind } from './gate'
it('gives each browser its own steps', () => {
  const I = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ', M = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/'
  expect(kind(I + 'Version/26.1 Mobile/15E148 Safari/604.1', true, 26)).toBe('ios-new')
  expect(kind(I + 'Version/18.6 Mobile/15E148 Safari/604.1', true, 18)).toBe('ios')
  expect(kind(I + 'CriOS/140.0 Mobile/15E148 Safari/604.1', true, 0)).toBe('ios-other')
  expect(kind(I + 'Mobile/15E148 Instagram 300.0', true, 0)).toBe('ios-inside')
  expect(kind('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36', false, 0)).toBe('android')
  expect(kind(M + '605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', false, 26)).toBe('mac')
  expect(kind(M + '537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', false, 0)).toBe('desktop')
  expect(kind('Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0', false, 0)).toBe('none')
})
