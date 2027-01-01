import { expect, test } from 'bun:test'
import { SIGNUP_COUNTRIES, normalizeLocationSearch } from '../src/auth/location-data'

test('includes the complete pinned country and territory snapshot', () => {
  expect(SIGNUP_COUNTRIES).toHaveLength(250)
  const codes = SIGNUP_COUNTRIES.map((country) => country.code)
  expect(new Set(codes).size).toBe(250)
  expect(codes.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true)
})

test('includes the pinned first-level administrative-area records', () => {
  const regionCount = SIGNUP_COUNTRIES.reduce((total, country) => total + country.regions.length, 0)
  expect(regionCount).toBe(5359)
})

test('keeps Rwanda regions linked to Rwanda and uses its correct flag', () => {
  const rwanda = SIGNUP_COUNTRIES.find((country) => country.code === 'RW')
  expect(rwanda?.name).toBe('Rwanda')
  expect(rwanda?.flag).toBe('🇷🇼')
  expect(rwanda?.regions).toEqual(['Eastern', 'Kigali', 'Northern', 'Southern', 'Western'])
})

test('normalizes accents for country and region search', () => {
  expect(normalizeLocationSearch('Åland Islands')).toBe('aland islands')
  expect(normalizeLocationSearch('ÉQUATEUR')).toBe('equateur')
})

test('does not make up region lists for territories with no source entries', () => {
  const antarctica = SIGNUP_COUNTRIES.find((country) => country.code === 'AQ')
  expect(antarctica?.regions).toEqual([])
})
